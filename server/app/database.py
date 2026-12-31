import os

from sqlalchemy import URL, make_url


def get_database_url() -> URL:
    """The address in DATABASE_URL, adjusted for the driver this server uses.

    Hosts give out addresses for Postgres's own tools: `postgres://` or
    `postgresql://`, often ending in `?sslmode=require&channel_binding=require`.
    asyncpg calls the first option `ssl`, and rejects the second as unknown.
    """
    raw = os.environ.get("DATABASE_URL", "").strip()
    if not raw:
        raise RuntimeError("DATABASE_URL is not set (see server/.env.example)")

    # SQLAlchemy only knows the longer name.
    if raw.startswith("postgres://"):
        raw = raw.replace("postgres://", "postgresql://", 1)

    url = make_url(raw).set(drivername="postgresql+asyncpg")
    sslmode = url.query.get("sslmode")
    url = url.difference_update_query(["sslmode", "channel_binding"])
    return url.update_query_dict({"ssl": sslmode}) if sslmode else url
