"""Adapters must refuse non-finite / non-numeric write values before touching the PLC."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from edge_bridge.adapters.modbus import ModbusAdapter


class _Client:
    def __init__(self):
        self.writes = []

    def _w(self, *a, **k):
        self.writes.append(a)

        class R:
            def isError(self):
                return False
        return R()

    write_coil = write_register = write_registers = _w


BAD = [float("nan"), float("inf"), float("-inf"), "false", "abc", None]


@pytest.mark.parametrize("value", BAD)
@pytest.mark.parametrize("tag_type,dt", [("coil", "bool"), ("holding_register", "float32")])
def test_modbus_rejects_bad_values(value, tag_type, dt):
    ad = ModbusAdapter("s1", {"tags": {"a.sp": {
        "type": tag_type, "address": 1, "datatype": dt, "writable": True}}})
    c = _Client()
    ad._client_or_none = lambda: c
    res = ad.write("s1.a.sp", value)
    assert not res.ok and res.detail == "invalid_value"
    assert c.writes == []


def test_modbus_still_accepts_good_values():
    ad = ModbusAdapter("s1", {"tags": {"a.sp": {
        "type": "holding_register", "address": 1, "datatype": "float32", "writable": True}}})
    c = _Client()
    ad._client_or_none = lambda: c
    assert ad.write("s1.a.sp", 12.5).ok
    assert len(c.writes) == 1
