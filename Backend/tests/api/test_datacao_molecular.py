"""E12.9/E12.12 — datação por relógio molecular leve (LSD2).

Contrato que estes testes travam:

- `GET /api/tree/{p}/divergence-dates`: projeto sem datação é **200** com
  `executado: false` e motivo (estado válido, não erro); com datação, os
  campos do `relogio_molecular.json` saem repassados sem transformação —
  inclusive `estado: "tentado_e_falhou"` e `motivo`; projeto inexistente é
  404; arquivo corrompido é 500 sem vazar detalhe.
- `POST /api/tree/{p}/molecular-clock/run`: dispara só a CLI do
  `MolecularClockController`, pelo mesmo mecanismo de `/projects/{p}/run`
  (subprocesso em `running_workflows`); recusa projeto sem árvores e projeto
  com execução viva (409), grupo externo não declarado e corpo inválido
  (422), e responde 503 quando o submódulo não tem o controlador.
- `tree_config.run_molecular_clock` atravessa a preparação da configuração
  de `/projects/{p}/run` sem ser descartado.

Tudo roda num `PROJECTS_ROOT` isolado em `tmp_path`: nenhum projeto real de
`BioComp_UFF/projects/` é lido ou escrito, e o controlador é um falso com a
mesma CLI, que só grava o JSON de exemplo — não roda IQ-TREE.
"""

import asyncio
import json
import os
import textwrap

import pytest

from src import config as _config
from src import seguranca as _seguranca
from src.services import execution_service as _exs
from src.services.workflow_runtime import running_workflows

NOME = "projeto_datacao"

#: Exemplo no formato que o `MolecularClockController` grava (contrato v1,
#: conferido contra `Zika_ZIKV480_reexec_20260901`): datas em ano decimal,
#: `*_lsd2` com o texto cru, `datas_por_clado` indexado por `str(clade_id)`.
EXEMPLO_RELOGIO = {
    "versao_do_contrato": 1,
    "estado": "executado",
    "motivo": None,
    "arvore_principal": "tree_dataset_final_mafft_iqtree.nexus",
    "taxa_subs_por_sitio_por_ano": 5.23609e-4,
    "intervalo_da_taxa": [4.9e-4, 5.6e-4],
    "tmrca": 1944.9262295081967,
    "tmrca_lsd2": "1944-12-05",
    "intervalo_do_tmrca": [1933.2849315068493, 1951.2602739726028],
    "solucao_unica": True,
    "percentual_de_ramos_internos_colapsados": 12.5,
    "datas_por_clado": {
        "969776583632805": {"clade_id": 969776583632805, "digest": "37201b4c",
                            "n_taxa": 2, "data_estimada": 2012.3525,
                            "data_estimada_lsd2": "2012-05-09",
                            "intervalo": [2012.1175, 2012.3525],
                            "n_taxa_do_clado_datado": 2,
                            "clado_datado_e_o_lado_canonico": True},
    },
    "timetree": "timetree.nex",
}

#: Falha declarada: o controlador grava o JSON também quando não data.
EXEMPLO_FALHA = {
    "versao_do_contrato": 1,
    "estado": "tentado_e_falhou",
    "motivo": "grupo externo não declarado (molecular_clock_outgroup)",
    "tmrca": None,
    "intervalo_do_tmrca": None,
    "taxa_subs_por_sitio_por_ano": None,
    "datas_por_clado": {},
}

#: Falso `workflow.controller.molecularClockController`: mesma CLI (`--out=`),
#: grava o JSON de exemplo e o argv recebido — não roda IQ-TREE.
CONTROLADOR_FALSO = textwrap.dedent(
    """
    import json, os, sys
    args = sys.argv[1:]
    out = next(a.split("=", 1)[1] for a in args if a.startswith("--out="))
    destino = os.path.join(out, "outputs", "molecular_clock")
    os.makedirs(destino, exist_ok=True)
    with open(os.path.join(destino, "argv.json"), "w") as f:
        json.dump(args, f)
    with open(os.path.join(destino, "relogio_molecular.json"), "w") as f:
        json.dump({dados}, f)
    print("clados datados: 1")
    """
)


@pytest.fixture
def raiz_isolada(tmp_path, monkeypatch):
    """`PROJECTS_ROOT` e `PATH_BASE_WORKFLOW` isolados em `tmp_path`."""
    raiz = tmp_path / "projetos"
    base_workflow = tmp_path / "biocomp"
    raiz.mkdir()
    base_workflow.mkdir()
    monkeypatch.setattr(_config, "PROJECTS_ROOT", str(raiz))
    monkeypatch.setattr(_config, "PATH_BASE_WORKFLOW", str(base_workflow))
    _seguranca.resetar_limitador()
    return raiz, base_workflow


@pytest.fixture
def projeto_com_arvores(raiz_isolada):
    raiz, base_workflow = raiz_isolada
    projeto = raiz / NOME
    (projeto / "out" / "Trees").mkdir(parents=True)
    (projeto / "out" / "outputs").mkdir(parents=True)
    (projeto / "out" / "Trees" / "tree_dataset_final_mafft_iqtree.nexus").write_text(
        "#NEXUS\n", encoding="utf-8")
    return projeto, base_workflow


def _instalar_controlador(base_workflow, dados=EXEMPLO_RELOGIO):
    pacote = base_workflow / "workflow" / "controller"
    pacote.mkdir(parents=True, exist_ok=True)
    (base_workflow / "workflow" / "__init__.py").write_text("", encoding="utf-8")
    (pacote / "__init__.py").write_text("", encoding="utf-8")
    (pacote / "molecularClockController.py").write_text(
        CONTROLADOR_FALSO.format(dados=repr(dados)), encoding="utf-8")


def _gravar_relogio(projeto, conteudo):
    destino = projeto / "out" / "outputs" / "molecular_clock"
    destino.mkdir(parents=True, exist_ok=True)
    (destino / "relogio_molecular.json").write_text(conteudo, encoding="utf-8")


def _gravar_config_backup(projeto, tree_config):
    (projeto / "out" / "outputs" / "config_backup.json").write_text(
        json.dumps({"tree_config": tree_config}), encoding="utf-8")


async def _esperar_fim(nome, limite_s=10.0):
    for _ in range(int(limite_s / 0.05)):
        if nome not in running_workflows:
            return
        await asyncio.sleep(0.05)
    raise AssertionError("processo de datação não terminou")



async def test_sem_datacao_responde_200_executado_false(client, projeto_com_arvores):
    r = await client.get(f"/api/tree/{NOME}/divergence-dates")
    assert r.status_code == 200
    corpo = r.json()
    assert corpo["executado"] is False
    assert corpo["motivo"]
    assert corpo["projeto"] == NOME
    assert corpo["em_execucao"] is False
    # "Não rodou" não vira objeto vazio de datação nem número-sentinela.
    assert "tmrca" not in corpo
    assert "datas_por_clado" not in corpo


async def test_com_datacao_repassa_campos_sem_transformar(client, projeto_com_arvores):
    projeto, _ = projeto_com_arvores
    _gravar_relogio(projeto, json.dumps(EXEMPLO_RELOGIO))

    r = await client.get(f"/api/tree/{NOME}/divergence-dates")
    assert r.status_code == 200
    corpo = r.json()
    assert corpo["executado"] is True
    assert corpo["projeto"] == NOME
    assert corpo["em_execucao"] is False
    for chave, valor in EXEMPLO_RELOGIO.items():
        assert corpo[chave] == valor, chave
    assert set(corpo) == set(EXEMPLO_RELOGIO) | {"executado", "projeto", "em_execucao"}


async def test_falha_declarada_sai_repassada_sem_virar_numero(client, projeto_com_arvores):
    """O controlador grava o JSON também quando não data. `executado` diz só
    que a etapa rodou; o desfecho é `estado`, e a ausência de data é `null`,
    nunca `0` (regra 5)."""
    projeto, _ = projeto_com_arvores
    _gravar_relogio(projeto, json.dumps(EXEMPLO_FALHA))

    r = await client.get(f"/api/tree/{NOME}/divergence-dates")
    assert r.status_code == 200
    corpo = r.json()
    assert corpo["executado"] is True
    assert corpo["estado"] == "tentado_e_falhou"
    assert corpo["motivo"] == EXEMPLO_FALHA["motivo"]
    assert corpo["tmrca"] is None
    assert corpo["taxa_subs_por_sitio_por_ano"] is None
    assert corpo["datas_por_clado"] == {}


async def test_json_corrompido_e_500_sem_vazar_detalhe(client, projeto_com_arvores):
    projeto, _ = projeto_com_arvores
    _gravar_relogio(projeto, '{"taxa_subs_por_sitio_por_ano": 5.2e-4, ')

    r = await client.get(f"/api/tree/{NOME}/divergence-dates")
    assert r.status_code == 500
    assert r.json() == {"detail": "Error while reading molecular dating."}


async def test_json_que_nao_e_objeto_e_500(client, projeto_com_arvores):
    projeto, _ = projeto_com_arvores
    _gravar_relogio(projeto, "[1, 2, 3]")

    r = await client.get(f"/api/tree/{NOME}/divergence-dates")
    assert r.status_code == 500


async def test_divergence_dates_projeto_inexistente_404(client, raiz_isolada):
    r = await client.get("/api/tree/projeto-que-nao-existe/divergence-dates")
    assert r.status_code == 404


async def test_divergence_dates_travessia_recusada(client, raiz_isolada):
    r = await client.get("/api/tree/..%2F..%2Fetc/divergence-dates")
    assert r.status_code in (403, 404)


async def test_em_execucao_reflete_processo_vivo(client, projeto_com_arvores):
    running_workflows[NOME] = object()
    try:
        r = await client.get(f"/api/tree/{NOME}/divergence-dates")
        assert r.status_code == 200
        assert r.json()["em_execucao"] is True
    finally:
        del running_workflows[NOME]



async def test_run_sem_controlador_na_instalacao_e_503(client, projeto_com_arvores):
    r = await client.post(f"/api/tree/{NOME}/molecular-clock/run",
                          json={"outgroup": ["KU321639.1"]})
    assert r.status_code == 503
    assert NOME not in running_workflows


async def test_run_projeto_sem_arvores_e_409(client, raiz_isolada):
    raiz, base_workflow = raiz_isolada
    (raiz / NOME / "out" / "outputs").mkdir(parents=True)
    _instalar_controlador(base_workflow)

    r = await client.post(f"/api/tree/{NOME}/molecular-clock/run",
                          json={"outgroup": ["KU321639.1"]})
    assert r.status_code == 409
    assert "trees" in r.json()["detail"]
    assert NOME not in running_workflows


async def test_run_com_execucao_viva_e_409(client, projeto_com_arvores):
    _, base_workflow = projeto_com_arvores
    _instalar_controlador(base_workflow)
    sentinela = object()
    running_workflows[NOME] = sentinela
    try:
        r = await client.post(f"/api/tree/{NOME}/molecular-clock/run",
                              json={"outgroup": ["KU321639.1"]})
        assert r.status_code == 409
        assert running_workflows[NOME] is sentinela
    finally:
        del running_workflows[NOME]


async def test_run_sem_grupo_externo_e_422_antes_de_lancar(client, projeto_com_arvores):
    """Sem grupo externo o controlador só pode gravar `tentado_e_falhou`
    (E12 §9.1); a rota recusa na hora em vez de lançar um processo inútil."""
    _, base_workflow = projeto_com_arvores
    _instalar_controlador(base_workflow)

    r = await client.post(f"/api/tree/{NOME}/molecular-clock/run")
    assert r.status_code == 422
    assert "Outgroup" in r.json()["detail"]
    assert NOME not in running_workflows


@pytest.mark.parametrize("corpo", [
    {"outgroup": ["-rf"]},                    # viraria opção da CLI
    {"outgroup": ["A,B"]},                    # vírgula é o separador da CLI
    {"outgroup": []},                         # lista vazia não é declaração
    {"outgroup": ["KU1"], "model": "GTR; rm"},
    {"outgroup": ["KU1"], "ci": -1},
    {"outgroup": ["KU1"], "threads": 0},
    {"outgroup": ["KU1"], "outgroups": ["x"]},  # campo desconhecido não é ignorado
])
async def test_run_corpo_invalido_e_422(client, projeto_com_arvores, corpo):
    _, base_workflow = projeto_com_arvores
    _instalar_controlador(base_workflow)
    r = await client.post(f"/api/tree/{NOME}/molecular-clock/run", json=corpo)
    assert r.status_code == 422
    assert NOME not in running_workflows


async def test_run_threads_acima_da_cpu_da_maquina_e_422(client, projeto_com_arvores):
    _, base_workflow = projeto_com_arvores
    _instalar_controlador(base_workflow)
    r = await client.post(f"/api/tree/{NOME}/molecular-clock/run",
                          json={"outgroup": ["KU1"], "threads": (os.cpu_count() or 1) + 1})
    assert r.status_code == 422


@pytest.mark.parametrize("arvore", ["nao_existe.nexus", "../../../../etc/passwd"])
async def test_run_arvore_inexistente_ou_fora_de_trees(client, projeto_com_arvores, arvore):
    _, base_workflow = projeto_com_arvores
    _instalar_controlador(base_workflow)
    r = await client.post(f"/api/tree/{NOME}/molecular-clock/run",
                          json={"outgroup": ["KU1"], "tree": arvore})
    assert r.status_code in (403, 404)
    assert NOME not in running_workflows


async def test_run_projeto_inexistente_404(client, raiz_isolada):
    r = await client.post("/api/tree/projeto-que-nao-existe/molecular-clock/run")
    assert r.status_code == 404


@pytest.mark.parametrize("nome", ["a b", "a.b", "..%2Fetc"])
async def test_run_nome_invalido_recusado(client, raiz_isolada, nome):
    r = await client.post(f"/api/tree/{nome}/molecular-clock/run")
    assert r.status_code in (400, 403, 404)


async def test_run_dispara_so_a_datacao_e_resultado_fica_consultavel(
    client, projeto_com_arvores
):
    """Ponta a ponta com processo real: o POST lança a CLI do controlador, o
    processo entra em `running_workflows` (logo `/projects/status` o vê como
    `running`), sai dele ao terminar, e o GET passa a devolver a datação."""
    projeto, base_workflow = projeto_com_arvores
    _instalar_controlador(base_workflow)

    r = await client.post(
        f"/api/tree/{NOME}/molecular-clock/run",
        json={"outgroup": ["KU321639.1", "KU501215.1"],
              "tree": "tree_dataset_final_mafft_iqtree.nexus", "ci": 100, "threads": 1})
    assert r.status_code == 202, r.text
    assert r.json()["projeto"] == NOME
    assert NOME in running_workflows

    status = (await client.get("/projects/status")).json()
    assert status[NOME] == "running"

    await _esperar_fim(NOME)

    argv = json.loads(
        (projeto / "out" / "outputs" / "molecular_clock" / "argv.json").read_text())
    assert argv == [
        f"--out={projeto / 'out'}",
        "--outgroup=KU321639.1,KU501215.1",
        "--tree=tree_dataset_final_mafft_iqtree.nexus",
        "--ci=100",
        "--threads=1",
    ]

    corpo = (await client.get(f"/api/tree/{NOME}/divergence-dates")).json()
    assert corpo["executado"] is True
    assert corpo["estado"] == "executado"
    assert corpo["tmrca"] == EXEMPLO_RELOGIO["tmrca"]
    assert corpo["datas_por_clado"] == EXEMPLO_RELOGIO["datas_por_clado"]
    # A datação isolada não toca as árvores.
    assert [p.name for p in (projeto / "out" / "Trees").iterdir()] == [
        "tree_dataset_final_mafft_iqtree.nexus"]


async def test_run_usa_grupo_externo_do_config_salvo(client, projeto_com_arvores):
    """Sem corpo, vale o `tree_config` de `config_backup.json` — a CLI do
    controlador o lê sozinha, e a rota não repassa `--outgroup`."""
    projeto, base_workflow = projeto_com_arvores
    _instalar_controlador(base_workflow)
    _gravar_config_backup(projeto, {"molecular_clock_outgroup": ["KU321639.1"]})

    r = await client.post(f"/api/tree/{NOME}/molecular-clock/run")
    assert r.status_code == 202, r.text
    await _esperar_fim(NOME)

    argv = json.loads(
        (projeto / "out" / "outputs" / "molecular_clock" / "argv.json").read_text())
    assert argv == [f"--out={projeto / 'out'}"]



def test_run_molecular_clock_atravessa_a_preparacao_da_configuracao():
    """`preparar_configuracao_run` só reescreve caminhos; o campo novo chega
    ao `-cw` do workflow como `model_selection`/`mrbayes_*` já chegam."""
    config = {
        "tree_config": {"input_path": "/x/dados/entrada", "run_molecular_clock": True,
                        "model_selection": "modelfinder"},
        "subtree_config": {"subtree_miner_configs": {}},
    }
    serializado = _exs.preparar_configuracao_run("p", config, "/raiz", "/dados")
    tree_config = json.loads(serializado)["tree_config"]
    assert tree_config["run_molecular_clock"] is True
    assert tree_config["model_selection"] == "modelfinder"
