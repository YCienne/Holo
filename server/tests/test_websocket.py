from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _create_room_code() -> str:
    response = client.post("/rooms")
    code: str = response.json()["code"]
    return code


def test_join_notifies_the_other_peer_already_in_the_room() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})

        with client.websocket_connect(f"/ws/{code}") as second:
            second.send_json({"type": "join"})

            assert first.receive_json() == {"type": "peer-joined"}


def test_a_third_person_is_refused_with_room_full() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})

        with client.websocket_connect(f"/ws/{code}") as second:
            second.send_json({"type": "join"})
            first.receive_json()  # peer-joined

            with client.websocket_connect(f"/ws/{code}") as third:
                third.send_json({"type": "join"})

                assert third.receive_json() == {"type": "room-full"}


def test_peer_left_is_sent_when_the_other_disconnects() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})

        with client.websocket_connect(f"/ws/{code}") as second:
            second.send_json({"type": "join"})
            first.receive_json()  # peer-joined

        assert first.receive_json() == {"type": "peer-left"}


def test_unknown_message_type_is_dropped_with_an_error() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})
        first.send_json({"type": "not-a-real-message-type"})

        response = first.receive_json()
        assert response["type"] == "error"
        assert response["code"] == "invalid-message"


def test_joining_an_unknown_room_code_gets_an_error() -> None:
    with client.websocket_connect("/ws/NOSUCH1") as websocket:
        response = websocket.receive_json()

        assert response["type"] == "error"
        assert response["code"] == "room-not-found"
