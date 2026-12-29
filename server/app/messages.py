import json
import logging
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

logger = logging.getLogger(__name__)

# Generous enough for an offer/answer SDP or a batch of ICE candidates,
# small enough to reject anything abusive (docs/protocol.md, "error codes
# and size limits").
MAX_MESSAGE_SIZE = 16 * 1024


class JoinMessage(BaseModel):
    type: Literal["join"]
    # Random, made by the browser for one call, so that someone who lost their
    # network can take back their own place in the room. Whoever knows it can
    # take that place, so it must be too long to guess, and is never logged or
    # sent to the other person. Optional: pages from before it existed don't
    # send it.
    client_id: str | None = Field(default=None, alias="clientId", min_length=16, max_length=64)


class PeerJoinedMessage(BaseModel):
    type: Literal["peer-joined"] = "peer-joined"


class PeerLeftMessage(BaseModel):
    type: Literal["peer-left"] = "peer-left"


class RoomFullMessage(BaseModel):
    type: Literal["room-full"] = "room-full"


class ErrorMessage(BaseModel):
    type: Literal["error"] = "error"
    code: str
    message: str


class OfferMessage(BaseModel):
    type: Literal["offer"]
    sdp: str


class AnswerMessage(BaseModel):
    type: Literal["answer"]
    sdp: str


class IceCandidateMessage(BaseModel):
    type: Literal["ice-candidate"]
    # The browser's RTCIceCandidate.toJSON() shape, passed through
    # unchanged -- not worth re-declaring its optional fields here.
    candidate: dict[str, object]


# Messages the server accepts from a client.
ClientMessage = JoinMessage | OfferMessage | AnswerMessage | IceCandidateMessage

_CLIENT_MESSAGE_TYPES: dict[str, type[BaseModel]] = {
    "join": JoinMessage,
    "offer": OfferMessage,
    "answer": AnswerMessage,
    "ice-candidate": IceCandidateMessage,
}


def parse_client_message(raw: str) -> ClientMessage | None:
    """Validates a raw WebSocket text frame into a known client message.

    Returns None, after logging why, for anything oversized, not valid
    JSON, missing a type, carrying an unknown type, or failing that
    type's schema -- CLAUDE.md's "check every incoming message's type and
    size; drop anything unknown and log it".
    """
    if len(raw) > MAX_MESSAGE_SIZE:
        logger.warning("Dropped oversized message (%d bytes)", len(raw))
        return None

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        logger.warning("Dropped malformed (non-JSON) message")
        return None

    if not isinstance(data, dict) or "type" not in data:
        logger.warning("Dropped message with no type field")
        return None

    model = _CLIENT_MESSAGE_TYPES.get(data["type"])
    if model is None:
        logger.warning("Dropped message with unknown type: %s", data["type"])
        return None

    try:
        return model.model_validate(data)
    except ValidationError:
        logger.warning("Dropped malformed %s message", data["type"])
        return None
