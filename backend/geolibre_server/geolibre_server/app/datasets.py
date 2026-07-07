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


class ConnectionRequest(BaseModel):
    connection: Optional[str] = None


class TableRequest(BaseModel):
    connection: Optional[str] = None
    schema: str
    table: str


def _is_numeric(pg_type: str) -> bool:
    return any(h in pg_type.lower() for h in _NUMERIC_HINTS)


def _list_tables(con) -> list[dict[str, str]]:
    rows = con.execute(
        "SELECT table_schema, table_name FROM pg.information_schema.tables "
        "WHERE table_schema NOT IN ('pg_catalog', 'information_schema') "
        "ORDER BY table_schema, table_name"
    ).fetchall()
    return [{"schema": r[0], "table": r[1]} for r in rows]


def _table_columns(con, schema: str, table: str) -> list[dict[str, str]]:
    rows = con.execute(
        "SELECT column_name, data_type FROM pg.information_schema.columns "
        "WHERE table_schema = ? AND table_name = ? ORDER BY ordinal_position",
        [schema, table],
    ).fetchall()
    return [{"name": r[0], "type": r[1]} for r in rows]


@router.post("/tables")
def list_tables(request: ConnectionRequest) -> dict[str, Any]:
    dsn = _resolve_dsn(request.connection)
    with _LOCK:
        con = _attach(dsn)
        tables = _list_tables(con)
    return {"tables": tables}


@router.post("/schema")
def table_schema(request: TableRequest) -> dict[str, Any]:
    _validate_ident(request.schema)
    _validate_ident(request.table)
    dsn = _resolve_dsn(request.connection)
    with _LOCK:
        con = _attach(dsn)
        columns = _table_columns(con, request.schema, request.table)
        if not columns:
            raise HTTPException(status_code=404, detail="Table not found or has no columns.")
        ref = f"pg.{_quote_ident(request.schema)}.{_quote_ident(request.table)}"
        stats: dict[str, Any] = {}
        for col in columns:
            qcol = _quote_ident(col["name"])
            if _is_numeric(col["type"]):
                lo, hi, avg = con.execute(
                    f"SELECT MIN({qcol}), MAX({qcol}), AVG({qcol}) FROM {ref}"
                ).fetchone()
                stats[col["name"]] = {"kind": "numeric", "min": lo, "max": hi, "avg": avg}
            else:
                distinct = con.execute(f"SELECT COUNT(DISTINCT {qcol}) FROM {ref}").fetchone()[0]
                values = None
                if distinct is not None and distinct <= 50:
                    # Cast to VARCHAR so exotic Postgres types (e.g. timestamptz, which
                    # needs pytz to materialize in Python) return JSON-safe strings.
                    values = [
                        r[0]
                        for r in con.execute(
                            f"SELECT DISTINCT CAST({qcol} AS VARCHAR) FROM {ref} LIMIT 50"
                        ).fetchall()
                    ]
                stats[col["name"]] = {
                    "kind": "categorical",
                    "distinct": distinct,
                    "values": values,
                }
    return {
        "schema": request.schema,
        "table": request.table,
        "columns": columns,
        "stats": stats,
    }


class ChartFilter(BaseModel):
    column: str
    op: str
    value: Any


class ChartQuery(BaseModel):
    connection: Optional[str] = None
    schema: str
    table: str
    dimension: Optional[str] = None
    measure: Optional[str] = None
    aggregation: str = "count"
    filters: list[ChartFilter] = []
    order_by: Optional[str] = None  # "dimension" | "measure"
    limit: int = 1000


def build_chart_sql(
    *,
    schema: str,
    table: str,
    dimension: Optional[str],
    measure: Optional[str],
    aggregation: str,
    filters: list[dict[str, Any]],
    order_by: Optional[str],
    limit: int,
    valid_columns: set[str],
) -> tuple[str, list[Any]]:
    agg = aggregation.lower()
    if agg not in _AGGREGATIONS:
        raise ValueError(f"Invalid aggregation: {aggregation!r}")
    ref = f"pg.{_quote_ident(schema)}.{_quote_ident(table)}"

    def col(name: str) -> str:
        if name not in valid_columns:
            raise ValueError(f"Unknown column: {name!r}")
        return _quote_ident(name)

    select_parts: list[str] = []
    group_parts: list[str] = []
    if dimension:
        dim = col(dimension)
        select_parts.append(f"{dim} AS dimension")
        group_parts.append(dim)
    if agg == "count":
        select_parts.append("COUNT(*) AS measure")
    else:
        if not measure:
            raise ValueError(f"{agg} requires a measure column")
        select_parts.append(f"{agg.upper()}({col(measure)}) AS measure")

    sql = f"SELECT {', '.join(select_parts)} FROM {ref}"
    params: list[Any] = []
    where_parts: list[str] = []
    for flt in filters:
        column = col(flt["column"])
        if flt["op"] not in _FILTER_OPS:
            raise ValueError(f"Invalid operator: {flt['op']!r}")
        where_parts.append(f"{column} {flt['op']} ?")
        params.append(flt["value"])
    if where_parts:
        sql += " WHERE " + " AND ".join(where_parts)
    if group_parts:
        sql += " GROUP BY " + ", ".join(group_parts)
    if order_by == "dimension" and dimension:
        sql += " ORDER BY dimension"
    elif order_by == "measure":
        sql += " ORDER BY measure DESC"
    sql += f" LIMIT {max(1, min(int(limit), _MAX_QUERY_ROWS))}"
    return sql, params


@router.post("/query")
def query_dataset(query: ChartQuery) -> dict[str, Any]:
    _validate_ident(query.schema)
    _validate_ident(query.table)
    dsn = _resolve_dsn(query.connection)
    with _LOCK:
        con = _attach(dsn)
        valid = {c["name"] for c in _table_columns(con, query.schema, query.table)}
        if not valid:
            raise HTTPException(status_code=404, detail="Table not found.")
        try:
            sql, params = build_chart_sql(
                schema=query.schema,
                table=query.table,
                dimension=query.dimension,
                measure=query.measure,
                aggregation=query.aggregation,
                filters=[f.model_dump() for f in query.filters],
                order_by=query.order_by,
                limit=query.limit,
                valid_columns=valid,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        cursor = con.execute(sql, params)
        columns = [desc[0] for desc in cursor.description]
        rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
    return {"columns": columns, "rows": rows}
