from fastapi import APIRouter, Depends, HTTPException
from src.services.neo4j_services import get_neo4j_service, Neo4jUnavailableError
from src.logging_conf import obter_logger
import re

router = APIRouter()
logger = obter_logger(__name__)

NEO4J_RETRY_AFTER_SECONDS = "30"


def _neo4j_indisponivel() -> HTTPException:
    """503 uniforme para as rotas que dependem do Neo4j (M4.1)."""
    return HTTPException(
        status_code=503,
        detail={"connected": False, "message": "Neo4j unavailable. Try again shortly."},
        headers={"Retry-After": NEO4J_RETRY_AFTER_SECONDS},
    )


@router.post("/execute")
async def execute_cql(query_data: dict, neo4j_service = Depends(get_neo4j_service)):
    """
    Executa um ou múltiplos comandos CQL
    """
    try:
        query = query_data.get('query')
        parameters = query_data.get('parameters', {})
        user_id_request = query_data.get('user_id')
        
        if not query:
            raise HTTPException(status_code=400, detail="CQL query is required")

        if not await neo4j_service.ensure_connected():
            raise _neo4j_indisponivel()

        if user_id_request and "<<USER_UID>>" in query:
            query = query.replace("<<USER_UID>>", user_id_request)

        result = await neo4j_service.execute_query(query, parameters)

        return {
            "success": True,
            "execution_type": "single",
            "result": result,
            "message": "Query executed successfully"
        }

    except Neo4jUnavailableError:
        raise _neo4j_indisponivel()
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro na execução de CQL")
        raise HTTPException(status_code=500, detail="Error while running the query.")
    
@router.post("/execute-batch")
async def execute_batch_cql(query_data: dict, neo4j_service = Depends(get_neo4j_service)):
    """
    Executa comandos CQL em lote para mitigar overhead de rede e transações.
    """
    try:
        queries = query_data.get('queries', [])
        user_id_request = query_data.get('user_id')
        
        if not queries or not isinstance(queries, list):
            raise HTTPException(status_code=400, detail="The query list is required")

        if not await neo4j_service.ensure_connected():
            raise _neo4j_indisponivel()

        batch_payload = []
        for query in queries:
            if user_id_request and "<<USER_UID>>" in query:
                query = query.replace("<<USER_UID>>", user_id_request)
            batch_payload.append((query, {"user_id": user_id_request}))
            
        results = await neo4j_service.execute_batch_queries(batch_payload)
        
        success_count = sum(1 for r in results if r.get("success"))
        
        return {
            "success": True,
            "execution_type": "batch",
            "executed": success_count,
            "total": len(queries),
            "results": results
        }

    except Neo4jUnavailableError:
        raise _neo4j_indisponivel()
    except HTTPException:
        raise
    except Exception:
        logger.exception("Erro na execução de CQL em lote")
        raise HTTPException(status_code=500, detail="Error while running the batch query.")