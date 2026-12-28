import asyncio
import logging
import os

import httpx
from pydantic import BaseModel

logger = logging.getLogger(__name__)

# A public STUN server, safe to default to since it carries no secret.
DEFAULT_STUN_URL = "stun:stun.l.google.com:19302"

TURN_CREDENTIALS_URL = (
    "https://rtc.live.cloudflare.com/v1/turn/keys/{key_id}/credentials/generate-ice-servers"
)
# Long enough to outlast a call, because a relayed call needs its credentials
# to stay valid; short enough that copied credentials soon stop working.
TURN_CREDENTIAL_TTL_SECONDS = 4 * 60 * 60
# The caller waits for this before joining, so give up and use STUN only.
TURN_REQUEST_TIMEOUT_SECONDS = 5.0


class IceServer(BaseModel):
    urls: list[str]
    # Only TURN servers need these.
    username: str | None = None
    credential: str | None = None


class IceConfigResponse(BaseModel):
    # camelCase on purpose: this is handed straight to the browser's
    # `RTCPeerConnection({ iceServers })`, so matching that shape avoids a
    # client-side rename.
    iceServers: list[IceServer]


async def _get_turn_servers() -> list[IceServer]:
    """Asks Cloudflare for short-lived TURN credentials.

    Returns an empty list if TURN isn't configured or the request fails: most
    calls connect without a relay, so a TURN problem must not block them.
    """
    key_id = os.environ.get("TURN_KEY_ID", "").strip()
    api_token = os.environ.get("TURN_KEY_API_TOKEN", "").strip()
    if not key_id or not api_token:
        logger.warning("TURN credentials not set up: using STUN only")
        return []

    try:
        # httpx's own timeout covers each network step, not the whole request.
        async with (
            asyncio.timeout(TURN_REQUEST_TIMEOUT_SECONDS),
            httpx.AsyncClient() as client,
        ):
            response = await client.post(
                TURN_CREDENTIALS_URL.format(key_id=key_id),
                headers={"Authorization": f"Bearer {api_token}"},
                json={"ttl": TURN_CREDENTIAL_TTL_SECONDS},
            )
        response.raise_for_status()
        servers = IceConfigResponse.model_validate_json(response.content).iceServers
    except httpx.HTTPStatusError as error:
        logger.warning("TURN credentials refused with status %s", error.response.status_code)
        return []
    except (TimeoutError, httpx.HTTPError, httpx.InvalidURL, ValueError) as error:
        # Only the type: the message could contain the key or the credentials.
        logger.warning("Could not get TURN credentials: %s", type(error).__name__)
        return []

    # Cloudflare also lists its STUN servers; STUN_URLS already covers those.
    return [server for server in servers if server.username and server.credential]


async def get_ice_config() -> IceConfigResponse:
    raw = os.environ.get("STUN_URLS", DEFAULT_STUN_URL)
    urls = [url.strip() for url in raw.split(",") if url.strip()]
    return IceConfigResponse(iceServers=[IceServer(urls=urls), *await _get_turn_servers()])
