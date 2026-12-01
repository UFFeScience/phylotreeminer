"""Configuração centralizada do backend (Arq-B, M5).

Antes desta extração, cada módulo lia `os.getenv`/`os.environ` para o que
precisava — CORS em `app.py:102`, `ADMIN_TOKEN` em `seguranca.py`, as três
credenciais do Neo4j em `services/neo4j_services.py`, `LOG_LEVEL` em
`logging_conf.py`, e um punhado de tetos de upload/JSON como constantes
soltas em `app.py`. É o mesmo defeito de D5 (duas fontes de verdade), agora
em configuração, em vez de em dado científico.

`Settings` reúne tudo num só lugar, lido uma vez. **Todo valor-padrão aqui é
idêntico ao que o `os.getenv(..., padrão)` correspondente já usava** — esta
é uma extração pura (regra 4/6 do CLAUDE.md), nenhum comportamento observável
muda. `pydantic-settings` casa `CORS_ORIGINS` (variável de ambiente) com
`cors_origins` (campo) sem diferenciar maiúscula/minúscula — é o padrão da
biblioteca, não precisa de alias explícito.

Serviço não conhece FastAPI (docs/agents/03-backend-core.md §5): este módulo
não importa `fastapi` nem levanta `HTTPException` — só valores.
"""
import os
import sys
from pathlib import Path
from typing import List, Optional

from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(_REPO_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",  # o .env do projeto tem outras chaves além destas.
    )

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    admin_token: Optional[str] = None

    log_level: str = "INFO"

    neo4j_uri: str = "bolt://localhost:7687"
    neo4j_username: str = "neo4j"
    neo4j_password: Optional[str] = None

    max_upload_bytes: int = 200 * 1024 * 1024
    max_upload_files: int = 50
    max_zip_expansion_ratio: int = 100
    max_json_inline_bytes: int = 8 * 1024 * 1024

    ncbi_retmax_maximo: int = 500

    @property
    def allowed_origins(self) -> List[str]:
        """Mesma lógica de `app.py:102`: split por vírgula, tiras vazias fora."""
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


def get_settings() -> Settings:
    """Lê o ambiente (e o `.env`) a cada chamada — **sem** cache.

    `exigir_admin` (seguranca.py) chama isto a cada requisição, e os testes
    de M4.4 (`test_admin_token.py`) usam `monkeypatch.setenv`/`delenv` por
    caso — exatamente como o `os.getenv("ADMIN_TOKEN")` original, que também
    lia o ambiente a cada chamada, sem cache. Um `lru_cache` aqui congelaria
    o primeiro valor lido e quebraria esses testes silenciosamente. Os
    chamadores que só precisam ler uma vez (CORS em app.py, o singleton do
    Neo4j) já fazem isso no próprio call site, no momento certo.
    """
    return Settings()


ALLOWED_ORIGINS = get_settings().allowed_origins


# Testes que isolam PROJECTS_ROOT trocam `src.config.PROJECTS_ROOT`; routers leem `config.PROJECTS_ROOT` em tempo de chamada.
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PATH_BASE_WORKFLOW = os.path.abspath(os.path.join(BASE_DIR, "../../BioComp_UFF"))
DATA_ROOT = os.path.join(PATH_BASE_WORKFLOW, "data")
PROJECTS_ROOT = os.path.join(PATH_BASE_WORKFLOW, "projects")
WORKFLOW_SCRIPT_PATH = os.path.join(PATH_BASE_WORKFLOW, "workflow.py")
NCBI_WORK_DIR = os.path.join(BASE_DIR, "temp_ncbi")
os.makedirs(NCBI_WORK_DIR, exist_ok=True)

# `workflow.*` exige PATH_BASE_WORKFLOW no sys.path antes de qualquer import do submódulo.
if PATH_BASE_WORKFLOW not in sys.path:
    sys.path.insert(0, PATH_BASE_WORKFLOW)

# `projects/` é saída das execuções e não vem do git: num clone novo ela ainda não existe.
os.makedirs(PROJECTS_ROOT, exist_ok=True)

if not os.path.exists(WORKFLOW_SCRIPT_PATH):
    raise RuntimeError(f"O script do workflow não foi encontrado em: {WORKFLOW_SCRIPT_PATH}")
