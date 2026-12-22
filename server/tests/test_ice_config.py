import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_stun_urls_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("STUN_URLS", raising=False)


def test_ice_config_defaults_to_a_public_stun_server() -> None:
    response = client.get("/ice-config")

    assert response.status_code == 200
    assert response.json() == {"iceServers": [{"urls": ["stun:stun.l.google.com:19302"]}]}


def test_ice_config_reads_stun_urls_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUN_URLS", "stun:a.example.com:3478, stun:b.example.com:3478")

    response = client.get("/ice-config")

    assert response.json() == {
        "iceServers": [{"urls": ["stun:a.example.com:3478", "stun:b.example.com:3478"]}]
    }
