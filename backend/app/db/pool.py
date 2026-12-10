"""asyncpg pools — one per runtime DB role (ADR-13 §1).

asyncpg resets every connection on release (`RESET ALL`, `UNLISTEN *`,
advisory unlock), so a pooled connection can't carry `app.*` settings into
the next borrower even if a transaction were somehow skipped. Context is
transaction-local anyway (context.py); the reset is defense in depth.
"""

from __future__ import annotations

import asyncio
import json
import os
from dataclasses import dataclass

import asyncpg

from ..core import config

# Safe defaults for 3-process prod (api + worker + scheduler = 6 pools <= 48 conns
# on Postgres default max_connections=100, leaving headroom for Keycloak + ops).
DEFAULT_MIN_SIZE = 1
DEFAULT_MAX_SIZE = 8
MAX_POOL_SIZE_CAP = 50
CONNECT_TIMEOUT_S = 10.0
COMMAND_TIMEOUT_S = 10.0
CLOSE_TIMEOUT_S = 5.0
STATEMENT_TIMEOUT_MS = 15_000
IDLE_IN_TX_TIMEOUT_MS = 30_000


async def _init_conn(conn: asyncpg.Connection) -> None:
    for typ in ("json", "jsonb"):
        await conn.set_type_codec(
            typ, schema="pg_catalog",
            encoder=lambda v: json.dumps(v, separators=(",", ":"), allow_nan=False),
            decoder=json.loads,
        )


async def _close_pool(pool: asyncpg.Pool, timeout: float = CLOSE_TIMEOUT_S) -> None:
    try:
        await asyncio.wait_for(pool.close(), timeout=timeout)
    except asyncio.TimeoutError:
        pool.terminate()


@dataclass
class Pools:
    app: asyncpg.Pool       # wds_app — API request path
    system: asyncpg.Pool    # wds_system — ingest, sweeper, relay, reconciler

    async def close(self, timeout: float = CLOSE_TIMEOUT_S) -> None:
        # Close both pools even if one fails or stalls on a borrowed connection.
        try:
            await _close_pool(self.app, timeout=timeout)
        finally:
            await _close_pool(self.system, timeout=timeout)


def _dsn_password(dsn: str) -> str | None:
    import urllib.parse
    try:
        return urllib.parse.urlsplit(dsn).password
    except ValueError:
        return None


def resolve_pool_bounds(
    min_size: int | None = None,
    max_size: int | None = None,
) -> tuple[int, int]:
    lo = int(os.environ.get("WDS_DB_POOL_MIN", DEFAULT_MIN_SIZE)) if min_size is None else min_size
    hi = int(os.environ.get("WDS_DB_POOL_MAX", DEFAULT_MAX_SIZE)) if max_size is None else max_size
    if lo < 1 or hi < lo or hi > MAX_POOL_SIZE_CAP:
        raise ValueError(
            f"invalid DB pool bounds: min_size={lo}, max_size={hi} "
            f"(require 1 <= min_size <= max_size <= {MAX_POOL_SIZE_CAP})"
        )
    return lo, hi


def _pool_kwargs(min_size: int, max_size: int) -> dict:
    role = os.environ.get("WDS_PROCESS_ROLE", "").strip() or "backend"
    return {
        "min_size": min_size,
        "max_size": max_size,
        "init": _init_conn,
        "timeout": CONNECT_TIMEOUT_S,
        "command_timeout": COMMAND_TIMEOUT_S,
        "server_settings": {
            "application_name": f"wds-{role}",
            "statement_timeout": str(STATEMENT_TIMEOUT_MS),
            "idle_in_transaction_session_timeout": str(IDLE_IN_TX_TIMEOUT_MS),
        },
    }


async def create_pools(
    app_dsn: str | None = None,
    system_dsn: str | None = None,
    min_size: int | None = None,
    max_size: int | None = None,
) -> Pools:
    # Passwords can come from a mounted file / env instead of the DSN string
    # (v4 T7: compose ships password-less DSNs so `docker inspect` stays
    # clean). The override applies whenever the DSN doesn't embed one.
    app_dsn = app_dsn or os.environ["WDS_APP_DSN"]
    system_dsn = system_dsn or os.environ["WDS_SYSTEM_DSN"]
    lo, hi = resolve_pool_bounds(min_size, max_size)
    app_pw = None if _dsn_password(app_dsn) else config.WDS_APP_PASSWORD
    sys_pw = None if _dsn_password(system_dsn) else config.WDS_SYSTEM_PASSWORD
    kw = _pool_kwargs(lo, hi)
    app_pool = await asyncpg.create_pool(app_dsn, password=app_pw, **kw)
    try:
        sys_pool = await asyncpg.create_pool(system_dsn, password=sys_pw, **kw)
    except Exception:
        await _close_pool(app_pool)
        raise
    return Pools(app=app_pool, system=sys_pool)
