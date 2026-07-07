import os

import pytest
from fastapi.testclient import TestClient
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
