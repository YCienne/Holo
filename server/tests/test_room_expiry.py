import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.rooms import EMPTY_ROOM_LIFETIME_SECONDS, rooms
from tests.joining import join_first

client = TestClient(app)


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock(monkeypatch: pytest.MonkeyPatch) -> Clock:
    clock = Clock()
    monkeypatch.setattr("app.rooms.monotonic", clock)
    return clock


def _create_room_code() -> str:
    code: str = client.post("/rooms").json()["code"]
    return code


def test_a_room_nobody_joins_expires(clock: Clock) -> None:
    code = _create_room_code()

    clock.now += EMPTY_ROOM_LIFETIME_SECONDS - 1
    assert client.get(f"/rooms/{code}").status_code == 200

    clock.now += 1
    assert client.get(f"/rooms/{code}").status_code == 404
    with client.websocket_connect(f"/ws/{code}") as websocket:
        assert websocket.receive_json()["code"] == "room-not-found"


def test_a_room_with_someone_waiting_never_expires(clock: Clock) -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as websocket:
        join_first(websocket, code)
        clock.now += 10 * EMPTY_ROOM_LIFETIME_SECONDS
        _create_room_code()  # clears out expired rooms

        assert client.get(f"/rooms/{code}").status_code == 200


def test_the_time_starts_again_when_the_last_person_leaves(clock: Clock) -> None:
    code = _create_room_code()
    with client.websocket_connect(f"/ws/{code}") as websocket:
        join_first(websocket, code)
        clock.now += 10 * EMPTY_ROOM_LIFETIME_SECONDS

    # Both people can still come back after losing the same network.
    clock.now += EMPTY_ROOM_LIFETIME_SECONDS - 1
    assert client.get(f"/rooms/{code}").status_code == 200

    clock.now += 1
    assert client.get(f"/rooms/{code}").status_code == 404


def test_creating_a_room_removes_expired_ones_from_memory(clock: Clock) -> None:
    _create_room_code()
    clock.now += 1
    still_valid = _create_room_code()
    clock.now += EMPTY_ROOM_LIFETIME_SECONDS - 1

    new = _create_room_code()

    assert list(rooms._rooms) == [still_valid, new]


def test_a_room_that_expires_before_the_join_arrives_is_refused(clock: Clock) -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as websocket:
        clock.now += EMPTY_ROOM_LIFETIME_SECONDS
        websocket.send_json({"type": "join"})

        assert websocket.receive_json()["code"] == "room-not-found"
