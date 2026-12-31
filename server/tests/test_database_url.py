import pytest

from app.database import get_database_url


@pytest.mark.parametrize("scheme", ["postgres", "postgresql"])
def test_a_hosts_address_is_adjusted_for_the_driver(monkeypatch, scheme):
    monkeypatch.setenv(
        "DATABASE_URL", f"{scheme}://me:pw@db.test/holo?sslmode=require&channel_binding=require"
    )

    url = get_database_url()

    assert url.render_as_string(hide_password=False) == (
        "postgresql+asyncpg://me:pw@db.test/holo?ssl=require"
    )


@pytest.mark.parametrize("value", [None, "", "  "])
def test_a_missing_address_is_explained(monkeypatch, value):
    if value is None:
        monkeypatch.delenv("DATABASE_URL", raising=False)
    else:
        monkeypatch.setenv("DATABASE_URL", value)

    with pytest.raises(RuntimeError, match="DATABASE_URL is not set"):
        get_database_url()
