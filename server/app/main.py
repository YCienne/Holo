from fastapi import FastAPI, HTTPException

from app.rooms import RoomResponse, rooms

app = FastAPI(title="Holo signalling server")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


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
