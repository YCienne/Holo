import os

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Response, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.ice_config import IceConfigResponse, get_ice_config
from app.messages import (
    ErrorMessage,
    JoinMessage,
    PeerJoinedMessage,
    PeerLeftMessage,
    RoomFullMessage,
    parse_client_message,
)
from app.rooms import RoomResponse, rooms

load_dotenv()  # loads server/.env (gitignored) if present, before anything reads os.environ

# The web app calls /rooms and /ice-config as plain fetch()es from its own
# origin (the Vite dev server in development, its Render address in production), which
# the browser blocks without this: WebSocket upgrades aren't subject to the
# same-origin fetch() restriction, but these HTTP endpoints are.
DEFAULT_CORS_ORIGINS = "http://localhost:5173"

app = FastAPI(title="Holo signalling server")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.environ.get("CORS_ORIGINS", DEFAULT_CORS_ORIGINS).split(",")
        if origin.strip()
    ],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


async def _send_error(websocket: WebSocket, code: str, message: str) -> None:
    await websocket.send_json(ErrorMessage(code=code, message=message).model_dump())


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


# Unset fields are left out: a browser would read `"username": null` on a STUN
# server as the text "null".
@app.get("/ice-config", response_model_exclude_none=True)
async def ice_config(response: Response) -> IceConfigResponse:
    # The response can hold credentials that expire, so it must not be cached.
    response.headers["Cache-Control"] = "no-store"
    return await get_ice_config()


@app.post("/rooms", status_code=201)
async def create_room() -> RoomResponse:
    room = rooms.create()
    return RoomResponse(code=room.code)


@app.get("/rooms/{code}")
async def get_room(code: str) -> RoomResponse:
    room = rooms.get(code)
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found")
    return RoomResponse(code=room.code)


@app.websocket("/ws/{code}")
async def websocket_endpoint(websocket: WebSocket, code: str) -> None:
    room = rooms.get(code)
    if room is None:
        await websocket.accept()
        await _send_error(websocket, "room-not-found", f"No room with code {code}")
        await websocket.close()
        return

    await websocket.accept()

    try:
        raw = await websocket.receive_text()
    except WebSocketDisconnect:
        return

    join_message = parse_client_message(raw)
    if not isinstance(join_message, JoinMessage):
        await _send_error(websocket, "invalid-message", "Expected a join message")
        await websocket.close()
        return

    if room.is_full:
        await websocket.send_json(RoomFullMessage().model_dump())
        await websocket.close()
        return

    room.add(websocket)
    await room.broadcast_except(websocket, PeerJoinedMessage().model_dump())

    try:
        while True:
            raw = await websocket.receive_text()
            message = parse_client_message(raw)
            if message is None:
                await _send_error(websocket, "invalid-message", "Unknown or malformed message")
                continue
            if isinstance(message, JoinMessage):
                continue  # already joined; nothing to do
            # offer, answer and ice-candidate are passed through unchanged.
            await room.broadcast_except(websocket, message.model_dump())
    except WebSocketDisconnect:
        pass
    finally:
        room.remove(websocket)
        await room.broadcast_except(websocket, PeerLeftMessage().model_dump())
