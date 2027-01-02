import ipaddress
import logging
import math
import os
from collections import Counter
from time import monotonic

from fastapi import HTTPException, Request

logger = logging.getLogger(__name__)

WINDOW_SECONDS = 60


def client_address(request: Request) -> str:
    """The address to count a request against."""
    direct = request.client.host if request.client else "unknown"
    # On Render every request arrives through Cloudflare, which puts the
    # caller's address in this header and refuses requests that already have
    # it. Anywhere else a caller could make it up, so it isn't trusted there.
    # X-Forwarded-For is no use: whatever the caller puts in it is kept.
    if os.environ.get("RENDER") == "true":
        direct = request.headers.get("cf-connecting-ip", direct)
    try:
        address = ipaddress.ip_address(direct)
    except ValueError:
        return direct
    # One IPv6 connection comes with at least a /64 of addresses to pick from.
    if address.version == 6:
        return str(ipaddress.ip_network((address, 64), strict=False))
    return direct


class RateLimit:
    """Refuses an address that makes more than `limit` requests in a minute.

    Used as a FastAPI dependency. The counts are only in memory. The first
    request after a minute is up clears them all, so they can't pile up.
    """

    def __init__(self, limit: int) -> None:
        self.limit = limit
        self.clear()

    def clear(self) -> None:
        self._counts: Counter[str] = Counter()
        self._window_start = monotonic()

    async def __call__(self, request: Request) -> None:
        elapsed = monotonic() - self._window_start
        if elapsed >= WINDOW_SECONDS:
            self.clear()
            elapsed = 0
        address = client_address(request)
        self._counts[address] += 1
        if self._counts[address] > self.limit:
            if self._counts[address] == self.limit + 1:  # once, not for every request
                # Without the address, which is personal data.
                logger.warning("Rate limit reached for %s", request.scope["route"].path)
            raise HTTPException(
                status_code=429,
                detail="Too many requests",
                headers={"Retry-After": str(math.ceil(WINDOW_SECONDS - elapsed))},
            )


# Many people can share one address, as on mobile data, so these are far above
# what one person needs. The relay login has the most room: every attempt to
# reconnect asks for it, and a call may not connect without it.
create_room_limit = RateLimit(20)
find_room_limit = RateLimit(30)
ice_config_limit = RateLimit(60)
