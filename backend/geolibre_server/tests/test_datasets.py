import pytest
from fastapi.testclient import TestClient
from geolibre_server.app.main import app

pytest.importorskip("duckdb")
client = TestClient(app)


def test_status_reports_available():
    res = client.get("/datasets/status")
    assert res.status_code == 200
    body = res.json()
    assert body["available"] is True
    assert "server_configured" in body
