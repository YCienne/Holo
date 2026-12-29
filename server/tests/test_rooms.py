import re

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

CODE_PATTERN = re.compile(r"^[A-HJ-NP-Z2-9]{6}$")


def test_create_room_returns_a_code() -> None:
    response = client.post("/rooms")

    assert response.status_code == 201
    code = response.json()["code"]
    assert CODE_PATTERN.match(code)


def test_create_room_returns_unique_codes() -> None:
    codes = {client.post("/rooms").json()["code"] for _ in range(20)}

    assert len(codes) == 20


def test_get_room_finds_a_room_that_was_created() -> None:
    code = client.post("/rooms").json()["code"]

    response = client.get(f"/rooms/{code}")

    assert response.status_code == 200
    assert response.json() == {"code": code}


def test_get_room_returns_404_for_an_unknown_code() -> None:
    response = client.get("/rooms/NOSUCH")

    assert response.status_code == 404
