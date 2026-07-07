import os

import pytest
from fastapi.testclient import TestClient
from geolibre_server.app.datasets import build_chart_sql
from geolibre_server.app.main import app

pytest.importorskip("duckdb")
client = TestClient(app)

PG = os.environ.get("GEOLIBRE_TEST_PG_URL")
pg_required = pytest.mark.skipif(
    not PG, reason="set GEOLIBRE_TEST_PG_URL to run Postgres integration tests"
)


def test_status_reports_available():
    res = client.get("/datasets/status")
    assert res.status_code == 200
    body = res.json()
    assert body["available"] is True
    assert "server_configured" in body


@pg_required
def test_tables_and_schema_roundtrip():
    tables = client.post("/datasets/tables", json={"connection": PG}).json()["tables"]
    assert isinstance(tables, list)
    if not tables:
        pytest.skip("no user tables in the test database")
    first = tables[0]
    schema = client.post(
        "/datasets/schema",
        json={"connection": PG, "schema": first["schema"], "table": first["table"]},
    ).json()
    assert schema["table"] == first["table"]
    assert isinstance(schema["columns"], list)
    assert "stats" in schema


def test_build_chart_sql_bar_sum():
    sql, params = build_chart_sql(
        schema="public",
        table="readings",
        dimension="region",
        measure="value",
        aggregation="sum",
        filters=[],
        order_by="dimension",
        limit=1000,
        valid_columns={"region", "value"},
    )
    assert 'FROM pg."public"."readings"' in sql
    assert 'SUM("value") AS measure' in sql
    assert 'GROUP BY "region"' in sql
    assert "ORDER BY dimension" in sql
    assert params == []


def test_build_chart_sql_rejects_unknown_column():
    with pytest.raises(ValueError):
        build_chart_sql(
            schema="public",
            table="readings",
            dimension="value; DROP TABLE x; --",
            measure=None,
            aggregation="count",
            filters=[],
            order_by=None,
            limit=10,
            valid_columns={"region", "value"},
        )


def test_build_chart_sql_filter_is_parameterized():
    sql, params = build_chart_sql(
        schema="public",
        table="readings",
        dimension="region",
        measure=None,
        aggregation="count",
        filters=[{"column": "region", "op": "=", "value": "north"}],
        order_by=None,
        limit=10,
        valid_columns={"region", "value"},
    )
    assert '"region" = ?' in sql
    assert params == ["north"]


@pg_required
def test_query_bar_sum_by_region_end_to_end():
    res = client.post(
        "/datasets/query",
        json={
            "connection": PG,
            "schema": "public",
            "table": "readings",
            "dimension": "region",
            "measure": "value",
            "aggregation": "sum",
            "order_by": "dimension",
        },
    )
    assert res.status_code == 200, res.text
    rows = {r["dimension"]: r["measure"] for r in res.json()["rows"]}
    assert rows == {"north": 18, "south": 27}
