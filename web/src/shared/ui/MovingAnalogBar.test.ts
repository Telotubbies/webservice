import { describe, expect, test } from 'bun:test';
import { evaluateMai } from './MovingAnalogBar';

describe('evaluateMai (ISA-101 Moving Analog Indicator)', () => {
  const base = { min: 0, max: 140, normalMin: 20, normalMax: 95, critHigh: 105 };

  test('in-band value is normal and positioned accurately', () => {
    const r = evaluateMai({ ...base, value: 70 });
    expect(r.state).toBe('normal');
    expect(r.pct).toBeCloseTo(50, 2);
    expect(r.bandLeftPct).toBeCloseTo((20 / 140) * 100, 2);
    expect(r.bandWidthPct).toBeCloseTo((75 / 140) * 100, 2);
  });

  test('above normal band but below critical is warning', () => {
    expect(evaluateMai({ ...base, value: 100 }).state).toBe('warning');
  });

  test('at or above critical threshold is critical', () => {
    expect(evaluateMai({ ...base, value: 105 }).state).toBe('critical');
    expect(evaluateMai({ ...base, value: 120 }).state).toBe('critical');
  });

  test('below normal band is warning and below critLow is critical', () => {
    const silo = { min: 0, max: 100, normalMin: 25, normalMax: 90, critLow: 10 };
    expect(evaluateMai({ ...silo, value: 18 }).state).toBe('warning');
    expect(evaluateMai({ ...silo, value: 8 }).state).toBe('critical');
  });

  test('missing or NaN value reports stale with null pointer', () => {
    expect(evaluateMai({ ...base, value: null })).toMatchObject({ state: 'stale', pct: null });
    expect(evaluateMai({ ...base, value: Number.NaN })).toMatchObject({ state: 'stale', pct: null });
  });

  test('out-of-scale values clamp needle to [0, 100]', () => {
    expect(evaluateMai({ ...base, value: 250 }).pct).toBe(100);
    expect(evaluateMai({ ...base, value: -15 }).pct).toBe(0);
  });
});
