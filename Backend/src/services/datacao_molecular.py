"""Datação por relógio molecular leve (LSD2) de um projeto — E12.9/E12.12.

Metade `Backend/` de E12: levar ao usuário a datação que o
`MolecularClockController` (`BioComp_UFF/workflow/controller/`) grava em
``out/outputs/molecular_clock/relogio_molecular.json``, e permitir disparar
**só** essa etapa sobre um projeto já concluído.

Três regras que organizam o módulo:

1. **Leitura pura.** Nada é recalculado nem normalizado aqui: o que o
   controlador gravou é o que sai, campo a campo. A validade do número (taxa,
   tMRCA, intervalo) é responsabilidade do produtor, validada por oráculo em
   E12.1-E12.7 (`docs/science/15-datacao-leve-e12.md`, DEC-124). Um segundo
   cálculo aqui seria uma segunda fonte de verdade (D5).
2. **"Não rodou" é estado, não erro.** Projeto sem o arquivo devolve
   ``executado: false`` com o motivo — o mesmo espírito de `branch-support`
   para "método sem suporte calculado". Nunca uma data `0` nem um objeto vazio
   que o cliente confunda com "datação sem clados" (regra 5 do CLAUDE.md).
   Quando o arquivo existe, ``executado`` só diz que a etapa **rodou**: o
   controlador grava o JSON também quando falha, com ``estado:
   "tentado_e_falhou"`` e ``motivo``, e esses campos saem repassados — quem
   decide se há data é ``estado == "executado"``, não ``executado``.
3. **Execução parcial não reusa `rerun`.** `rerun_workflow` reexecuta o
   pipeline inteiro a partir de `config_backup.json` (DEC-127, achado 3). A
   datação isolada chama a CLI do próprio controlador
   (``python -m workflow.controller.molecularClockController --out ...``,
   E12.11), que lê o `tree_config` de `config_backup.json` e roda só a
   datação sobre as árvores já em ``out/Trees``.

Serviço não conhece FastAPI (docs/agents/03-backend-core.md §5): as exceções
daqui (`ValueError`, `OSError`) são traduzidas para HTTP pelo router.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Optional, Sequence

__all__ = [
    "SUBDIR_RELOGIO",
    "ARQUIVO_RELOGIO",
    "MODULO_DO_CONTROLADOR",
    "caminho_do_relogio",
    "ler_datacao_do_projeto",
    "projeto_tem_arvores",
    "grupo_externo_no_config",
    "controlador_disponivel",
    "montar_comando_datacao",
]

#: Diretório e arquivo que o `MolecularClockController` grava (E12.10/E12.11).
SUBDIR_RELOGIO = os.path.join("out", "outputs", "molecular_clock")
ARQUIVO_RELOGIO = "relogio_molecular.json"

#: Módulo do submódulo cuja CLI roda **só** a datação sobre um `out/` existente.
MODULO_DO_CONTROLADOR = "workflow.controller.molecularClockController"

#: Extensões de árvore que o pipeline grava em `out/Trees` — as mesmas que
#: `execution_state._contar_arvores` conta, para os dois dizerem o mesmo sobre
#: "o projeto tem árvores".
_EXTENSOES_DE_ARVORE = (".nexus", ".nwk")

_MOTIVO_NAO_EXECUTADO = (
    "Molecular clock dating has not been run for this project "
    "(no out/outputs/molecular_clock/relogio_molecular.json)."
)


def caminho_do_relogio(dir_projeto: str) -> str:
    """Caminho do JSON de datação de um projeto (pode não existir)."""
    return os.path.join(dir_projeto, SUBDIR_RELOGIO, ARQUIVO_RELOGIO)


def ler_datacao_do_projeto(dir_projeto: str) -> Dict[str, Any]:
    """Lê a datação gravada pelo `MolecularClockController`, sem transformá-la.

    Parameters
    ----------
    dir_projeto : str
        Diretório do projeto (o que contém `out/`), já resolvido e contido em
        `PROJECTS_ROOT` pelo chamador.

    Returns
    -------
    dict
        ``{"executado": False, "motivo": str}`` quando o arquivo não existe;
        caso contrário ``{"executado": True, **campos_do_json}`` — os campos
        repassados como estão, inclusive ``estado``/``motivo`` do controlador.
        ``executado`` do serviço prevalece sobre uma chave homônima que o
        arquivo porventura traga.

    Raises
    ------
    ValueError
        O arquivo existe mas não é um objeto JSON (corrompido). Não é "não
        executado": é falha visível, e o router a traduz em 500.
    """
    caminho = caminho_do_relogio(dir_projeto)
    if not os.path.isfile(caminho):
        return {"executado": False, "motivo": _MOTIVO_NAO_EXECUTADO}

    with open(caminho, "r", encoding="utf-8") as f:
        dados = json.load(f)  # JSONDecodeError é ValueError

    if not isinstance(dados, dict):
        raise ValueError(
            f"{ARQUIVO_RELOGIO} is not a JSON object (type {type(dados).__name__})"
        )

    return {**dados, "executado": True}


def projeto_tem_arvores(dir_projeto: str) -> bool:
    """Há pelo menos uma árvore em `out/Trees` para a datação usar?"""
    dir_trees = os.path.join(dir_projeto, "out", "Trees")
    if not os.path.isdir(dir_trees):
        return False
    return any(nome.endswith(_EXTENSOES_DE_ARVORE) for nome in os.listdir(dir_trees))


def grupo_externo_no_config(dir_projeto: str) -> bool:
    """O `tree_config` salvo do projeto declara `molecular_clock_outgroup`?

    Sem grupo externo declarado o controlador não data — grava
    ``tentado_e_falhou`` (E12 §9.1: raiz procurada pelo LSD2 deu tMRCA 2521 e
    5774). A rota usa isto para recusar na hora, em vez de lançar um processo
    que só pode falhar. Só presença é conferida; interpretar o valor (lista,
    texto, caminho de arquivo) continua sendo do controlador.
    """
    backup = os.path.join(dir_projeto, "out", "outputs", "config_backup.json")
    try:
        with open(backup, "r", encoding="utf-8") as f:
            tree_config = json.load(f).get("tree_config") or {}
    except (OSError, ValueError, AttributeError):
        return False
    valor = tree_config.get("molecular_clock_outgroup") if isinstance(tree_config, dict) else None
    if isinstance(valor, (list, tuple)):
        return any(str(v).strip() for v in valor)
    return bool(valor and str(valor).strip())


def controlador_disponivel(path_base_workflow: str) -> bool:
    """O submódulo desta instalação tem o controlador de datação?"""
    caminho = os.path.join(path_base_workflow, *MODULO_DO_CONTROLADOR.split(".")) + ".py"
    return os.path.isfile(caminho)


def montar_comando_datacao(
    dir_projeto: str,
    grupo_externo: Optional[Sequence[str]] = None,
    arvore: Optional[str] = None,
    modelo: Optional[str] = None,
    ci: Optional[int] = None,
    threads: Optional[int] = None,
    blfix: bool = False,
) -> List[str]:
    """Linha de comando da datação isolada (CLI de E12.11).

    Mesmo interpretador que `execution_service.montar_comando` usa para o
    workflow completo; roda com ``cwd`` na raiz do submódulo, para o
    ``-m`` resolver. Os valores vão sempre na forma ``--opcao=valor``: um
    valor começando por ``-`` nunca vira opção do `argparse`. Parâmetro
    omitido não é passado — vale o `tree_config` salvo, e depois o padrão do
    controlador.
    """
    comando = ["python3", "-m", MODULO_DO_CONTROLADOR,
               f"--out={os.path.join(dir_projeto, 'out')}"]
    if grupo_externo:
        comando.append(f"--outgroup={','.join(grupo_externo)}")
    if arvore:
        comando.append(f"--tree={arvore}")
    if modelo:
        comando.append(f"--model={modelo}")
    if ci is not None:
        comando.append(f"--ci={ci}")
    if threads is not None:
        comando.append(f"--threads={threads}")
    if blfix:
        comando.append("--blfix")
    return comando
