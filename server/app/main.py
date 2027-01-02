import asyncio
import os

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Response, WebSocket, WebSocketDisconnect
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
from app.rate_limit import create_room_limit, find_room_limit, ice_config_limit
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


# asyncio only keeps weak references to tasks, so without this one could be
# garbage-collected before it finishes.
_closing_tasks: set[asyncio.Task[None]] = set()


async def _close_quietly(websocket: WebSocket) -> None:
    try:
        await websocket.close()
    except (RuntimeError, WebSocketDisconnect):
        pass  # already closed


def _close_in_background(websocket: WebSocket) -> None:
    # Closing waits for the other end to answer, and a phone that lost its
    # network never will. The person rejoining shouldn't have to wait for that.
    task = asyncio.create_task(_close_quietly(websocket))
    _closing_tasks.add(task)
    task.add_done_callback(_closing_tasks.discard)


async def _send_error(websocket: WebSocket, code: str, message: str) -> None:
    await websocket.send_json(ErrorMessage(code=code, message=message).model_dump())


async def _refuse_unknown_room(websocket: WebSocket, code: str) -> None:
    await _send_error(websocket, "room-not-found", f"No room with code {code}")
    await websocket.close()


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


# Unset fields are left out: a browser would read `"username": null` on a STUN
# server as the text "null".
@app.get("/ice-config", response_model_exclude_none=True, dependencies=[Depends(ice_config_limit)])
async def ice_config(response: Response) -> IceConfigResponse:
    # The response can hold credentials, so it must not be cached.
    response.headers["Cache-Control"] = "no-store"
    return get_ice_config()


@app.post("/rooms", status_code=201, dependencies=[Depends(create_room_limit)])
async def create_room() -> RoomResponse:
    room = rooms.create()
    return RoomResponse(code=room.code)


@app.get("/rooms/{code}", dependencies=[Depends(find_room_limit)])
async def get_room(code: str) -> RoomResponse:
    room = rooms.get(code)
    if room is None:
        raise HTTPException(status_code=404, detail="Room not found")
    return RoomResponse(code=room.code)


@app.websocket("/ws/{code}")
async def websocket_endpoint(websocket: WebSocket, code: str) -> None:
    room_exists = rooms.get(code) is not None
    await websocket.accept()
    if not room_exists:
        await _refuse_unknown_room(websocket, code)
        return

    try:
        raw = await websocket.receive_text()
    except WebSocketDisconnect:
        return

    join_message = parse_client_message(raw)
    if not isinstance(join_message, JoinMessage):
        await _send_error(websocket, "invalid-message", "Expected a join message")
        await websocket.close()
        return

    # Looked up again because an empty room can expire while waiting for the join.
    room = rooms.get(code)
    if room is None:
        await _refuse_unknown_room(websocket, code)
        return

    # Someone rejoining after losing their network: the server can take a while
    # to notice the old connection is dead, and until then it would fill the
    # room and lock them out of their own call.
    replaced = room.remove_by_client_id(join_message.client_id)
    if replaced is not None:
        _close_in_background(replaced)

    if room.is_full:
        await websocket.send_json(RoomFullMessage().model_dump())
        await websocket.close()
        return

    room.add(websocket, join_message.client_id)
    await room.broadcast_except(websocket, PeerJoinedMessage().model_dump())

    try:
        # A newer connection from the same client can replace this one during any
        # await below, so check before waiting for a message and again after.
        while websocket in room.connections:
            raw = await websocket.receive_text()
            if websocket not in room.connections:
                break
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
        # A replaced connection has already been removed, and its owner is still
        # in the room, so there is nobody to announce as gone.
        if room.remove(websocket):
            await room.broadcast_except(websocket, PeerLeftMessage().model_dump())
