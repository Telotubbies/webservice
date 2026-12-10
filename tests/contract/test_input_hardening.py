"""Contract tests for backported input-validation and security hardening."""

from __future__ import annotations

import asyncio
import math
import sys
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.api import alarm_rules  # noqa: E402
from app.datasources.routes import ReadNodesIn  # noqa: E402


def test_read_nodes_in_bounds():
    assert ReadNodesIn(node_ids=["ns=2;s=Temp"]).node_ids == ["ns=2;s=Temp"]
    assert len(ReadNodesIn(node_ids=["x" * 512]).node_ids[0]) == 512
    for bad in ([], [""], ["x" * 513], [f"n{i}" for i in range(51)]):
        with pytest.raises(ValidationError):
            ReadNodesIn(node_ids=bad)


def test_alarm_rule_rejects_non_finite_floats():
    for bad in (math.nan, math.inf, -math.inf):
        with pytest.raises(HTTPException) as exc:
            alarm_rules._validate_rule("hi", bad, None, "warning", 0.0)
        assert exc.value.status_code == 400
        with pytest.raises(HTTPException) as exc:
            alarm_rules._validate_rule("hi", 10.0, None, "warning", bad)
        assert exc.value.status_code == 400
        with pytest.raises(ValidationError):
            alarm_rules.BacktestIn(tag_id="t", kind="hi", threshold=bad)
        with pytest.raises(ValidationError):
            alarm_rules.BacktestIn(tag_id="t", kind="hi", threshold=1.0, deadband=bad)


def test_alarm_rule_require_human_and_row_lock():
    alarm_rules._require_human(SimpleNamespace(user_id=uuid4(), kind="user"))
    for bad in (SimpleNamespace(user_id=None, kind="user"),
                SimpleNamespace(user_id=uuid4(), kind="apikey")):
        with pytest.raises(HTTPException) as exc:
            alarm_rules._require_human(bad)
        assert exc.value.status_code == 403

    seen: list[str] = []

    class _FakeTC:
        async def fetchrow(self, sql, *args):
            seen.append(sql)
            return {"id": args[0]}

    asyncio.run(alarm_rules._rule_or_404(_FakeTC(), str(uuid4()), uuid4(), lock=True))
    assert seen and "FOR UPDATE" in seen[0]


def test_alarm_rule_patch_rejects_explicit_null(monkeypatch):
    monkeypatch.setattr(alarm_rules, "_v2_scope", lambda *_a, **_k: (uuid4(), uuid4()))

    async def _noop(*_a, **_k):
        return None

    monkeypatch.setattr(alarm_rules, "_mutation_gate", _noop)
    body = alarm_rules.AlarmRulePatch.model_validate({"name": None})
    with pytest.raises(HTTPException) as exc:
        asyncio.run(alarm_rules.v2_patch_alarm_rule(
            "o", "s", str(uuid4()), body, SimpleNamespace(), SimpleNamespace(user_id=uuid4(), kind="user")))
    assert exc.value.status_code == 400
    assert "null field" in exc.value.detail
