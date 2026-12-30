import time

from starlette.testclient import WebSocketTestSession

from app.rooms import rooms


def join_first(websocket: WebSocketTestSession, code: str, client_id: str | None = None) -> None:
    """Joins an empty room, and waits until the server has let them in.

    Each test connection runs in its own thread, so without the wait the
    server may handle the second person's join before this one. They would
    then get the "peer-joined" that the test expects here, and it would wait
    for ever.
    """
    room = rooms.get(code)
    assert room is not None
    message = {"type": "join"} if client_id is None else {"type": "join", "clientId": client_id}
    websocket.send_json(message)

    deadline = time.monotonic() + 5
    while not room.connections:
        assert time.monotonic() < deadline, "the server never let the first person in"
        time.sleep(0.001)
