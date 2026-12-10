"""Process role selection and capability helpers (all | api | worker | scheduler).

Default is ``all`` when ``WDS_PROCESS_ROLE`` is unset or empty so local dev,
existing tests, and single-container compose keep working identically.
"""

from __future__ import annotations

import os
from typing import Literal

ProcessRole = Literal["all", "api", "worker", "scheduler"]
TaskRole = Literal["api", "worker", "scheduler"]

ROLE_ENV_VAR = "WDS_PROCESS_ROLE"
VALID_ROLES: tuple[ProcessRole, ...] = ("all", "api", "worker", "scheduler")
TASK_ROLES: tuple[TaskRole, ...] = ("api", "worker", "scheduler")


def resolve_role(value: str | None = None) -> ProcessRole:
    """Resolve and validate the process role from an explicit value or env."""
    raw = os.environ.get(ROLE_ENV_VAR, "all") if value is None else value
    normalized = raw.strip().lower()
    if not normalized:
        return "all"
    if normalized not in VALID_ROLES:
        allowed = ", ".join(VALID_ROLES)
        raise ValueError(
            f"invalid {ROLE_ENV_VAR}={raw!r}; expected one of: {allowed}"
        )
    return normalized  # type: ignore[return-value]


def role_includes(active: ProcessRole, target: TaskRole) -> bool:
    """True when ``active`` should run tasks belonging to ``target``."""
    return active == "all" or active == target


def needs_mqtt(role: ProcessRole) -> bool:
    """API publishes commands/cred pushes & reports broker health; worker ingests."""
    return role in ("all", "api", "worker")


def needs_dynsec(role: ProcessRole) -> bool:
    """API provisions/rotates/disables edges; worker runs the reconciler."""
    return role in ("all", "api", "worker")


def runs_reconcile_on_boot(role: ProcessRole) -> bool:
    """Only worker (or all) runs initial dynsec reconciliation and command sweep."""
    return role in ("all", "worker")


def runs_partitions_on_boot(role: ProcessRole) -> bool:
    """Ensure tag_history monthly partitions before ingest or rollup loops start."""
    return role in ("all", "worker", "scheduler")
