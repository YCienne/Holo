from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _create_room_code() -> str:
    response = client.post("/rooms")
    code: str = response.json()["code"]
    return code


def test_offer_is_forwarded_to_the_other_peer_unchanged() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})

        with client.websocket_connect(f"/ws/{code}") as second:
            second.send_json({"type": "join"})
            first.receive_json()  # peer-joined

            offer = {"type": "offer", "sdp": "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n..."}
            first.send_json(offer)

            assert second.receive_json() == offer


def test_answer_is_forwarded_to_the_other_peer_unchanged() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})

        with client.websocket_connect(f"/ws/{code}") as second:
            second.send_json({"type": "join"})
            first.receive_json()  # peer-joined

            answer = {"type": "answer", "sdp": "v=0\r\no=- 456 2 IN IP4 127.0.0.1\r\n..."}
            second.send_json(answer)

            assert first.receive_json() == answer


def test_ice_candidate_is_forwarded_to_the_other_peer_unchanged() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})

        with client.websocket_connect(f"/ws/{code}") as second:
            second.send_json({"type": "join"})
            first.receive_json()  # peer-joined

            ice_candidate = {
                "type": "ice-candidate",
                "candidate": {
                    "candidate": "candidate:842163049 1 udp 1677729535 203.0.113.7 46154 typ srflx",
                    "sdpMid": "0",
                    "sdpMLineIndex": 0,
                    "usernameFragment": "EsAw",
                },
            }
            first.send_json(ice_candidate)

            assert second.receive_json() == ice_candidate


def test_malformed_offer_is_dropped_with_an_error() -> None:
    code = _create_room_code()

    with client.websocket_connect(f"/ws/{code}") as first:
        first.send_json({"type": "join"})
        first.send_json({"type": "offer"})  # missing required "sdp"

        response = first.receive_json()
        assert response["type"] == "error"
        assert response["code"] == "invalid-message"
