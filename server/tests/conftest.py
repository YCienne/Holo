import pytest

from app.rooms import rooms


@pytest.fixture(autouse=True)
def reset_rooms():
    rooms.clear()
    yield
    rooms.clear()
