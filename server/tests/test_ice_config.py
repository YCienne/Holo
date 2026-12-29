import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_ice_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("STUN_URLS", "TURN_URLS", "TURN_USERNAME", "TURN_CREDENTIAL", "TURN_SECRET"):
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


STUN_SERVER = {"urls": ["stun:stun.l.google.com:19302"]}
TURN_URLS = ["turn:turn.example.com:3478?transport=udp", "turns:turn.example.com:443"]


def set_env(monkeypatch: pytest.MonkeyPatch, **values: str) -> None:
    for name, value in values.items():
        monkeypatch.setenv(name, value)


def test_ice_config_adds_a_turn_relay_with_a_fixed_login(monkeypatch: pytest.MonkeyPatch) -> None:
    set_env(
        monkeypatch,
        TURN_URLS=", ".join(TURN_URLS),
        TURN_USERNAME="test-user",
        TURN_CREDENTIAL="test-credential",
    )

    response = client.get("/ice-config")

    assert response.json() == {
        "iceServers": [
            STUN_SERVER,
            {"urls": TURN_URLS, "username": "test-user", "credential": "test-credential"},
        ]
    }
    assert response.headers["Cache-Control"] == "no-store"


def test_ice_config_creates_temporary_credentials_from_a_shared_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    set_env(
        monkeypatch,
        TURN_URLS=",".join(TURN_URLS),
        TURN_SECRET="test-secret",
        TURN_USERNAME="unused",
        TURN_CREDENTIAL="unused",
    )
    monkeypatch.setattr("app.ice_config.time.time", lambda: 1_700_000_000.9)

    response = client.get("/ice-config")

    # The credential was worked out separately with OpenSSL's HMAC-SHA1.
    assert response.json()["iceServers"][1] == {
        "urls": TURN_URLS,
        "username": "1700014400:holo",
        "credential": "FvNSpfDIOIt+8HeR40Ag18ZOxOI=",
    }
    assert "test-secret" not in response.text


@pytest.mark.parametrize(
    "settings",
    [
        {"TURN_USERNAME": "test-user", "TURN_CREDENTIAL": "test-credential"},
        {"TURN_URLS": TURN_URLS[0]},
        {"TURN_URLS": TURN_URLS[0], "TURN_USERNAME": "test-user"},
        {"TURN_URLS": "turn.example.com:3478", "TURN_SECRET": "test-secret"},
        {"TURN_URLS": "turn://turn.example.com:3478", "TURN_SECRET": "test-secret"},
        {"TURN_URLS": "turn:turn.example.com:70000", "TURN_SECRET": "test-secret"},
    ],
    ids=["no-urls", "no-login", "no-password", "no-turn-prefix", "slashes", "bad-port"],
)
def test_ice_config_uses_stun_only_when_turn_settings_are_unusable(
    monkeypatch: pytest.MonkeyPatch, settings: dict[str, str]
) -> None:
    set_env(monkeypatch, **settings)

    response = client.get("/ice-config")

    assert response.status_code == 200
    assert response.json() == {"iceServers": [STUN_SERVER]}


def test_ice_config_keeps_the_valid_turn_urls(monkeypatch: pytest.MonkeyPatch) -> None:
    set_env(
        monkeypatch,
        TURN_URLS=f"turn.example.com:3478,{TURN_URLS[0]}",
        TURN_USERNAME="test-user",
        TURN_CREDENTIAL="test-credential",
    )

    assert client.get("/ice-config").json()["iceServers"][1]["urls"] == [TURN_URLS[0]]
