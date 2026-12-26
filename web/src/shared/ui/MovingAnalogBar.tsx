// ISA-101 Moving Analog Indicator (MAI) — shows a live measured value against
// its normal operating band so operators spot drift in <0.5 s without reading
// raw decimals. Calm neutral grey at rest; matte amber/red only when abnormal.

import { Link } from 'react-router';

export type MaiState = 'normal' | 'warning' | 'critical' | 'stale';

export interface MaiSpec {
  value: number | null | undefined;
  min: number;
  max: number;
  normalMin: number;
  normalMax: number;
  critLow?: number;
  critHigh?: number;
}

export interface MaiResult {
  pct: number | null;
  bandLeftPct: number;
  bandWidthPct: number;
  state: MaiState;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Pure evaluation of a Moving Analog Indicator against its operating band. */
export function evaluateMai(spec: MaiSpec): MaiResult {
  const span = Math.max(spec.max - spec.min, 1e-9);
  const toPct = (v: number) => clamp(((v - spec.min) / span) * 100, 0, 100);
  const bandLeftPct = toPct(spec.normalMin);
  const bandRightPct = toPct(spec.normalMax);
  const bandWidthPct = Math.max(0, bandRightPct - bandLeftPct);

  const v = spec.value;
  if (v == null || Number.isNaN(v)) {
    return { pct: null, bandLeftPct, bandWidthPct, state: 'stale' };
  }

  let state: MaiState = 'normal';
  if ((spec.critLow != null && v <= spec.critLow) || (spec.critHigh != null && v >= spec.critHigh)) {
    state = 'critical';
  } else if (v < spec.normalMin || v > spec.normalMax) {
    state = 'warning';
  }

  return { pct: toPct(v), bandLeftPct, bandWidthPct, state };
}

export interface MovingAnalogBarProps extends MaiSpec {
  label: string;
  tag: string;
  unit: string;
  decimals?: number;
  to?: string;
}

export function MovingAnalogBar({
  label, tag, unit, decimals = 1, to, ...spec
}: MovingAnalogBarProps) {
  const res = evaluateMai(spec);
  const formatted = spec.value != null && !Number.isNaN(spec.value)
    ? spec.value.toFixed(decimals)
    : '—';
  const bandText = `${spec.normalMin}–${spec.normalMax} ${unit}`.trim();

  const inner = (
    <div
      className={`hm-mai is-${res.state}`}
      role="meter"
      aria-label={label}
      aria-valuemin={spec.min}
      aria-valuemax={spec.max}
      aria-valuenow={spec.value != null && !Number.isNaN(spec.value) ? Number(spec.value.toFixed(decimals)) : undefined}
      aria-valuetext={res.state === 'stale' ? `${label}: no live data` : `${formatted} ${unit} (normal ${bandText})`}
      title={`${tag} · normal ${bandText}`}
    >
      <div className="hm-mai-head">
        <span className="hm-mai-label">{label}</span>
        <span className="hm-mai-val num">
          {formatted}
          {unit && <span className="hm-mai-unit">{unit}</span>}
        </span>
      </div>
      <div className="hm-mai-track" aria-hidden="true">
        <span
          className="hm-mai-band"
          style={{ left: `${res.bandLeftPct}%`, width: `${res.bandWidthPct}%` }}
        />
        {res.pct != null && (
          <span
            className="hm-mai-needle"
            style={{ left: `${res.pct}%` }}
          />
        )}
      </div>
      <div className="hm-mai-foot">
        <span className="hm-mai-range num">{bandText}</span>
        {res.state !== 'normal' && (
          <span className="hm-mai-flag">
            {res.state === 'critical' ? '▲ CRIT' : res.state === 'warning' ? '◆ WARN' : '◌ STALE'}
          </span>
        )}
      </div>
    </div>
  );

  return to ? <Link to={to} className="hm-mai-link">{inner}</Link> : inner;
}
