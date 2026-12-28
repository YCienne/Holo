import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import ice_config
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_ice_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("STUN_URLS", "TURN_KEY_ID", "TURN_KEY_API_TOKEN"):
        monkeypatch.delenv(name, raising=False)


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


STUN_ONLY = {"iceServers": [{"urls": ["stun:stun.l.google.com:19302"]}]}
TURN_SERVER = {
    "urls": ["turn:turn.example.com:3478?transport=udp"],
    "username": "test-user",
    "credential": "test-credential",
}


def stub_turn_provider(
    monkeypatch: pytest.MonkeyPatch, result: httpx.Response | Exception
) -> list[httpx.Request]:
    """Sets a test TURN key and answers the provider request without a network."""
    requests: list[httpx.Request] = []

    async def handle(_: httpx.AsyncHTTPTransport, request: httpx.Request) -> httpx.Response:
        requests.append(request)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setenv("TURN_KEY_ID", "test-key-id")
    monkeypatch.setenv("TURN_KEY_API_TOKEN", "test-token")
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", handle)
    return requests


def test_ice_config_adds_turn_servers_with_short_lived_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider_stun = {"urls": ["stun:turn.example.com:3478"]}
    requests = stub_turn_provider(
        monkeypatch, httpx.Response(201, json={"iceServers": [provider_stun, TURN_SERVER]})
    )

    response = client.get("/ice-config")

    assert response.json() == {"iceServers": [*STUN_ONLY["iceServers"], TURN_SERVER]}
    assert response.headers["Cache-Control"] == "no-store"
    assert "test-token" not in response.text
    assert len(requests) == 1
    assert str(requests[0].url) == (
        "https://rtc.live.cloudflare.com/v1/turn/keys/test-key-id/credentials/generate-ice-servers"
    )
    assert requests[0].headers["Authorization"] == "Bearer test-token"
    assert json.loads(requests[0].content) == {"ttl": 4 * 60 * 60}


@pytest.mark.parametrize(
    "result",
    [
        httpx.Response(401, json={"error": "unauthorised"}),
        httpx.Response(201, text="not json"),
        httpx.Response(201, json={"unexpected": True}),
        httpx.ConnectTimeout("too slow"),
    ],
    ids=["refused", "not-json", "wrong-shape", "timeout"],
)
def test_ice_config_falls_back_to_stun_when_turn_fails(
    monkeypatch: pytest.MonkeyPatch, result: httpx.Response | Exception
) -> None:
    requests = stub_turn_provider(monkeypatch, result)

    response = client.get("/ice-config")

    assert len(requests) == 1
    assert response.status_code == 200
    assert response.json() == STUN_ONLY


def test_ice_config_skips_turn_when_the_key_is_incomplete(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    requests = stub_turn_provider(monkeypatch, httpx.Response(201, json={"iceServers": []}))
    monkeypatch.delenv("TURN_KEY_API_TOKEN")

    assert client.get("/ice-config").json() == STUN_ONLY
    assert requests == []


def test_ice_config_stops_waiting_for_a_slow_turn_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    stub_turn_provider(monkeypatch, httpx.Response(201, json={"iceServers": [TURN_SERVER]}))

    async def never_answer(_: httpx.AsyncHTTPTransport, __: httpx.Request) -> httpx.Response:
        await asyncio.sleep(60)
        raise AssertionError("the request should have been cancelled")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", never_answer)
    monkeypatch.setattr(ice_config, "TURN_REQUEST_TIMEOUT_SECONDS", 0.05)

    assert client.get("/ice-config").json() == STUN_ONLY
