"""Contract tests for backend process role separation (all | api | worker | scheduler)."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.runtime import (
    ROLE_ENV_VAR,
    TASK_ROLES,
    TASK_SPECS,
    VALID_ROLES,
    boot_runtime,
    needs_dynsec,
    needs_mqtt,
    resolve_role,
    runs_partitions_on_boot,
    runs_reconcile_on_boot,
    shutdown_runtime,
    tasks_for_role,
)
from app.runtime.runner import run_headless


def test_resolve_role_defaults_and_normalization(monkeypatch):
    monkeypatch.delenv(ROLE_ENV_VAR, raising=False)
    assert resolve_role() == "all"

    monkeypatch.setenv(ROLE_ENV_VAR, "   ")
    assert resolve_role() == "all"

    for role in VALID_ROLES:
        monkeypatch.setenv(ROLE_ENV_VAR, f"  {role.upper()} ")
        assert resolve_role() == role

    # Explicit value takes precedence over env
    monkeypatch.setenv(ROLE_ENV_VAR, "scheduler")
    assert resolve_role("worker") == "worker"


def test_resolve_role_rejects_unknown_value(monkeypatch):
    monkeypatch.setenv(ROLE_ENV_VAR, "bogus")
    with pytest.raises(ValueError, match=ROLE_ENV_VAR):
        resolve_role()


def test_task_partitioning_is_complete_and_disjoint():
    all_specs = tasks_for_role("all")
    assert len(TASK_SPECS) == 30
    assert len(all_specs) == 30

    names = [s.name for s in all_specs]
    assert len(names) == len(set(names)), "duplicate task names in TASK_SPECS"

    by_role = {r: {s.name for s in tasks_for_role(r)} for r in TASK_ROLES}
    for r in TASK_ROLES:
        assert by_role[r], f"role {r} must own at least one task"

    # Pairwise disjoint across api, worker, scheduler
    assert by_role["api"].isdisjoint(by_role["worker"])
    assert by_role["api"].isdisjoint(by_role["scheduler"])
    assert by_role["worker"].isdisjoint(by_role["scheduler"])

    # Union of the 3 split roles equals the full 'all' set
    assert by_role["api"] | by_role["worker"] | by_role["scheduler"] == set(names)


def test_anchor_tasks_assigned_to_expected_roles():
    api_names = {s.name for s in tasks_for_role("api")}
    worker_names = {s.name for s in tasks_for_role("worker")}
    scheduler_names = {s.name for s in tasks_for_role("scheduler")}

    # API owns WS/authz/registry local listeners & health watchdog
    assert {"health_watchdog", "authz_listener", "authz_sweep", "tags_notify_listener"} == api_names

    # Worker owns MQTT ingest, history flush (in-mem buf), dynsec, cfg pub, job consumers
    assert {
        "ingest_worker",
        "history_flush",
        "dynsec_reconciler",
        "derived_engine",
        "cfg_publisher",
        "notify_jobs",
        "job_runner",
        "webhook_sweep",
        "vision_models_ingest",
        "integration_dispatch",
        "rules_notify_listener",
    } == worker_names

    # Scheduler owns periodic rollups, partitions, sweeps, syncs, reports & insights
    assert {
        "rollup_refresh",
        "history_partitions",
        "retention_prune",
        "stale_rule_sweep",
        "insights_engine",
        "downtime_sweep",
        "report_sweep",
        "odoo_sync",
        "jobs_prune",
    }.issubset(scheduler_names)


def test_role_capabilities():
    assert needs_mqtt("all") and needs_mqtt("api") and needs_mqtt("worker")
    assert not needs_mqtt("scheduler")

    assert needs_dynsec("all") and needs_dynsec("api") and needs_dynsec("worker")
    assert not needs_dynsec("scheduler")

    assert runs_reconcile_on_boot("all") and runs_reconcile_on_boot("worker")
    assert not runs_reconcile_on_boot("api")
    assert not runs_reconcile_on_boot("scheduler")

    assert runs_partitions_on_boot("all")
    assert runs_partitions_on_boot("worker")
    assert runs_partitions_on_boot("scheduler")
    assert not runs_partitions_on_boot("api")


@pytest.mark.parametrize("role", VALID_ROLES)
def test_boot_and_shutdown_runtime_honors_role(monkeypatch, role):
    import app.runtime.lifecycle as lc

    fake_pools = SimpleNamespace(close=AsyncMock())
    fake_state = SimpleNamespace(
        pools=fake_pools,
        ws=SimpleNamespace(broadcast=MagicMock()),
        registry=SimpleNamespace(refresh=AsyncMock()),
        alarms=SimpleNamespace(load_rules=AsyncMock()),
        dynsec=SimpleNamespace(start=MagicMock(), stop=MagicMock(), connected=True),
        reconciler=SimpleNamespace(reconcile=AsyncMock()),
        mqtt=SimpleNamespace(start=MagicMock(), stop=MagicMock(), on_state_change=None),
        commands=SimpleNamespace(sweep_interrupted=AsyncMock(), shutdown=AsyncMock()),
        health_event=MagicMock(return_value={"type": "health"}),
    )

    started_names: list[str] = []

    def fake_start_tasks(st, active_role):
        specs = tasks_for_role(active_role)
        started_names.extend(s.name for s in specs)
        return [asyncio.create_task(asyncio.sleep(3600), name=s.name) for s in specs]

    monkeypatch.setattr(lc, "setup_logging", lambda: None)
    monkeypatch.setattr(lc, "create_pools", AsyncMock(return_value=fake_pools))
    monkeypatch.setattr(lc, "seed", AsyncMock())
    monkeypatch.setattr(lc, "State", lambda pools: fake_state)
    monkeypatch.setattr(lc.RUNTIME, "bind", lambda st: None)
    monkeypatch.setattr(lc.rollup, "ensure_partitions", AsyncMock())
    monkeypatch.setattr(lc, "_flush_history", AsyncMock())
    monkeypatch.setattr(lc, "start_role_tasks", fake_start_tasks)

    async def _run():
        st, tasks = await boot_runtime(role)
        assert st is fake_state
        assert len(tasks) == len(tasks_for_role(role))
        assert set(started_names) == {s.name for s in tasks_for_role(role)}

        assert fake_state.mqtt.start.called == needs_mqtt(role)
        assert fake_state.dynsec.start.called == needs_dynsec(role)
        assert fake_state.reconciler.reconcile.called == runs_reconcile_on_boot(role)
        assert fake_state.commands.sweep_interrupted.called == runs_reconcile_on_boot(role)
        assert lc.rollup.ensure_partitions.called == runs_partitions_on_boot(role)

        await shutdown_runtime(st, tasks, role)
        assert fake_state.mqtt.stop.called == needs_mqtt(role)
        assert fake_state.dynsec.stop.called == needs_dynsec(role)
        assert fake_state.commands.shutdown.called == needs_mqtt(role)
        assert lc._flush_history.called == (role in ("all", "worker"))
        assert fake_pools.close.called

    asyncio.run(_run())


def test_run_headless_rejects_api_role():
    with pytest.raises(ValueError, match="uvicorn"):
        asyncio.run(run_headless("api"))


def test_main_backward_compat_exports_and_routes():
    import app.main as m

    # Compat exports relied upon by routers and existing contract tests
    for attr in (
        "app",
        "create_app",
        "State",
        "lifespan",
        "new_ingest_counters",
        "_handle_cfg",
        "_edge_json",
        "ROLE_PERMISSIONS",
        "require_user",
        "st",
        "_v2_scope",
        "org_tx",
    ):
        assert hasattr(m, attr), f"app.main missing compat export {attr}"

    def _collect_paths(routes) -> set[str]:
        found: set[str] = set()
        for r in routes:
            if hasattr(r, "path"):
                found.add(r.path)
            elif hasattr(r, "original_router"):
                found.update(_collect_paths(r.original_router.routes))
            elif hasattr(r, "routes"):
                found.update(_collect_paths(r.routes))
        return found

    paths = _collect_paths(m.app.routes)
    for expected in (
        "/healthz",
        "/readyz",
        "/metrics",
        "/api/health",
        "/api/tags",
        "/api/v1/orgs/{org}",
        "/api/v1/edge/enroll",
        "/ws",
        "/ws/v1",
    ):
        assert expected in paths, f"route {expected} missing from app.main:app"
