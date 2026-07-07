"""DuckDB-as-query-engine over an external PostgreSQL store, for the Data Dashboard.

Upstream, Node-RED cleans IoT/tabular data and writes it into PostgreSQL. This
router uses a single in-memory DuckDB connection with the ``postgres`` extension
to ATTACH that database read-only and answer structured chart queries (a
server-built, schema-validated GROUP BY pushed down to Postgres). Only small
aggregated results cross the wire. DuckDB is optional (``datasets`` extra); when
absent ``/datasets/status`` reports ``available: false``.

Credential tiering: if ``GEOLIBRE_DATASETS_PG_URL`` is set (web/server mode) it
wins and any client-supplied connection is ignored. Otherwise (desktop) the
request's ``connection`` is used.
"""
from __future__ import annotations

import logging
import os
import re
import threading
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/datasets", tags=["datasets"])
logger = logging.getLogger(__name__)

_IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_LOCK = threading.Lock()
_DUCK: Any = None
_ATTACHED_DSN: Optional[str] = None
_AGGREGATIONS = {"count", "sum", "avg", "min", "max"}
_FILTER_OPS = {"=", "!=", "<", "<=", ">", ">="}
_MAX_QUERY_ROWS = 5000
_NUMERIC_HINTS = ("int", "decimal", "double", "float", "real", "numeric", "serial")


def _import_duckdb():
    try:
        import duckdb  # noqa: PLC0415

        return duckdb
    except ImportError:
        return None


def _server_configured() -> bool:
    return bool(os.environ.get("GEOLIBRE_DATASETS_PG_URL"))


def _resolve_dsn(request_connection: Optional[str]) -> str:
    env_dsn = os.environ.get("GEOLIBRE_DATASETS_PG_URL")
    if env_dsn:
        return env_dsn  # server-configured: client cannot override
    if request_connection:
        return request_connection
    raise HTTPException(status_code=400, detail="No PostgreSQL connection configured.")


def _duck():
    global _DUCK
    duckdb = _import_duckdb()
    if duckdb is None:
        raise HTTPException(status_code=503, detail="DuckDB is not installed in the sidecar.")
    if _DUCK is None:
        con = duckdb.connect()
        con.execute("INSTALL postgres")
        con.execute("LOAD postgres")
        _DUCK = con
    return _DUCK


def _attach(dsn: str):
    global _ATTACHED_DSN
    con = _duck()
    if _ATTACHED_DSN != dsn:
        if _ATTACHED_DSN is not None:
            con.execute("DETACH pg")
        escaped = dsn.replace("'", "''")  # DSN is user-owned; escape to keep the ATTACH literal safe
        con.execute(f"ATTACH '{escaped}' AS pg (TYPE postgres, READ_ONLY)")
        _ATTACHED_DSN = dsn
    return con


def _validate_ident(name: str) -> str:
    if not _IDENT_RE.match(name or ""):
        raise HTTPException(status_code=400, detail=f"Invalid identifier: {name!r}")
    return name


def _quote_ident(name: str) -> str:
    if not _IDENT_RE.match(name or ""):
        raise ValueError(f"Invalid identifier: {name!r}")
    return f'"{name}"'


@router.get("/status")
def datasets_status() -> dict[str, Any]:
    duckdb = _import_duckdb()
    if duckdb is None:
        return {"available": False, "message": "DuckDB is not installed in the sidecar."}
    return {
        "available": True,
        "message": "Dataset query engine (DuckDB → PostgreSQL) is available.",
        "duckdb_version": duckdb.__version__,
        "server_configured": _server_configured(),
    }
