"""Consultas prontas do grafo filtram por projeto, com `$project` como parâmetro do driver."""
import inspect
import re

import pytest

from src.graph_queries import catalogo
from src.graph_queries.catalogo import CATALOGO, obter_catalogo


def test_toda_consulta_com_project_declara_o_parametro():
    for chave, entrada in CATALOGO.items():
        q = entrada["query_projeto"]
        if q is None:
            assert "$project" not in entrada["query"], chave
            continue
        assert "$project" in q, chave
        assert "project" in entrada["parametros"], chave
        # parte de Tree: Subtree não tem `project`
        assert re.search(r"\(t:Tree \{project: \$project\}\)", q), chave


def test_catalogo_nao_interpola_o_projeto_em_string():
    fonte = inspect.getsource(catalogo)
    assert 'f"' not in fonte and "f'" not in fonte
    assert ".format(" not in fonte and "% " not in fonte.split("CATALOGO")[1]


def test_catalogo_lista_projetos_sem_parametro():
    e = CATALOGO["projects_in_graph"]
    assert e["parametros"] == {} and e["query_projeto"] is None
    assert "t.project" in e["query"] and "count(t)" in e["query"]


def test_forma_antiga_do_retorno_segue_presente():
    for entrada in obter_catalogo().values():
        assert {"name", "description", "type", "query"} <= set(entrada)
        assert {"parametros", "query_projeto"} <= set(entrada)


@pytest.fixture
def servico_espiao(app_module, monkeypatch):
    from src.services.neo4j_services import neo4j_service

    chamadas = []

    async def execute_query(query, parameters=None):
        chamadas.append(("query", query, dict(parameters or {})))
        return []

    async def get_graph_data(query, parameters=None):
        chamadas.append(("graph", query, dict(parameters or {})))
        return {"nodes": [], "edges": []}

    monkeypatch.setattr(neo4j_service, "connected", True)
    monkeypatch.setattr(neo4j_service, "execute_query", execute_query)
    monkeypatch.setattr(neo4j_service, "get_graph_data", get_graph_data)
    return chamadas


@pytest.mark.parametrize("rota,tipo", [("/api/neo4j/query", "query"), ("/api/neo4j/graph", "graph")])
async def test_rota_repassa_project_ao_driver_como_parametro(client, servico_espiao, rota, tipo):
    consulta = CATALOGO["all_trees"]["query_projeto"]
    r = await client.post(
        rota,
        json={"query": consulta, "parameters": {"project": "Zika_21seq_validacao"}},
        headers={"x-user-id": "user-teste"},
    )
    assert r.status_code == 200
    kind, query, params = servico_espiao[0]
    assert kind == tipo
    assert query == consulta and "Zika_21seq_validacao" not in query
    assert params == {"project": "Zika_21seq_validacao", "user_id": "user-teste"}
