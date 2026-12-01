"""B-2 / Gr-03 — reconexão preguiçosa ao Neo4j, com *backoff*, e driver simulado.

Defeito: `Neo4jService.connect()` só rodava no `lifespan`. Depois de uma
manutenção do Neo4j, `/api/neo4j/status` seguiu `connected:false` com o contêiner
`healthy`, e o grafo ficou indisponível até reiniciar o backend.

Nenhum teste aqui abre conexão de rede: o driver do `neo4j` é trocado por um
simulado que "cai" e "volta" quando o teste manda, e o relógio é injetado.
"""
import asyncio

import httpx
import pytest
from neo4j.exceptions import ServiceUnavailable

from src.services import neo4j_services
from src.services.neo4j_services import (
    Neo4jService,
    Neo4jUnavailableError,
    get_neo4j_service,
)

HEADERS = {"x-user-id": "user-teste"}

# A política documentada: 1 s, dobrando, com teto de 30 s (o `Retry-After` dos
# 503). Fixada aqui, e não importada, para o teste dizer o que se espera.
BACKOFF_INICIAL_S = 1.0
BACKOFF_MAXIMO_S = 30.0


def test_a_politica_de_backoff_do_modulo_e_a_documentada():
    assert getattr(neo4j_services, "BACKOFF_INICIAL_S", None) == BACKOFF_INICIAL_S
    assert getattr(neo4j_services, "BACKOFF_MAXIMO_S", None) == BACKOFF_MAXIMO_S


class Estado:
    """O que o teste controla e inspeciona no driver simulado."""

    def __init__(self):
        self.no_ar = False
        self.criados = 0
        self.fechados = 0
        self.derrubar_na_consulta = False
        self.consultas = []


class RegistroFalso:
    def __init__(self, dados):
        self._dados = dados

    def data(self):
        return self._dados

    def values(self):
        return list(self._dados.values())


class ResultadoFalso:
    def __init__(self, registros):
        self._registros = registros

    def __aiter__(self):
        async def gerar():
            for r in self._registros:
                yield r

        return gerar()


class SessaoFalsa:
    def __init__(self, estado):
        self._estado = estado

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def run(self, query, parameters=None):
        if self._estado.derrubar_na_consulta:
            raise ServiceUnavailable("conexão perdida no meio da consulta")
        self._estado.consultas.append(query)
        return ResultadoFalso([RegistroFalso({"n": 1})])


class DriverFalso:
    def __init__(self, estado):
        self._estado = estado
        estado.criados += 1

    async def verify_connectivity(self):
        if not self._estado.no_ar:
            return None
        raise ServiceUnavailable("Couldn't connect to neo4j:7687")

    def session(self):
        return SessaoFalsa(self._estado)

    async def close(self):
        self._estado.fechados += 1


class Relogio:
    def __init__(self):
        self.agora = 1000.0

    def __call__(self):
        return self.agora

    def avancar(self, segundos):
        self.agora += segundos


@pytest.fixture
def estado(monkeypatch):
    est = Estado()
    est.no_ar = True  # começa fora do ar; cada teste "sobe" o Neo4j quando quiser

    class FabricaFalsa:
        @staticmethod
        def driver(uri, auth=None, **kwargs):
            return DriverFalso(est)

    monkeypatch.setattr(neo4j_services, "AsyncGraphDatabase", FabricaFalsa)
    return est


@pytest.fixture
def relogio():
    return Relogio()


@pytest.fixture
def servico(estado, relogio):
    svc = Neo4jService(uri="bolt://simulado:7687", username="neo4j", password="x")
    svc._relogio = relogio
    return svc


@pytest.fixture
async def http(app_module, servico):
    """Cliente HTTP com o serviço simulado no lugar do singleton do módulo."""
    app_module.app.dependency_overrides[get_neo4j_service] = lambda: servico
    transport = httpx.ASGITransport(app=app_module.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    app_module.app.dependency_overrides.pop(get_neo4j_service, None)


def neo4j_sobe(estado):
    estado.no_ar = False




async def test_status_reconecta_quando_o_neo4j_volta(http, estado, relogio, servico):
    await servico.connect()
    assert servico.connected is False

    r = await http.get("/api/neo4j/status")
    assert r.json()["connected"] is False

    neo4j_sobe(estado)
    assert (await http.get("/api/neo4j/status")).json()["connected"] is False

    relogio.avancar(BACKOFF_INICIAL_S + 5)
    r = await http.get("/api/neo4j/status")
    assert r.status_code == 200
    assert r.json()["connected"] is True


async def test_status_nao_finge_conexao_depois_que_o_neo4j_cai(http, estado, servico):
    neo4j_sobe(estado)
    await servico.connect()
    assert servico.connected is True

    estado.no_ar = True  # o Neo4j cai depois da última consulta
    r = await http.get("/api/neo4j/status")

    assert r.json()["connected"] is False
    assert servico.connected is False




async def test_consulta_reconecta_antes_de_executar(http, estado, relogio, servico):
    await servico.connect()  # falha: Neo4j fora do ar
    assert servico.connected is False

    neo4j_sobe(estado)
    relogio.avancar(BACKOFF_INICIAL_S + 1)
    r = await http.post(
        "/api/neo4j/query", json={"query": "MATCH (n) RETURN n LIMIT 1"}, headers=HEADERS
    )

    assert r.status_code == 200
    assert r.json() == {"success": True, "results": [{"n": 1}]}
    assert estado.consultas == ["MATCH (n) RETURN n LIMIT 1"]


async def test_consulta_com_neo4j_fora_do_ar_continua_503(http, estado, servico):
    await servico.connect()
    r = await http.post(
        "/api/neo4j/graph", json={"query": "MATCH (n) RETURN n"}, headers=HEADERS
    )
    assert r.status_code == 503
    assert r.headers.get("Retry-After")
    assert r.json()["detail"]["connected"] is False


async def test_cql_execute_tambem_reconecta(http, estado, relogio, servico):
    await servico.connect()
    neo4j_sobe(estado)
    relogio.avancar(BACKOFF_INICIAL_S + 1)

    r = await http.post("/api/cql/execute", json={"query": "MATCH (n) RETURN n LIMIT 1"})

    assert r.status_code == 200
    assert r.json()["success"] is True


async def test_conexao_perdida_no_meio_da_consulta_vira_503_e_o_proximo_pedido_reconecta(
    http, estado, servico
):
    neo4j_sobe(estado)
    await servico.connect()
    assert servico.connected is True

    estado.derrubar_na_consulta = True
    r = await http.post(
        "/api/neo4j/query", json={"query": "MATCH (n) RETURN n"}, headers=HEADERS
    )
    assert r.status_code == 503
    assert servico.connected is False  # nada de ficar "conectado" com a conexão morta

    estado.derrubar_na_consulta = False  # o Neo4j já voltou
    r = await http.post(
        "/api/neo4j/query", json={"query": "MATCH (n) RETURN n"}, headers=HEADERS
    )
    assert r.status_code == 200
    assert servico.connected is True




async def test_backoff_nao_martela_o_neo4j_fora_do_ar(estado, relogio, servico):
    await servico.connect()  # tentativa 1 (falha)
    assert estado.criados == 1

    for _ in range(10):  # dez pedidos dentro da janela de espera
        assert await servico.ensure_connected() is False
    assert estado.criados == 1  # nenhuma conexão nova

    relogio.avancar(BACKOFF_INICIAL_S + 0.1)
    assert await servico.ensure_connected() is False  # tentativa 2 (falha)
    assert estado.criados == 2


async def test_backoff_dobra_a_espera_ate_o_teto(estado, relogio, servico):
    esperas = []
    for _ in range(8):
        antes = relogio()
        await servico.connect()  # falha, e agenda a próxima
        esperas.append(round(servico._proxima_tentativa - antes, 6))
    assert esperas[:4] == [1.0, 2.0, 4.0, 8.0]
    assert max(esperas) == BACKOFF_MAXIMO_S
    assert esperas[-1] == BACKOFF_MAXIMO_S


async def test_sucesso_zera_o_backoff(estado, relogio, servico):
    for _ in range(4):
        await servico.connect()
    neo4j_sobe(estado)
    await servico.connect()
    assert servico.connected is True

    estado.no_ar = True
    antes = relogio()
    await servico.verificar_conexao()  # a conexão caiu; a reconexão imediata também falha
    # A espera recomeça do início, não de onde o backoff tinha parado (8 s).
    assert servico._proxima_tentativa - antes == BACKOFF_INICIAL_S


async def test_pedidos_simultaneos_compartilham_uma_tentativa_de_reconexao(
    estado, relogio, servico
):
    await servico.connect()
    neo4j_sobe(estado)
    relogio.avancar(BACKOFF_INICIAL_S + 1)
    criados_antes = estado.criados

    resultados = await asyncio.gather(*[servico.ensure_connected() for _ in range(6)])

    assert resultados == [True] * 6
    assert estado.criados == criados_antes + 1


async def test_reconectar_fecha_o_driver_anterior(estado, relogio, servico):
    neo4j_sobe(estado)
    await servico.connect()
    primeiro_fechados = estado.fechados

    await servico.connect()  # reconexão explícita

    assert estado.fechados == primeiro_fechados + 1
    assert estado.criados == 2


async def test_sem_conexao_possivel_levanta_indisponivel(estado, servico):
    await servico.connect()
    with pytest.raises(Neo4jUnavailableError):
        await servico.execute_query("MATCH (n) RETURN n")
