import os

from pydantic import BaseModel

# A public STUN server, safe to default to since it carries no secret and
# TURN (which does need credentials) isn't added until Phase 3.
DEFAULT_STUN_URL = "stun:stun.l.google.com:19302"


class IceServer(BaseModel):
    urls: list[str]


class IceConfigResponse(BaseModel):
    # camelCase on purpose: this is handed straight to the browser's
    # `RTCPeerConnection({ iceServers })`, so matching that shape avoids a
    # client-side rename.
    iceServers: list[IceServer]


def get_ice_config() -> IceConfigResponse:
    raw = os.environ.get("STUN_URLS", DEFAULT_STUN_URL)
    urls = [url.strip() for url in raw.split(",") if url.strip()]
    return IceConfigResponse(iceServers=[IceServer(urls=urls)])
