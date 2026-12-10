"""Contract tests for backported input-validation and security hardening."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.datasources.routes import ReadNodesIn  # noqa: E402


def test_read_nodes_in_bounds():
    assert ReadNodesIn(node_ids=["ns=2;s=Temp"]).node_ids == ["ns=2;s=Temp"]
    assert len(ReadNodesIn(node_ids=["x" * 512]).node_ids[0]) == 512
    for bad in ([], [""], ["x" * 513], [f"n{i}" for i in range(51)]):
        with pytest.raises(ValidationError):
            ReadNodesIn(node_ids=bad)
