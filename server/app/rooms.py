import secrets
from dataclasses import dataclass, field

from fastapi import WebSocket
from pydantic import BaseModel

# Characters that are easy to read aloud and type: no 0/O, 1/I/L, so a
# shared room code is never ambiguous.
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 6

# A room holds exactly two people (CLAUDE.md: "A room holds two people").
MAX_CONNECTIONS = 2


@dataclass
class Room:
    code: str
    connections: list[WebSocket] = field(default_factory=list)

    @property
    def is_full(self) -> bool:
        return len(self.connections) >= MAX_CONNECTIONS

    def add(self, websocket: WebSocket) -> None:
        self.connections.append(websocket)

    def remove(self, websocket: WebSocket) -> None:
        if websocket in self.connections:
            self.connections.remove(websocket)

    def others(self, websocket: WebSocket) -> list[WebSocket]:
        return [connection for connection in self.connections if connection is not websocket]

    async def broadcast_except(self, sender: WebSocket, message: dict[str, object]) -> None:
        for connection in self.others(sender):
            await connection.send_json(message)


class RoomStore:
    """In-memory room registry. No persistence: rooms vanish on restart,
    which is fine since no call data is ever stored (CLAUDE.md rule)."""

    def __init__(self) -> None:
        self._rooms: dict[str, Room] = {}

    def create(self) -> Room:
        code = self._generate_unique_code()
        room = Room(code=code)
        self._rooms[code] = room
        return room

    def get(self, code: str) -> Room | None:
        return self._rooms.get(code)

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
