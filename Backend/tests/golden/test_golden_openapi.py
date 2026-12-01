"""Golden snapshot da tabela de rotas de `Backend/src/app.py`.

Congela o inventário de rotas ANTES de qualquer extração para `routers/*`
(M5.5, regra 4 do projeto: "golden test antes de mover código"). Este teste
não valida contrato de request/response — só que o CONJUNTO de rotas
(path, métodos, operationId, tags) não muda por baixo dos pés durante a
quebra do monólito.

Fonte de verdade: `app.openapi()['paths']`, não `grep "^@app\\."`. O grep só
enxerga rotas decoradas direto em `app.py`; `app.include_router(neo4j_router,
...)`, `cql_router`, `cql_batch_router` e `ncbi_router` (app.py:128-150)
entram na tabela em tempo de execução e não têm decorador `@app.` nenhum.
Confirmado nesta sessão: 33 rotas HTTP decoradas em `app.py` (32
get/post/put/delete/patch + 1 `@app.head("/")`, que o grep do handoff não
contava) + 12 vindas dos 4 routers incluídos = 45 operações HTTP no schema.
Os 2 WebSockets (`/ws/progress/{project_name}`, `/ws/system-performance`)
não aparecem em `openapi()` — FastAPI não os documenta — por isso são
cobertos à parte, por nome de rota.

Campos deliberadamente fora do snapshot: `description`/`summary` (gerados
de docstring, ruído puro) e os schemas de request/response (já cobertos
pelos golden de endpoint em `test_golden_endpoints.py`/`test_golden_compare.py`
para os que importam à ciência).
"""
import pytest

WEBSOCKETS_ESPERADOS = {
    "/ws/progress/{project_name}": "websocket_progress_endpoint",
    "/ws/system-performance": "websocket_performance_endpoint",
}


def _rotas_http(app):
    schema = app.openapi()
    rotas = []
    for path, operacoes in schema["paths"].items():
        for metodo, operacao in operacoes.items():
            if metodo not in ("get", "post", "put", "delete", "patch", "head", "options"):
                continue
            rotas.append({
                "path": path,
                "method": metodo.upper(),
                "operation_id": operacao.get("operationId"),
                "tags": sorted(operacao.get("tags", [])),
            })
    return rotas


def _achatar_rotas(routes):
    """`app.include_router(...)` no FastAPI 0.141 (Starlette 1.6) guarda o
    router incluído embrulhado em `_IncludedRouter`, em vez de copiar suas
    rotas para `app.routes` — `isinstance(r, WebSocketRoute)` direto em
    `app.routes` para de enxergar WebSocket de router incluído (Arq-B/M5
    moveu os dois WebSockets de `@app.websocket` para dentro de
    `execution_router`/`system_router`). Resolve recursivamente via
    `original_router.routes` para contar o que está de fato registrado."""
    from fastapi.routing import _IncludedRouter
    achatadas = []
    for r in routes:
        if isinstance(r, _IncludedRouter):
            achatadas.extend(_achatar_rotas(r.original_router.routes))
        else:
            achatadas.append(r)
    return achatadas


def _rotas_websocket(app):
    from starlette.routing import WebSocketRoute
    return [{"path": r.path, "name": r.name}
            for r in _achatar_rotas(app.routes) if isinstance(r, WebSocketRoute)]


@pytest.mark.golden
def test_openapi_routes_snapshot(app_module, snapshot):
    app = app_module.app
    payload = {
        "http_routes": _rotas_http(app),
        "websocket_routes": _rotas_websocket(app),
    }
    snapshot("openapi_routes", payload)


@pytest.mark.golden
def test_contagem_bate_com_grep(app_module):
    """Conferência independente do snapshot: recontagem via app.routes/openapi().

    Não usa `grep "^@app\\."` como o handoff original sugeriu — esse grep
    ignora as rotas de `include_router` (ver docstring do módulo) e por isso
    subconta. A contagem certa é: rotas HTTP no schema OpenAPI + WebSockets
    lidos direto de `app.routes`.
    """
    app = app_module.app
    schema = app.openapi()
    # 45 até E12.9/E12.12, que acrescentaram `/api/tree/{p}/divergence-dates`
    # e `/api/tree/{p}/molecular-clock/run` (diff do snapshot só aditivo).
    assert len(schema["paths"]) == 47, "número de paths no schema OpenAPI mudou"

    from starlette.routing import WebSocketRoute
    websockets = [r for r in _achatar_rotas(app.routes) if isinstance(r, WebSocketRoute)]
    assert len(websockets) == 2
    assert {r.path: r.name for r in websockets} == WEBSOCKETS_ESPERADOS
