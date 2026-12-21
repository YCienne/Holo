import secrets
from dataclasses import dataclass

from pydantic import BaseModel

# Characters that are easy to read aloud and type: no 0/O, 1/I/L, so a
# shared room code is never ambiguous.
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 6


@dataclass
class Room:
    code: str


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
