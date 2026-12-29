import base64
import hashlib
import hmac
import logging
import os
import re
import time

from pydantic import BaseModel

logger = logging.getLogger(__name__)

# A public STUN server, safe to default to since it carries no secret.
DEFAULT_STUN_URL = "stun:stun.l.google.com:19302"

TURN_URL_PATTERN = re.compile(r"turns?:[\w.-]+(:(?P<port>\d+))?(\?transport=(udp|tcp))?")

# Long enough to outlast a call, because a relayed call needs its credentials
# to stay valid; short enough that copied credentials soon stop working.
TURN_CREDENTIAL_TTL_SECONDS = 4 * 60 * 60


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


def _split_list(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def _is_turn_url(url: str) -> bool:
    match = TURN_URL_PATTERN.fullmatch(url)
    return match is not None and int(match["port"] or 3478) <= 65535


def _create_temporary_credentials(secret: str) -> tuple[str, str]:
    """Creates a username and password that expire, from a shared secret.

    This is the scheme coturn calls `use-auth-secret`: the username is the
    expiry time and a name, and the password is its signature. The relay knows the same
    secret, so it can check both without us having to contact it.
    """
    username = f"{int(time.time()) + TURN_CREDENTIAL_TTL_SECONDS}:holo"
    signature = hmac.new(secret.encode(), username.encode(), hashlib.sha1).digest()
    return username, base64.b64encode(signature).decode()


def _get_turn_servers() -> list[IceServer]:
    """Reads the TURN relay settings.

    Returns an empty list if they are missing or unusable: most calls connect
    without a relay, so a TURN problem must not block them.
    """
    configured_urls = _split_list(os.environ.get("TURN_URLS", ""))
    # One malformed address makes RTCPeerConnection throw, which would stop
    # every call, including those that don't need the relay.
    urls = [url for url in configured_urls if _is_turn_url(url)]
    if len(urls) < len(configured_urls):
        logger.warning("Ignoring TURN_URLS entries that are not like turn:host:port")
    if not urls:
        logger.warning("No TURN relay set up: using STUN only")
        return []

    secret = os.environ.get("TURN_SECRET", "").strip()
    if secret:
        username, credential = _create_temporary_credentials(secret)
    else:
        username = os.environ.get("TURN_USERNAME", "").strip()
        credential = os.environ.get("TURN_CREDENTIAL", "").strip()
    if not username or not credential:
        logger.warning("TURN credentials are missing: using STUN only")
        return []

    return [IceServer(urls=urls, username=username, credential=credential)]


def get_ice_config() -> IceConfigResponse:
    stun_urls = _split_list(os.environ.get("STUN_URLS", DEFAULT_STUN_URL))
    return IceConfigResponse(iceServers=[IceServer(urls=stun_urls), *_get_turn_servers()])
