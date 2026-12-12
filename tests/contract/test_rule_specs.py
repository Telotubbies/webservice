"""Seeded alarm rule specs (backend/alarm_rules.yaml): deadband is carried through."""

from app.ops.seed import load_rule_specs


def test_rule_specs_carry_deadband_and_default_to_zero(tmp_path):
    cfg = tmp_path / "rules.yaml"
    cfg.write_text(
        "rules:\n"
        "  - {name: a, tag: plant1.x.y, condition: 'value > 80', severity: critical, deadband: 2}\n"
        "  - {name: b, tag: plant1.x.z, condition: 'value < 5', severity: warning}\n",
        encoding="utf-8")
    a, b = load_rule_specs(str(cfg))
    assert (a["kind"], a["threshold"], a["deadband"]) == ("hi", 80.0, 2.0)
    assert b["deadband"] == 0.0


def test_shipped_overtemp_rule_has_a_deadband():
    # deadband 0 made the acked overtemp alarm clear and re-raise on sensor noise
    rule = next(r for r in load_rule_specs() if r["name"] == "conv1_overtemp")
    assert rule["deadband"] > 0
