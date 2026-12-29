from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_rooms_allows_the_configured_frontend_origin() -> None:
    response = client.post("/rooms", headers={"Origin": "http://localhost:5173"})

    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_rooms_does_not_allow_an_unknown_origin() -> None:
    response = client.post("/rooms", headers={"Origin": "http://evil.example"})

    assert "access-control-allow-origin" not in response.headers
