import logging
import secrets
from dataclasses import dataclass, field
from time import monotonic

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import BaseModel

logger = logging.getLogger(__name__)

# Characters that are easy to read aloud and type: no 0/O, 1/I/L, so a
# shared room code is never ambiguous.
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 6

# A room holds exactly two people (CLAUDE.md: "A room holds two people").
MAX_CONNECTIONS = 2

# How long a room is kept with nobody in it. Not deleted as soon as both people
# leave: they may have lost the same network, and will look for it again.
EMPTY_ROOM_LIFETIME_SECONDS = 30 * 60


@dataclass
class Room:
    code: str
    connections: list[WebSocket] = field(default_factory=list)
    _client_ids: dict[WebSocket, str] = field(default_factory=dict)
    # Only counts while the room is empty. The lambda looks the clock up each
    # time, so tests can replace it.
    _empty_since: float = field(default_factory=lambda: monotonic())

    @property
    def is_full(self) -> bool:
        return len(self.connections) >= MAX_CONNECTIONS

    @property
    def is_expired(self) -> bool:
        return not self.connections and (
            monotonic() - self._empty_since >= EMPTY_ROOM_LIFETIME_SECONDS
        )

    def add(self, websocket: WebSocket, client_id: str | None = None) -> None:
        self.connections.append(websocket)
        if client_id is not None:
            self._client_ids[websocket] = client_id

    def remove(self, websocket: WebSocket) -> bool:
        """Returns whether the connection was still in the room."""
        self._client_ids.pop(websocket, None)
        if websocket not in self.connections:
            return False
        self.connections.remove(websocket)
        self._empty_since = monotonic()
        return True

    def remove_by_client_id(self, client_id: str | None) -> WebSocket | None:
        """Frees the place held by this client's earlier connection, if any."""
        for websocket, known_id in self._client_ids.items():
            if known_id == client_id:
                self.remove(websocket)
                return websocket
        return None

    def others(self, websocket: WebSocket) -> list[WebSocket]:
        return [connection for connection in self.connections if connection is not websocket]

    async def broadcast_except(self, sender: WebSocket, message: dict[str, object]) -> None:
        for connection in self.others(sender):
            try:
                await connection.send_json(message)
            except (RuntimeError, WebSocketDisconnect):
                # The other person dropped a moment ago and their own handler
                # hasn't noticed yet. That must not end the sender's connection.
                logger.info("Could not deliver a %s message: connection closed", message["type"])


class RoomStore:
    """In-memory room registry. No persistence: rooms vanish on restart,
    which is fine since no call data is ever stored (CLAUDE.md rule)."""

    def __init__(self) -> None:
        self._rooms: dict[str, Room] = {}

    def create(self) -> Room:
        # Clearing out here needs no timer, and memory only grows when a room
        # is created.
        self._rooms = {code: room for code, room in self._rooms.items() if not room.is_expired}
        code = self._generate_unique_code()
        room = Room(code=code)
        self._rooms[code] = room
        return room

    def get(self, code: str) -> Room | None:
        room = self._rooms.get(code)
        return None if room is None or room.is_expired else room

    def clear(self) -> None:
        self._rooms.clear()

    def _generate_unique_code(self) -> str:
        while True:
            code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LENGTH))
            if code not in self._rooms:
                return code


rooms = RoomStore()


class RoomResponse(BaseModel):
    code: str
