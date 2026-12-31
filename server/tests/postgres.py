"""Starts a throwaway Postgres for the database tests."""

import os
import shutil
import socket
import subprocess
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path


def find_programs() -> Path | None:
    """The folder with `initdb` and `pg_ctl`, which Ubuntu leaves off the PATH."""
    # GitHub's Ubuntu machines come with Postgres installed here.
    versions = sorted(Path("/usr/lib/postgresql").glob("*/bin"), key=lambda path: path.parent.name)
    on_path = shutil.which("initdb")
    candidates = [Path(on_path).parent] if on_path else []
    for folder in [*candidates, *reversed(versions)]:
        if all(shutil.which(name, path=str(folder)) for name in ("initdb", "pg_ctl")):
            return folder
    return None


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


@contextmanager
def temporary_postgres(programs: Path) -> Iterator[str]:
    """Yields the address of an empty server, and removes all of it afterwards."""

    def run(name: str, *args: str) -> None:
        # Output goes nowhere rather than to a pipe: the server would keep the
        # pipe open, and this would wait for it forever.
        subprocess.run(
            [str(programs / name), *args],
            check=True,
            timeout=60,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

    with tempfile.TemporaryDirectory(prefix="holo-pg-", ignore_cleanup_errors=True) as folder:
        data = os.path.join(folder, "data")
        log = os.path.join(folder, "log")
        port = _free_port()
        run("initdb", "-D", data, "-U", "holo", "-A", "trust", "-E", "UTF8", "--locale=C")
        options = f"-p {port} -c listen_addresses=127.0.0.1"
        if os.name != "nt":
            options += f" -k {folder}"  # the usual socket folder needs root
        run("pg_ctl", "start", "-w", "-D", data, "-l", log, "-o", options)
        try:
            yield f"postgresql://holo@127.0.0.1:{port}/postgres"
        finally:
            run("pg_ctl", "stop", "-w", "-m", "immediate", "-D", data)
