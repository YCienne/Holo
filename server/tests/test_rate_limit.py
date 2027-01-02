import logging

import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request

from app.main import app
from app.rate_limit import (
    WINDOW_SECONDS,
    RateLimit,
    client_address,
    create_room_limit,
    find_room_limit,
    ice_config_limit,
)

client = TestClient(app)


def request_from(host: str, **headers: str) -> Request:
    raw = [(name.replace("_", "-").encode(), value.encode()) for name, value in headers.items()]
    return Request({"type": "http", "client": (host, 1234), "headers": raw})


@pytest.mark.parametrize(
    ("method", "path", "limit", "usual_status"),
    [
        ("POST", "/rooms", create_room_limit, 201),
        ("GET", "/rooms/ABC234", find_room_limit, 404),
        ("GET", "/ice-config", ice_config_limit, 200),
    ],
)
def test_each_endpoint_refuses_requests_over_its_limit(
    method: str, path: str, limit: RateLimit, usual_status: int
) -> None:
    for _ in range(limit.limit):
        assert client.request(method, path).status_code == usual_status

    refused = client.request(method, path, headers={"Origin": "http://localhost:5173"})

    assert refused.status_code == 429
    assert 0 < int(refused.headers["retry-after"]) <= WINDOW_SECONDS
    # Without this the browser hides the answer, and the web app can't explain it.
    assert refused.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_the_health_check_is_never_refused() -> None:
    for _ in range(200):
        assert client.get("/health").status_code == 200


def test_requests_are_allowed_again_in_the_next_minute(monkeypatch: pytest.MonkeyPatch) -> None:
    now = 1000.0
    monkeypatch.setattr("app.rate_limit.monotonic", lambda: now)
    create_room_limit.clear()
    for _ in range(create_room_limit.limit):
        client.post("/rooms")
    now += 45
    refused = client.post("/rooms")
    assert refused.status_code == 429
    assert refused.headers["retry-after"] == "15"

    now += 15

    assert client.post("/rooms").status_code == 201


def test_one_address_does_not_use_up_anothers_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RENDER", "true")
    first, second = {"CF-Connecting-IP": "203.0.113.1"}, {"CF-Connecting-IP": "203.0.113.2"}
    for _ in range(create_room_limit.limit + 1):
        refused = client.post("/rooms", headers=first)
    assert refused.status_code == 429

    assert client.post("/rooms", headers=second).status_code == 201


def test_reaching_a_limit_is_logged_once_without_the_address(
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.WARNING, logger="app.rate_limit"):
        for _ in range(create_room_limit.limit + 5):
            client.post("/rooms")

    assert [record.getMessage() for record in caplog.records] == ["Rate limit reached for /rooms"]


def test_the_cloudflare_address_is_only_trusted_on_render(monkeypatch: pytest.MonkeyPatch) -> None:
    request = request_from("10.0.0.1", cf_connecting_ip="203.0.113.1", x_forwarded_for="1.2.3.4")

    monkeypatch.delenv("RENDER", raising=False)
    assert client_address(request) == "10.0.0.1"

    monkeypatch.setenv("RENDER", "true")
    assert client_address(request) == "203.0.113.1"


def test_one_ipv6_connection_counts_as_one_address() -> None:
    same = {client_address(request_from(f"2001:db8:1:2::{last}")) for last in ("1", "ffff")}
    other = client_address(request_from("2001:db8:1:3::1"))

    assert same == {"2001:db8:1:2::/64"}
    assert other not in same
