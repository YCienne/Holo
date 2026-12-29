import asyncio

import pytest
from fastapi import WebSocketDisconnect
from fastapi.testclient import TestClient

from app.main import app
from app.rooms import Room

client = TestClient(app)

FIRST = {"type": "join", "clientId": "first-client-id-0001"}
SECOND = {"type": "join", "clientId": "second-client-id-0002"}
THIRD = {"type": "join", "clientId": "third-client-id-0003"}


def _create_room_code() -> str:
    code: str = client.post("/rooms").json()["code"]
    return code


def test_rejoining_replaces_the_old_connection_in_a_full_room() -> None:
    code = _create_room_code()

    with (
        client.websocket_connect(f"/ws/{code}") as first,
        client.websocket_connect(f"/ws/{code}") as old_second,
        client.websocket_connect(f"/ws/{code}") as new_second,
    ):
        first.send_json(FIRST)
        old_second.send_json(SECOND)
        assert first.receive_json() == {"type": "peer-joined"}

        new_second.send_json(SECOND)

        # Announced as joining again, and never as leaving.
        assert first.receive_json() == {"type": "peer-joined"}
        with pytest.raises(WebSocketDisconnect):
            old_second.receive_json()

        offer = {"type": "offer", "sdp": "v=0"}
        first.send_json(offer)
        assert new_second.receive_json() == offer
        answer = {"type": "answer", "sdp": "v=0"}
        new_second.send_json(answer)
        assert first.receive_json() == answer


def test_a_third_person_is_still_refused() -> None:
    code = _create_room_code()

    with (
        client.websocket_connect(f"/ws/{code}") as first,
        client.websocket_connect(f"/ws/{code}") as second,
        client.websocket_connect(f"/ws/{code}") as third,
    ):
        first.send_json(FIRST)
        second.send_json(SECOND)
        assert first.receive_json() == {"type": "peer-joined"}

        third.send_json(THIRD)

        assert third.receive_json() == {"type": "room-full"}


def test_people_without_a_client_id_never_replace_each_other() -> None:
    code = _create_room_code()

    with (
        client.websocket_connect(f"/ws/{code}") as first,
        client.websocket_connect(f"/ws/{code}") as second,
        client.websocket_connect(f"/ws/{code}") as third,
    ):
        first.send_json({"type": "join"})
        second.send_json({"type": "join"})
        assert first.receive_json() == {"type": "peer-joined"}

        third.send_json({"type": "join"})

        assert third.receive_json() == {"type": "room-full"}


@pytest.mark.parametrize("client_id", ["", "too-short", "x" * 65, 42])
def test_an_invalid_client_id_is_refused(client_id: object) -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as websocket:
        websocket.send_json({"type": "join", "clientId": client_id})

        assert websocket.receive_json()["code"] == "invalid-message"


def test_a_closed_connection_does_not_break_sending_to_the_room() -> None:
    class ClosedWebSocket:
        async def send_json(self, _message: object) -> None:
            raise RuntimeError('Cannot call "send" once a close message has been sent.')

    room = Room(code="ABC234")
    room.add(ClosedWebSocket())  # type: ignore[arg-type]

    asyncio.run(room.broadcast_except(object(), {"type": "peer-joined"}))  # type: ignore[arg-type]
