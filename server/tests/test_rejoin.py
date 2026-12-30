import asyncio

import pytest
from fastapi import WebSocket, WebSocketDisconnect
from fastapi.testclient import TestClient

from app.main import app
from app.rooms import Room, rooms
from tests.joining import join_first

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
        client.websocket_connect(f"/ws/{code}") as new_second,
    ):
        with client.websocket_connect(f"/ws/{code}") as old_second:
            join_first(first, code, FIRST["clientId"])
            old_second.send_json(SECOND)
            assert first.receive_json() == {"type": "peer-joined"}

            new_second.send_json(SECOND)

            assert first.receive_json() == {"type": "peer-joined"}
            with pytest.raises(WebSocketDisconnect):
                old_second.receive_json()

        # Leaving the block above waits for the old connection's handler to
        # finish, so a false "peer-left" would arrive before this answer.
        answer = {"type": "answer", "sdp": "v=0"}
        new_second.send_json(answer)
        assert first.receive_json() == answer
        offer = {"type": "offer", "sdp": "v=0"}
        first.send_json(offer)
        assert new_second.receive_json() == offer


def test_a_connection_replaced_while_it_is_sending_ends_quietly() -> None:
    code = _create_room_code()
    room = rooms.get(code)
    assert room is not None
    deliver = room.broadcast_except

    async def replaced_while_sending(sender: WebSocket, message: dict[str, object]) -> None:
        await deliver(sender, message)
        if message["type"] == "offer":
            room.remove(sender)
            await sender.close()

    room.broadcast_except = replaced_while_sending  # type: ignore[method-assign]

    # An error in the handler would be raised here, on leaving the block.
    with client.websocket_connect(f"/ws/{code}") as websocket:
        websocket.send_json(FIRST)
        websocket.send_json({"type": "offer", "sdp": "v=0"})
        with pytest.raises(WebSocketDisconnect):
            websocket.receive_json()


def test_a_third_person_is_still_refused() -> None:
    code = _create_room_code()

    with (
        client.websocket_connect(f"/ws/{code}") as first,
        client.websocket_connect(f"/ws/{code}") as second,
        client.websocket_connect(f"/ws/{code}") as third,
    ):
        join_first(first, code, FIRST["clientId"])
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
        join_first(first, code)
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
