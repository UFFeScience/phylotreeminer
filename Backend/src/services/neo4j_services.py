import asyncio
import pathlib
import time
from contextlib import asynccontextmanager
from typing import List, Dict, Any, Tuple, Callable

from neo4j import AsyncGraphDatabase
from neo4j.exceptions import ServiceUnavailable, SessionExpired
from neo4j.graph import Node, Relationship, Path

from src.config import get_settings
from src.logging_conf import obter_logger

env_path = pathlib.Path(__file__).resolve().parents[3] / ".env"
logger = obter_logger(__name__)

# Reconexão preguiçosa (B-2, Gr-03). Antes, `connect()` só rodava no `lifespan`:
# se o Neo4j estivesse fora do ar na subida do backend, ou reiniciasse depois,
# `/api/neo4j/status` ficava `connected:false` para sempre, com o contêiner do
# Neo4j `healthy`, até alguém reiniciar o backend. Agora cada consulta, e o
# `/status`, tentam reconectar — mas com espera crescente entre as tentativas,
# para um Neo4j fora do ar não receber uma conexão nova a cada requisição.
BACKOFF_INICIAL_S = 1.0
BACKOFF_MAXIMO_S = 30.0  # o mesmo valor do `Retry-After` dos 503
BACKOFF_FATOR = 2.0
# Teto da tentativa de conexão (o padrão do driver é 30 s): uma requisição não
# pode ficar presa meio minuto esperando um host que não responde.
TEMPO_LIMITE_CONEXAO_S = 10.0

class Neo4jUnavailableError(Exception):
    """Levantada quando uma operação é pedida com o driver desconectado.

    Substitui o antigo retorno de lista/dict vazio (M4.1): vazio é
    indistinguível de "consulta sem resultado", e o chamador precisa saber
    que a causa foi a conexão, não a query.
    """


class Neo4jService:
    def __init__(self, uri: str = None, username: str = None, password: str = None):
        settings = get_settings()
        self.uri = uri or settings.neo4j_uri
        self.username = username or settings.neo4j_username
        self.password = password or settings.neo4j_password
        self.driver = None
        self.connected = False
        if not self.password:
            logger.error("NEO4J_PASSWORD não definido (esperado em %s ou no ambiente)", env_path)
            raise ValueError("NEO4J_PASSWORD not defined in environment variables")

        # Estado da reconexão preguiçosa. `_relogio` é um ponto de injeção para
        # os testes avançarem o tempo sem dormir.
        self._relogio: Callable[[], float] = time.monotonic
        self._trava = asyncio.Lock()
        self._espera_atual = BACKOFF_INICIAL_S
        self._proxima_tentativa = 0.0


    def _reiniciar_backoff(self) -> None:
        self._espera_atual = BACKOFF_INICIAL_S
        self._proxima_tentativa = 0.0

    def _agendar_proxima_tentativa(self) -> None:
        """Depois de uma tentativa que falhou: espera `_espera_atual` e dobra a próxima."""
        self._proxima_tentativa = self._relogio() + self._espera_atual
        self._espera_atual = min(self._espera_atual * BACKOFF_FATOR, BACKOFF_MAXIMO_S)

    def _marcar_desconectado(self, causa: Exception) -> None:
        """Uma operação em andamento perdeu a conexão: o próximo pedido reconecta."""
        if self.connected:
            logger.warning("Conexão com o Neo4j perdida: %s", causa)
        self.connected = False
        self._reiniciar_backoff()

    async def _fechar_driver(self) -> None:
        driver, self.driver = self.driver, None
        if driver is not None:
            try:
                await driver.close()
            except Exception:
                logger.debug("Falha ao fechar o driver anterior do Neo4j", exc_info=True)

    async def connect(self):
        """Estabelece conexão com o banco Neo4j de forma assíncrona."""
        # Uma reconexão não pode deixar o driver anterior (e seu pool) para trás.
        await self._fechar_driver()
        try:
            self.driver = AsyncGraphDatabase.driver(
                self.uri,
                auth=(self.username, self.password),
                connection_timeout=TEMPO_LIMITE_CONEXAO_S,
            )
            await self.driver.verify_connectivity()
            self.connected = True
            self._reiniciar_backoff()
            logger.info("Conectado ao Neo4j (async) com sucesso!")
        except Exception as e:
            self.connected = False
            await self._fechar_driver()
            self._agendar_proxima_tentativa()
            logger.warning("Não foi possível conectar ao Neo4j: %s", e)

    async def ensure_connected(self) -> bool:
        """Garante a conexão, reconectando se preciso (com *backoff*).

        Devolve `True` se há conexão. Dentro da janela de espera de uma tentativa
        que falhou, devolve `False` sem tocar a rede; dois pedidos simultâneos
        compartilham uma única tentativa.
        """
        if self.connected:
            return True
        if self._relogio() < self._proxima_tentativa:
            return False
        async with self._trava:
            if self.connected:  # outro pedido reconectou enquanto este esperava a trava
                return True
            if self._relogio() < self._proxima_tentativa:
                return False
            await self.connect()
        return self.connected

    async def verificar_conexao(self) -> bool:
        """Estado REAL para `/status`: confirma a conexão viva ou tenta reconectar.

        `connected` só espelha a última operação; um Neo4j que caiu depois da
        última consulta continuaria "conectado" na tela.
        """
        if self.connected and self.driver is not None:
            try:
                await self.driver.verify_connectivity()
                return True
            except Exception as e:
                self._marcar_desconectado(e)
        return await self.ensure_connected()

    @asynccontextmanager
    async def _sessao(self):
        """Sessão do driver, depois de garantir a conexão.

        Sem conexão (ou com a conexão perdida durante a operação) levanta
        `Neo4jUnavailableError`, que os routers traduzem em 503.
        """
        if not await self.ensure_connected():
            raise Neo4jUnavailableError("Neo4j unavailable")
        try:
            async with self.driver.session() as session:
                yield session
        except (ServiceUnavailable, SessionExpired) as e:
            self._marcar_desconectado(e)
            raise Neo4jUnavailableError("Neo4j unavailable") from e

    async def close(self):
        """Fecha a conexão com o banco"""
        if self.driver:
            await self.driver.close()

    async def execute_query(self, query: str, parameters: Dict = None, user_id: str = None) -> List[Dict[str, Any]]:
        """Executa uma consulta Cypher assincronamente."""
        if parameters is None: parameters = {}
        parameters['user_id'] = user_id

        async with self._sessao() as session:
            result = await session.run(query, parameters or {})
            return [record.data() async for record in result]

    async def execute_batch_queries(self, queries: List[Tuple[str, Dict]]) -> List[Dict[str, Any]]:
        """
        Executa múltiplas queries Cypher em lote
        """
        results = []
        async with self._sessao() as session:
            for query, params in queries:
                try:
                    result = await session.run(query, params or {})
                    records = [record.data() async for record in result]
                    results.append({
                        "success": True,
                        "query": query,
                        "result": records
                    })
                except Exception as e:
                    results.append({
                        "success": False,
                        "query": query,
                        "error": str(e)
                    })
        
        return results

    async def get_graph_data(self, query: str = None, limit: int = 100, parameters: Dict = None) -> Dict[str, Any]:
        """
        Retorna dados do grafo formatados para visualização.
        Esta versão é mais robusta e processa qualquer tipo de retorno 
        (nós, relacionamentos e caminhos).
        """
        if not query:
            query = f"MATCH (n) RETURN n LIMIT {limit}"

        nodes = {}
        edges = {}

        async with self._sessao() as session:
            result = await session.run(query, parameters or {})
            
            async for record in result:
                for value in record.values():
                    if isinstance(value, Path):
                        for path_node in value.nodes:
                            node_id = path_node.element_id
                            if node_id not in nodes:
                                nodes[node_id] = {
                                    'id': node_id,
                                    'label': list(path_node.labels)[0] if path_node.labels else 'Node',
                                    'properties': dict(path_node),
                                    'title': dict(path_node).get('name', node_id)
                                }
                        for rel in value.relationships:
                            edge_id = rel.element_id
                            if edge_id not in edges:
                                edges[edge_id] = {
                                    'id': edge_id,
                                    'from': rel.start_node.element_id,
                                    'to': rel.end_node.element_id,
                                    'label': rel.type,
                                    'properties': dict(rel)
                                }

                    elif isinstance(value, Node):
                        node_id = value.element_id
                        if node_id not in nodes:
                            nodes[node_id] = {
                                'id': node_id,
                                'label': list(value.labels)[0] if value.labels else 'Node',
                                'properties': dict(value),
                                'title': dict(value).get('name', node_id)
                            }
                    
                    elif isinstance(value, Relationship):
                        edge_id = value.element_id
                        if edge_id not in edges:
                            edges[edge_id] = {
                                'id': edge_id,
                                'from': value.start_node.element_id,
                                'to': value.end_node.element_id,
                                'label': value.type,
                                'properties': dict(value)
                            }
                            for related_node in [value.start_node, value.end_node]:
                                node_id = related_node.element_id
                                if node_id not in nodes:
                                    nodes[node_id] = {
                                        'id': node_id,
                                        'label': list(related_node.labels)[0] if related_node.labels else 'Node',
                                        'properties': dict(related_node),
                                        'title': dict(related_node).get('name', node_id)
                                    }
        
        return {'nodes': list(nodes.values()), 'edges': list(edges.values())}
    
    async def update_connection(self, uri: str, username: str, password: str) -> bool:
        """
        Fecha a conexão atual, atualiza os detalhes e tenta reconectar.
        Retorna True se a nova conexão for bem-sucedida, False caso contrário.
        """
        if self.driver:
            await self.close()
        
        self.uri = uri
        self.username = username
        self.password = password
        
        try:
            await self.connect()
            return self.connected
        except Exception as e:
            print(f"Falha ao tentar nova conexão com Neo4j: {e}")
            self.connected = False
            self.driver = None
            return False

neo4j_service = Neo4jService()


def get_neo4j_service() -> Neo4jService:
    """Provider de DI (Arq-B/M5): routers recebem o serviço por
    `Depends(get_neo4j_service)` em vez de importar o singleton global
    diretamente — `neo4j_router.py`, `cql_router.py` e `cql_batch_router.py`
    já foram convertidos.

    Continua devolvendo o MESMO singleton de módulo, não um novo por
    requisição: o driver do neo4j é uma conexão de longa duração, gerida pelo
    `lifespan` de `app.py` (`connect()`/`close()`), não algo para abrir e
    fechar por requisição. O que muda é o ponto de acesso — call sites
    recebem por injeção, não por import direto —, não o ciclo de vida.
    """
    return neo4j_service