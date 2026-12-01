# `get_metadata_cache` é acessado via módulo qualificado (`tms.get_metadata_cache`,
# não `from ... import get_metadata_cache`) porque `test_cpu_bound_to_thread.py`
# o troca por um fake, e só um lookup em tempo de chamada sobre o módulo
# enxerga a troca (mesma convenção de `PROJECTS_ROOT` em src/config.py).
import asyncio
import json
import os
from typing import Annotated, List, Optional

from Bio import Phylo
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from src import config as cfg
from src.logging_conf import obter_logger
from src.services import tree_metadata_service as tms
from src.services import tree_compare_service as tcs
from src.services import pattern_analysis_service as pas
from src.services import datacao_molecular as dtm
from src.services import execution_service as exs
from src.services.execution_state import resolver_estado
from src.services.genericOWIDAnalyzer import GenericOWIDAnalyzer
from src.services.workflow_runtime import running_workflows
from src.seguranca import limitar_taxa, resolve_within
from src.suporte_de_ramo import ler_suporte_do_projeto
from src.suporte_metodologico import ler_suporte_metodologico_do_projeto
from src.utils.treePlot import render_annotated_tree

router = APIRouter()
logger = obter_logger(__name__)


@router.post("/api/tree/compare")
async def compare_trees(tree_data: dict):
    """
    Compara duas árvores filogenéticas no formato Nexus
    """
    try:
        return await asyncio.to_thread(tcs._comparar_arvores_sync, tree_data)
    except HTTPException:
        raise
    except ValueError:
        logger.warning("Entrada inválida em /api/tree/compare", exc_info=True)
        raise HTTPException(status_code=400, detail="Invalid input for tree comparison.")
    except Exception:
        logger.exception("Erro ao comparar árvores")
        raise HTTPException(status_code=500, detail="Error while comparing trees.")


@router.get("/api/tree/pattern-analysis/{project_name}")
async def analyze_tree_patterns(
    project_name: str,
    rare_threshold: float = Query(0.3, ge=0.0, le=1.0),
    robust_threshold: float = Query(0.6, ge=0.0, le=1.0),
    min_pattern_size: int = Query(1, ge=1),
    max_pattern_size: int = Query(100, ge=1)
):
    """
    Analisa padrões de assinatura única e padrões quase-invariantes em todas as árvores de um projeto.
    """
    try:
        return await asyncio.to_thread(
            pas._analisar_padroes_sync,
            project_name, rare_threshold, robust_threshold, min_pattern_size, max_pattern_size,
            cfg.PROJECTS_ROOT,
        )
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro na análise de padrões do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error in pattern analysis.")


@router.post("/api/owid/metadata/")
async def get_owid_metadata(request: Request):
    try:
        data = await request.json()
        analyzer = GenericOWIDAnalyzer(data)
        report = analyzer.generate_comprehensive_report()
        return JSONResponse(content=report)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao processar JSON em /api/owid/metadata/")
        raise HTTPException(status_code=400, detail="Error while processing the submitted JSON.")


@router.get("/api/tree/{project_name}/search-nodes")
async def search_tree_nodes(
    project_name: str,
):
    """Retorna apenas os IDs dos nós que correspondem aos filtros."""
    metadata_path = os.path.join(cfg.PROJECTS_ROOT, project_name, 'out', 'outputs', "metadata.json")
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Metadata not found")

    try:
        cache = await asyncio.to_thread(tms.get_metadata_cache, metadata_path)
        nodes = cache["nodes"]

        return nodes

    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao buscar nós do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error while searching tree nodes.")


@router.get("/api/tree/{project_name}/node/{node_id}")
async def get_node_details(project_name: str, node_id: str):
    """Busca os detalhes de um único nó."""
    metadata_path = os.path.join(cfg.PROJECTS_ROOT, project_name, 'out', 'outputs', "metadata.json")
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Metadata not found")

    try:

        cache = await asyncio.to_thread(tms.get_metadata_cache, metadata_path)

        node = cache["node_index"].get(node_id)

        if not node:
            raise HTTPException(status_code=404, detail="Node not found in metadata")

        return node
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao buscar detalhes do nó '%s' no projeto '%s'", node_id, project_name)
        raise HTTPException(status_code=500, detail="Error while fetching node details.")


@router.get("/api/tree/{project_name}/insights")
async def get_tree_insights(project_name: str):
    """Processa agregações e métricas de forma iterativa no servidor."""
    metadata_path = os.path.join(cfg.PROJECTS_ROOT, project_name, 'out', 'outputs', "metadata.json")
    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Metadata not found")

    try:

        cache = await asyncio.to_thread(tms.get_metadata_cache, metadata_path)

        return cache["insights"]
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao gerar insights do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error while generating tree insights.")


@router.get("/api/tree/{project_name}/branch-support")
async def get_branch_support(
    project_name: str,
    tree: Optional[str] = Query(
        None,
        description="Nome de um único arquivo de árvore em out/Trees. Omitido, lê todos.",
    ),
):
    """Suporte de ramo por clado, **com o método e a métrica de origem** (M3.1).

    É a primeira rota que leva ao usuário o suporte que o pipeline já calcula e
    grava no Nexus. Cada ramo sai com `valor`, `metrica` e `metodo`, e nada é
    normalizado: UFBoot (IQ-TREE) e FBP (RAxML-NG) dividem a escala 0-100 sem
    serem a mesma métrica, e o suporte local do FastTree (0-1) é outra coisa
    ainda (DEC-064). Um campo genérico `support` seria pior que não expor nada.

    Método sem métrica declarada (NJ/UPGMA) devolve `metrica: null` com o
    motivo e lista de ramos vazia — nunca `0` (regra 5).
    """
    dir_trees = resolve_within(cfg.PROJECTS_ROOT, project_name, "out", "Trees")
    if not os.path.isdir(dir_trees):
        raise HTTPException(status_code=404, detail="Trees directory not found")

    if tree is not None:
        caminho = resolve_within(dir_trees, tree)
        if not os.path.isfile(caminho):
            raise HTTPException(status_code=404, detail="Tree not found")
        tree = os.path.basename(caminho)

    try:
        resultado = await asyncio.to_thread(ler_suporte_do_projeto, dir_trees, tree)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao ler suporte de ramo do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error while reading branch support.")

    resultado["projeto"] = project_name
    return resultado


@router.get("/api/tree/{project_name}/methodological-support")
async def get_methodological_support(
    project_name: str,
    alinhador: Optional[str] = Query(
        None,
        description="Restringe o universo a um alinhador (ex.: 'mafft'). Omitido, usa todos os pipelines em disco.",
    ),
):
    """Suporte metodológico por clado — a outra metade de M3 (M3.3/M3.4).

    Complementa `/branch-support`: aquela rota mede robustez **amostral**
    (bootstrap, dentro de um pipeline); esta mede robustez **metodológica**
    (`sup(b) = |pipelines que recuperam b| / M`, `03-metricas §4.1`) — quantos
    pipelines diferentes (alinhador × método de inferência) concordam no mesmo
    clado. As duas métricas são ortogonais por construção: um clado pode ter
    bootstrap máximo e suporte metodológico baixo, e é exatamente essa
    discordância que o argumento do artigo mede (`make main-result`).

    `clade_id` usa a mesma identidade canônica (D3/D5) de `/branch-support`,
    `metadata.json`, FPMax e Neo4j — o cliente cruza as duas rotas por esse
    campo para mostrar bootstrap e suporte metodológico lado a lado do mesmo
    ramo.
    """
    dir_trees = resolve_within(cfg.PROJECTS_ROOT, project_name, "out", "Trees")
    if not os.path.isdir(dir_trees):
        raise HTTPException(status_code=404, detail="Trees directory not found")

    try:
        resultado = await asyncio.to_thread(
            ler_suporte_metodologico_do_projeto, dir_trees, alinhador
        )
    except ValueError:
        logger.warning(
            "Alinhador '%s' não encontrado no projeto '%s'", alinhador, project_name
        )
        raise HTTPException(status_code=404, detail="Aligner not found in this project.")
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao ler suporte metodológico do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error while reading methodological support.")

    resultado["projeto"] = project_name
    return resultado


@router.get("/api/tree/{project_name}/divergence-dates")
async def get_divergence_dates(project_name: str):
    """Datação por relógio molecular leve (LSD2) do projeto — E12.9.

    Leitura pura de ``out/outputs/molecular_clock/relogio_molecular.json``,
    gravado pelo `MolecularClockController`: os campos saem como estão
    (taxa, tMRCA, intervalos, `solucao_unica`, `datas_por_clado` indexado pelo
    mesmo `clade_id` canônico de `/branch-support`). Nada é recalculado.

    Projeto sem datação responde **200** com ``executado: false`` e o motivo —
    "não rodou ainda" é estado válido, não erro. Projeto inexistente é 404.
    ``em_execucao`` diz se há processo vivo no projeto agora (workflow completo
    ou datação isolada), para o cliente saber que o dado pode mudar.
    """
    dir_projeto = resolve_within(cfg.PROJECTS_ROOT, project_name)
    if not os.path.isdir(dir_projeto):
        raise HTTPException(status_code=404, detail="Project not found.")

    try:
        resultado = await asyncio.to_thread(dtm.ler_datacao_do_projeto, dir_projeto)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao ler datação molecular do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error while reading molecular dating.")

    resultado["projeto"] = project_name
    resultado["em_execucao"] = project_name in running_workflows
    return resultado


#: Acesso de grupo externo como aparece no rótulo da ponta. Sem vírgula (é o
#: separador da CLI) e sem começar por `-`.
_ACESSO = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9_.|-]*$", max_length=64)]


class ParametrosDaDatacao(BaseModel):
    """Corpo opcional de `POST .../molecular-clock/run` (E12.12).

    Todo campo omitido cai no `tree_config` salvo do projeto
    (`config_backup.json`) e, depois, no padrão do `MolecularClockController`.
    Os nomes espelham a CLI do controlador (E12.11), não os do `tree_config`.
    """
    model_config = ConfigDict(extra="forbid")

    outgroup: Optional[List[_ACESSO]] = Field(
        None, min_length=1,
        description="Acessos do grupo externo (obrigatório se o tree_config do projeto não declara "
                    "`molecular_clock_outgroup`; E12 §9.1).")
    tree: Optional[str] = Field(
        None, description="Árvore principal (nome de arquivo em out/Trees).")
    model: Optional[str] = Field(
        None, pattern=r"^[A-Za-z][A-Za-z0-9+._]*$", max_length=64,
        description="Modelo de substituição do IQ-TREE (padrão do controlador: GTR+G).")
    ci: Optional[int] = Field(None, ge=0, description="Réplicas do --date-ci (0 = sem intervalo).")
    threads: Optional[int] = Field(
        None, ge=1,
        description="Threads do IQ-TREE; teto é a CPU da máquina em execução. Mais de 1 muda o "
                    "ponto estimado entre corridas (ver o controlador).")
    blfix: bool = Field(False, description="Não reotimizar comprimentos de ramo (-blfix).")


@router.post(
    "/api/tree/{project_name}/molecular-clock/run",
    status_code=202,
    dependencies=[Depends(limitar_taxa("molecular-clock-run"))],
)
async def run_molecular_clock(project_name: str, parametros: Optional[ParametrosDaDatacao] = None):
    """Dispara **só** a datação (E12.12) sobre as árvores já em ``out/Trees``.

    Não reusa `rerun_workflow`, que reexecuta o pipeline inteiro (DEC-127).
    Chama a CLI do próprio `MolecularClockController` (E12.11), pelo mesmo
    mecanismo de `/projects/{nome}/run`: subprocesso registrado em
    `running_workflows`, saída transmitida em `/ws/progress/{nome}` e estado
    consultável em `/projects/status` (``running`` enquanto vivo). O
    resultado — sucesso ou ``tentado_e_falhou`` com motivo — aparece em
    `GET /api/tree/{nome}/divergence-dates` quando o processo termina, e
    substitui a datação anterior do projeto, se houver.

    Raises
    ------
    HTTPException 400: nome de projeto inválido.
    HTTPException 404: projeto não encontrado; `tree` não existe em out/Trees.
    HTTPException 409: projeto sem árvores, ou já há processo vivo no projeto
        (workflow completo ou outra datação).
    HTTPException 422: corpo inválido; grupo externo não declarado nem no corpo
        nem no tree_config do projeto; `threads` acima da CPU da máquina.
    HTTPException 503: o submódulo desta instalação não tem o controlador.
    HTTPException 500: falha ao iniciar o processo.
    """
    parametros = parametros or ParametrosDaDatacao()

    if not exs.nome_de_projeto_valido(project_name):
        raise HTTPException(status_code=400, detail="Invalid project name.")
    dir_projeto = resolve_within(cfg.PROJECTS_ROOT, project_name)
    if not os.path.isdir(dir_projeto):
        raise HTTPException(status_code=404, detail="Project not found.")

    # Mesmo critério de DELETE /projects/{nome} (DEC-053): além do dict em
    # memória, `resolver_estado` enxerga execução lançada por fora da API.
    estado = resolver_estado(dir_projeto, em_execucao=project_name in running_workflows)
    if estado.estado == "running":
        raise HTTPException(
            status_code=409,
            detail=f"Project '{project_name}' already has a run in progress.",
        )

    if not dtm.projeto_tem_arvores(dir_projeto):
        raise HTTPException(
            status_code=409,
            detail="The project has no trees in out/Trees yet; run the workflow before dating.",
        )

    arvore = None
    if parametros.tree is not None:
        dir_trees = resolve_within(dir_projeto, "out", "Trees")
        caminho = resolve_within(dir_trees, parametros.tree)
        if not os.path.isfile(caminho):
            raise HTTPException(status_code=404, detail="Tree not found")
        arvore = os.path.basename(caminho)

    if not parametros.outgroup and not dtm.grupo_externo_no_config(dir_projeto):
        raise HTTPException(
            status_code=422,
            detail="Outgroup not declared: send `outgroup` or declare "
                   "`molecular_clock_outgroup` in the project tree_config.",
        )

    # Regra 8 do CLAUDE.md: o teto é a máquina em execução, não um número fixo.
    cpus = os.cpu_count() or 1
    if parametros.threads is not None and parametros.threads > cpus:
        raise HTTPException(
            status_code=422,
            detail=f"`threads` exceeds this machine's CPUs ({cpus}).",
        )

    if not dtm.controlador_disponivel(cfg.PATH_BASE_WORKFLOW):
        logger.warning("Controlador de datação ausente em %s", cfg.PATH_BASE_WORKFLOW)
        raise HTTPException(
            status_code=503,
            detail="Standalone dating run is unavailable in this installation.",
        )

    command = dtm.montar_comando_datacao(
        dir_projeto,
        grupo_externo=parametros.outgroup,
        arvore=arvore,
        modelo=parametros.model,
        ci=parametros.ci,
        threads=parametros.threads,
        blfix=parametros.blfix,
    )
    logger.info("Datação isolada do projeto '%s': %s", project_name, " ".join(command))

    try:
        process = await exs.iniciar_subprocesso(command, cwd=cfg.PATH_BASE_WORKFLOW)
        exs.registrar_execucao(project_name, process)
    except HTTPException:
        raise
    except Exception:
        logger.exception("Falha ao iniciar a datação do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Failed to start dating.")

    return {
        "message": f"Molecular dating for project '{project_name}' started.",
        "projeto": project_name,
    }


@router.get("/api/tree/metadata/{project_name}", status_code=202)
async def get_tree_metadata(project_name: str):
    """
    Obtém metadados para os nós de uma árvore filogenética.
    """
    project_path = os.path.join(cfg.PROJECTS_ROOT, project_name)
    metadata_path = os.path.join(project_path, 'out', 'outputs', "metadata.json")

    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Metadata file not found")

    try:
        with open(metadata_path, 'r') as f:
            metadata = json.load(f)


        return [metadata[0][0]]

    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao ler metadata do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error while reading metadata.")


@router.get("/api/gen_plot/{project_name}", status_code=200)
async def generate_tree_plot(project_name: str):
    project_path = os.path.join(cfg.PROJECTS_ROOT, project_name)

    tree_path = os.path.join(project_path, 'out', 'Trees', 'tree_dataset_final_mafft_iqtree.nwk')
    nexus_path = os.path.join(project_path, 'out', 'Trees', 'tree_dataset_final_mafft_iqtree.nexus')
    plot_dir = os.path.join(project_path, 'out', 'outputs', "plot")
    plot_path = os.path.join(plot_dir, "arvore_anotada_final.png")
    metadata_path = os.path.join(project_path, 'out', 'outputs', "metadata.json")

    if not os.path.exists(metadata_path):
        raise HTTPException(status_code=404, detail="Metadata not found")

    if not os.path.exists(tree_path):
        if os.path.exists(nexus_path):
            try:
                logger.info("Convertendo arquivo NEXUS para Newick (projeto '%s')...", project_name)
                await asyncio.to_thread(Phylo.convert, nexus_path, 'nexus', tree_path, 'newick')
            except HTTPException:
                raise
            except Exception:
                logger.exception("Erro ao converter NEXUS para Newick (projeto '%s')", project_name)
                raise HTTPException(status_code=500, detail="Error while converting tree from NEXUS to Newick.")
        else:
            raise HTTPException(status_code=404, detail="Tree files (.nwk or .nexus) not found")

    try:
        os.makedirs(plot_dir, exist_ok=True)

        cache = await asyncio.to_thread(tms.get_metadata_cache, metadata_path)
        node_index = cache["node_index"]  # dict indexado pela chave, acesso O(1) no ETE3 (M4.12: era cache["nodes"], uma lista)

        # B4 (revisão de M4.10): render_annotated_tree usa ete3/PyQt, que
        # exige rodar na main thread — chamá-la via asyncio.to_thread causa
        # SIGSEGV ("QApplication was not created in the main() thread"),
        # confirmado por execução real. Fica síncrona no event loop, como
        # antes de M4.10; só a parte que é de fato thread-safe foi movida.
        if not os.path.exists(plot_path):
            render_annotated_tree(
                tree_file=tree_path,
                metadata_dict=node_index,
                output_file=plot_path
            )

        return FileResponse(plot_path, media_type="image/png")

    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro ao gerar a visualização do projeto '%s'", project_name)
        raise HTTPException(status_code=500, detail="Error while generating the visualization.")
