import asyncio
import os
import uuid
from collections.abc import Awaitable, Callable, Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from app.database import get_database_url
from app.models import Avatar, Call, CallParticipant, Contact, QualityEvent, User
from tests.postgres import find_programs, temporary_postgres

ALEMBIC = Config(toml_file=Path(__file__).parents[1] / "pyproject.toml")
TABLES = {"users", "avatars", "contacts", "calls", "call_participants", "quality_events"}


def run_sql(statement: str) -> list:
    async def run() -> list:
        engine = create_async_engine(
            get_database_url(), poolclass=NullPool, isolation_level="AUTOCOMMIT"
        )
        async with engine.connect() as connection:
            result = await connection.execute(text(statement))
            return list(result.scalars()) if result.returns_rows else []

    return asyncio.run(run())


def table_names() -> set[str]:
    return set(run_sql("SELECT tablename FROM pg_tables WHERE schemaname = 'public'"))


def in_session(work: Callable[[AsyncSession], Awaitable[None]]) -> None:
    async def run() -> None:
        engine = create_async_engine(get_database_url(), poolclass=NullPool)
        async with AsyncSession(engine, expire_on_commit=False) as session:
            await work(session)

    asyncio.run(run())


async def add_user(session: AsyncSession, name: str) -> User:
    user = User(display_name=name, email=f"{name}@example.com")
    session.add(user)
    await session.commit()
    return user


@pytest.fixture(scope="session")
def postgres() -> Iterator[str]:
    if url := os.environ.get("TEST_DATABASE_URL"):
        yield url
        return
    programs = find_programs()
    if programs is None:
        if os.environ.get("CI"):
            pytest.fail("The database tests need Postgres, and it isn't installed here")
        pytest.skip("Postgres isn't installed, and TEST_DATABASE_URL isn't set")
    with temporary_postgres(programs) as url:
        yield url


@pytest.fixture
def empty_database(postgres: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """A new database for each test, so nothing already on the server is touched."""
    name = f"holo_test_{uuid.uuid4().hex}"
    url = make_url(postgres)
    monkeypatch.setenv("DATABASE_URL", url.render_as_string(hide_password=False))
    run_sql(f"CREATE DATABASE {name}")
    monkeypatch.setenv("DATABASE_URL", url.set(database=name).render_as_string(hide_password=False))
    yield
    monkeypatch.setenv("DATABASE_URL", url.render_as_string(hide_password=False))
    run_sql(f"DROP DATABASE {name} WITH (FORCE)")


@pytest.fixture
def database(empty_database: None) -> None:
    command.upgrade(ALEMBIC, "head")


def test_migrations_create_and_remove_every_table(empty_database):
    command.upgrade(ALEMBIC, "head")
    assert table_names() == TABLES | {"alembic_version"}

    command.downgrade(ALEMBIC, "base")
    assert table_names() == {"alembic_version"}


def test_migrations_match_the_models(database):
    command.check(ALEMBIC)  # raises if a model changed without a migration


def test_a_user_has_one_default_avatar(database):
    async def work(session: AsyncSession) -> None:
        user = await add_user(session, "ama")
        session.add_all(
            [
                Avatar(user_id=user.id, vrm_url="https://example.com/1.vrm", is_default=True),
                Avatar(user_id=user.id, vrm_url="https://example.com/2.vrm"),
                Avatar(user_id=user.id, vrm_url="https://example.com/3.vrm"),
            ]
        )
        await session.commit()

        session.add(Avatar(user_id=user.id, vrm_url="https://example.com/4.vrm", is_default=True))
        with pytest.raises(IntegrityError, match="uq_avatars_default_user_id"):
            await session.commit()

    in_session(work)


def test_nobody_is_their_own_contact(database):
    async def work(session: AsyncSession) -> None:
        user = await add_user(session, "ama")
        session.add(Contact(user_id=user.id, contact_id=user.id))
        with pytest.raises(IntegrityError, match="ck_contacts_not_self"):
            await session.commit()

    in_session(work)


@pytest.mark.parametrize(
    ("statement", "constraint"),
    [
        ("INSERT INTO calls (room_code, end_reason) VALUES ('ABC234', 'bored')", "end_reason"),
        (
            "INSERT INTO quality_events (participant_id, rung) VALUES (gen_random_uuid(), 'bad')",
            "rung",
        ),
    ],
)
def test_unknown_reasons_and_rungs_are_refused(database, statement, constraint):
    with pytest.raises(IntegrityError, match=f"ck_.*_{constraint}"):
        run_sql(statement)


def test_deleting_an_account_keeps_the_other_persons_history(database):
    async def work(session: AsyncSession) -> None:
        ama = await add_user(session, "ama")
        kofi = await add_user(session, "kofi")
        call = Call(room_code="ABC234")
        session.add_all(
            [
                call,
                Contact(user_id=ama.id, contact_id=kofi.id),
                Contact(user_id=kofi.id, contact_id=ama.id),
                Avatar(user_id=ama.id, vrm_url="https://example.com/1.vrm"),
            ]
        )
        await session.flush()
        left = CallParticipant(call_id=call.id, user_id=ama.id)
        stayed = CallParticipant(call_id=call.id, user_id=kofi.id)
        session.add_all([left, stayed])
        await session.flush()
        session.add(QualityEvent(participant_id=left.id, rung="reduced"))
        await session.commit()

        await session.delete(ama)
        await session.commit()

        for table, expected in [(Contact, 0), (Avatar, 0), (Call, 1), (QualityEvent, 1)]:
            assert await session.scalar(select(func.count()).select_from(table)) == expected
        await session.refresh(left)
        await session.refresh(stayed)
        assert left.user_id is None
        assert stayed.user_id == kofi.id

    in_session(work)
