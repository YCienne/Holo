"""The Postgres tables, as set out in docs/design.md.

Movement data and audio are never stored, here or anywhere else.
"""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, MetaData, Text, func, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    # Fixed names, so a later migration can refer to any constraint.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(table_name)s_%(column_0_N_name)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_N_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map = {str: Text, datetime: DateTime(timezone=True)}


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    display_name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Avatar(Base):
    __tablename__ = "avatars"
    __table_args__ = (
        # At most one default avatar for each user.
        Index(
            "uq_avatars_default_user_id",
            "user_id",
            unique=True,
            postgresql_where=text("is_default"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # Points to the file in object storage; the file itself isn't stored here.
    vrm_url: Mapped[str]
    is_default: Mapped[bool] = mapped_column(server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Contact(Base):
    """`contact_id` is in `user_id`'s contacts. The reverse needs its own row."""

    __tablename__ = "contacts"
    __table_args__ = (CheckConstraint("user_id <> contact_id", name="not_self"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    contact_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Call(Base):
    __tablename__ = "calls"
    __table_args__ = (
        CheckConstraint(
            "end_reason IN ('hung-up', 'connection-lost', 'timed-out')", name="end_reason"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    room_code: Mapped[str]
    started_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # Both are empty while the call is going on.
    ended_at: Mapped[datetime | None]
    end_reason: Mapped[str | None]


class CallParticipant(Base):
    __tablename__ = "call_participants"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    call_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("calls.id", ondelete="CASCADE"), index=True
    )
    # Empty for a guest who joined by link, and for someone who has since
    # deleted their account: the other person keeps the call in their history.
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    joined_at: Mapped[datetime] = mapped_column(server_default=func.now())
    left_at: Mapped[datetime | None]


class QualityEvent(Base):
    """A participant's connection moved to another step of the weak network ladder."""

    __tablename__ = "quality_events"
    __table_args__ = (
        CheckConstraint("rung IN ('normal', 'reduced', 'frozen', 'reconnecting')", name="rung"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=func.gen_random_uuid())
    participant_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("call_participants.id", ondelete="CASCADE"), index=True
    )
    rung: Mapped[str]
    recorded_at: Mapped[datetime] = mapped_column(server_default=func.now())
