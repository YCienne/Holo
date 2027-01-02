import pytest

from app.rate_limit import create_room_limit, find_room_limit, ice_config_limit
from app.rooms import rooms


@pytest.fixture(autouse=True)
def reset_rooms():
    rooms.clear()
    yield
    rooms.clear()


@pytest.fixture(autouse=True)
def reset_rate_limits() -> None:
    for limit in (create_room_limit, find_room_limit, ice_config_limit):
        limit.clear()
