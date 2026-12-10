"""DB & migration production-readiness contract checks (no live Postgres needed)."""

from __future__ import annotations

import asyncio
import importlib.util
import re
import sys
import types
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

REPO = Path(__file__).resolve().parents[2]
VERSIONS = REPO / "backend" / "migrations" / "versions"
POOL_PATH = REPO / "backend" / "app" / "db" / "pool.py"
CONTEXT_PATH = REPO / "backend" / "app" / "db" / "context.py"


def _load_pool_module():
    """Import backend/app/db/pool.py without requiring asyncpg or full app boot."""
    pkg_names = ("_db_readiness_app", "_db_readiness_app.core", "_db_readiness_app.db")
    for name in pkg_names:
        sys.modules.setdefault(name, types.ModuleType(name))
    fake_config = types.ModuleType("_db_readiness_app.core.config")
    fake_config.WDS_APP_PASSWORD = "app-secret-value"
    fake_config.WDS_SYSTEM_PASSWORD = "sys-secret-value"
    sys.modules["_db_readiness_app.core.config"] = fake_config
    sys.modules["_db_readiness_app.core"].config = fake_config

    if "asyncpg" not in sys.modules:
        fake_asyncpg = types.ModuleType("asyncpg")
        fake_asyncpg.Connection = object
        fake_asyncpg.Pool = object
        fake_asyncpg.create_pool = AsyncMock()
        sys.modules["asyncpg"] = fake_asyncpg

    spec = importlib.util.spec_from_file_location("_db_readiness_app.db.pool", POOL_PATH)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    mod.__package__ = "_db_readiness_app.db"
    spec.loader.exec_module(mod)
    return mod


def _migration_files() -> list[Path]:
    return sorted(VERSIONS.glob("[0-9][0-9][0-9][0-9]_*.py"))


def _migration_sql(py: Path) -> str:
    sql_path = py.with_suffix(".sql")
    text = sql_path.read_text(encoding="utf-8") if sql_path.exists() else py.read_text(encoding="utf-8")
    return re.sub(r"--[^\n]*", "", text)


# ── Alembic chain & revision hygiene ──────────────────────────────────────────

def test_single_linear_alembic_head_and_unique_revisions():
    revs: dict[str, str | None] = {}
    for py in _migration_files():
        src = py.read_text(encoding="utf-8")
        rev_m = re.search(r'^revision\s*=\s*"(\w+)"', src, re.M)
        down_m = re.search(r'^down_revision\s*=\s*(None|"(\w+)")', src, re.M)
        assert rev_m and down_m, f"{py.name} missing revision/down_revision"
        rev = rev_m.group(1)
        assert rev not in revs, f"duplicate revision id {rev}"
        revs[rev] = down_m.group(2)

    roots = [r for r, d in revs.items() if d is None]
    assert len(roots) == 1, f"expected 1 root, got {roots}"
    referenced = {d for d in revs.values() if d is not None}
    heads = [r for r in revs if r not in referenced]
    assert len(heads) == 1, f"expected 1 Alembic head, got {heads}"
    assert len(revs) >= 73


# ── Migration RLS & role grant hygiene ────────────────────────────────────────

def test_all_tenant_tables_have_rls_force_policy_and_grants():
    tables: dict[str, tuple[str, bool]] = {}
    dropped: set[str] = set()
    rls_enable: set[str] = set()
    rls_force: set[str] = set()
    policies: set[str] = set()
    grants: set[str] = set()

    for py in _migration_files():
        clean = _migration_sql(py)
        for m in re.finditer(
            r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)"
            r"\s*\((.*?)\)\s*(?:PARTITION\s+BY[^;]*)?;",
            clean, re.S | re.I,
        ):
            t = m.group(1).lower()
            tables[t] = (py.name, bool(re.search(r"\borg_id\b", m.group(2), re.I)))

        for m in re.finditer(r"DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)", clean, re.I):
            dropped.add(m.group(1).lower())
        for m in re.finditer(r"ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY", clean, re.I):
            rls_enable.add(m.group(1).lower())
        for m in re.finditer(r"ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)\s+FORCE\s+ROW\s+LEVEL\s+SECURITY", clean, re.I):
            rls_force.add(m.group(1).lower())
        for m in re.finditer(r"CREATE\s+POLICY\s+[a-zA-Z_][a-zA-Z0-9_]*\s+ON\s+(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)", clean, re.I):
            policies.add(m.group(1).lower())
        for m in re.finditer(r"GRANT\s+[^;]+?\s+ON\s+(?:TABLE\s+)?([^;]+?)\s+TO\s+([^;]+?);", clean, re.S | re.I):
            roles = m.group(2).lower()
            if "wds_app" in roles or "wds_system" in roles:
                for obj in m.group(1).split(","):
                    name = obj.strip().lower().replace("public.", "").split()[0]
                    if name:
                        grants.add(name)

        for do_m in re.finditer(r"DO\s+\$\$?(.*?)\$\$?;", clean, re.S | re.I):
            blk = do_m.group(1)
            arr_tables: list[str] = []
            for arr_m in re.finditer(r"ARRAY\s*\[([^\]]+)\]", blk, re.S | re.I):
                arr_tables.extend(x.lower() for x in re.findall(r"'([a-zA-Z_][a-zA-Z0-9_]*)'", arr_m.group(1)))
            if not arr_tables:
                continue
            has_en = bool(re.search(r"ENABLE\s+ROW\s+LEVEL\s+SECURITY", blk, re.I))
            has_fo = bool(re.search(r"FORCE\s+ROW\s+LEVEL\s+SECURITY", blk, re.I))
            has_pol = bool(re.search(r"CREATE\s+POLICY", blk, re.I))
            has_gr = bool(re.search(r"GRANT\b.*?(?:wds_app|wds_system)", blk, re.S | re.I))
            for t in arr_tables:
                if has_en:
                    rls_enable.add(t)
                if has_fo:
                    rls_force.add(t)
                if has_pol:
                    policies.add(t)
                if has_gr:
                    grants.add(t)

    tenant_tables = {t: src for t, (src, has_org) in tables.items() if has_org and t not in dropped}
    assert len(tenant_tables) >= 80
    gaps = {}
    for t, src in sorted(tenant_tables.items()):
        miss = []
        if t not in rls_enable:
            miss.append("ENABLE_RLS")
        if t not in rls_force:
            miss.append("FORCE_RLS")
        if t not in policies:
            miss.append("POLICY")
        if t not in grants:
            miss.append("GRANT")
        if miss:
            gaps[f"{t} ({src})"] = miss
    assert gaps == {}, f"Tenant tables missing RLS/grants: {gaps}"


def test_no_unrestored_no_force_or_disable_rls():
    for py in _migration_files():
        clean = _migration_sql(py)
        assert not re.search(r"DISABLE\s+ROW\s+LEVEL\s+SECURITY", clean, re.I), (
            f"{py.name} disables RLS"
        )
        # Any temporary NO FORCE ROW LEVEL SECURITY during a backfill must be restored.
        for m in re.finditer(
            r"ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?([a-zA-Z_][a-zA-Z0-9_]*)\s+NO\s+FORCE\s+ROW\s+LEVEL\s+SECURITY",
            clean, re.I,
        ):
            tbl = m.group(1)
            rest = clean[m.end():]
            assert re.search(
                rf"ALTER\s+TABLE\s+(?:ONLY\s+)?(?:public\.)?{re.escape(tbl)}\s+FORCE\s+ROW\s+LEVEL\s+SECURITY",
                rest, re.I,
            ), f"{py.name} leaves {tbl} with NO FORCE ROW LEVEL SECURITY"


def test_no_using_true_policy_for_wds_app_on_tenant_tables():
    for py in _migration_files():
        clean = _migration_sql(py)
        for m in re.finditer(
            r"CREATE\s+POLICY\s+([a-zA-Z0-9_]+)\s+ON\s+(?:public\.)?([a-zA-Z0-9_]+)([^;]+);",
            clean, re.S | re.I,
        ):
            tbl = m.group(2).lower()
            body = m.group(3)
            if tbl == "plans":  # global read-only plan catalog
                continue
            if re.search(r"USING\s*\(\s*true\s*\)", body, re.I):
                assert re.search(r"\bTO\s+wds_system\b", body, re.I), (
                    f"{py.name}: policy {m.group(1)} on {tbl} uses USING(true) outside wds_system"
                )


def test_context_is_sole_app_set_config_and_transaction_local():
    pattern = re.compile(r"set_config\(\s*'app\.")
    hits = [
        p.relative_to(REPO).as_posix()
        for p in (REPO / "backend" / "app").rglob("*.py")
        if pattern.search(p.read_text(encoding="utf-8"))
    ]
    assert hits == ["backend/app/db/context.py"]
    src = CONTEXT_PATH.read_text(encoding="utf-8")
    calls = re.findall(r"set_config\(\s*'app\.[^)]+\)", src)
    assert calls and all(", true)" in c for c in calls), "all app.* set_config calls must be transaction-local"


# ── pool.py bounds, timeouts, and graceful close ──────────────────────────────

def test_pool_defaults_fit_three_process_budget():
    pool_mod = _load_pool_module()
    lo, hi = pool_mod.resolve_pool_bounds()
    assert 1 <= lo <= hi
    # 3 processes (api + worker + scheduler) x 2 pools (app + system) = 6 pools
    assert hi * 6 <= 60, "default max_size leaves insufficient headroom on Postgres max_connections=100"


def test_pool_bounds_env_override_and_validation(monkeypatch):
    pool_mod = _load_pool_module()
    monkeypatch.setenv("WDS_DB_POOL_MIN", "2")
    monkeypatch.setenv("WDS_DB_POOL_MAX", "6")
    assert pool_mod.resolve_pool_bounds() == (2, 6)

    for bad_lo, bad_hi in [(0, 4), (5, 4), (1, pool_mod.MAX_POOL_SIZE_CAP + 1)]:
        with pytest.raises(ValueError):
            pool_mod.resolve_pool_bounds(bad_lo, bad_hi)


def test_pool_kwargs_include_timeouts_and_role_app_name(monkeypatch):
    pool_mod = _load_pool_module()
    monkeypatch.setenv("WDS_PROCESS_ROLE", "worker")
    kw = pool_mod._pool_kwargs(1, 6)
    assert 1 <= kw["timeout"] <= 15
    assert 1 <= kw["command_timeout"] <= 30
    ss = kw["server_settings"]
    assert ss["application_name"] == "wds-worker"
    assert int(ss["statement_timeout"]) >= kw["command_timeout"] * 1000
    assert 5_000 <= int(ss["idle_in_transaction_session_timeout"]) <= 60_000


def test_pools_close_terminates_on_timeout_and_closes_both():
    pool_mod = _load_pool_module()

    async def slow_close():
        await asyncio.sleep(5)

    app_pool = MagicMock()
    app_pool.close = AsyncMock(side_effect=slow_close)
    app_pool.terminate = MagicMock()
    sys_pool = MagicMock()
    sys_pool.close = AsyncMock()
    sys_pool.terminate = MagicMock()

    asyncio.run(pool_mod.Pools(app=app_pool, system=sys_pool).close(timeout=0.02))
    app_pool.terminate.assert_called_once()
    sys_pool.close.assert_awaited_once()
    sys_pool.terminate.assert_not_called()


def test_create_pools_closes_app_pool_if_system_pool_fails(monkeypatch):
    pool_mod = _load_pool_module()
    app_pool = MagicMock()
    app_pool.close = AsyncMock()
    app_pool.terminate = MagicMock()

    monkeypatch.setattr(
        pool_mod.asyncpg,
        "create_pool",
        AsyncMock(side_effect=[app_pool, RuntimeError("sys auth failed")]),
    )

    with pytest.raises(RuntimeError, match="sys auth failed"):
        asyncio.run(
            pool_mod.create_pools(
                "postgresql://wds_app@postgres:5432/wds",
                "postgresql://wds_system@postgres:5432/wds",
                min_size=1,
                max_size=4,
            )
        )
    app_pool.close.assert_awaited_once()
