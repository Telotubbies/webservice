import { describe, expect, test } from 'bun:test';
import { DEMO_PARTS } from './plantModel';
import { detectParts } from './plantDetect';
import { fitBeltSlices } from '../features/line3d/scene';
import { PLANT_KINDS as kinds } from '../../mock/data/plantKinds';
import { TAGS } from '../../mock/sim';

describe('demo skip hoist', () => {
  const skip = DEMO_PARTS.find((p) => p.label === 'Skip hoist')!;
  test('is a slider whose kind slides, with position + run bound to live tags', () => {
    expect(skip.kind).toBe('slider');
    expect((kinds as unknown as Record<string, { behavior: string }>).slider.behavior).toBe('slide');
    expect(skip.bindings.position).toBe('batch/agg/skip1/position_pct');
    expect(skip.bindings.run).toBe('batch/agg/skip1/moving');
    const tails = TAGS.map((t) => t.tail.replace(/\./g, '/'));
    expect(tails).toContain(skip.bindings.position);
    expect(tails).toContain(skip.bindings.run);
  });
});

describe('demo conveyors & belt detection', () => {
  test('DEMO_PARTS keeps only the 3 real conveyors, bound to live tags, with feeder 2 reversed', () => {
    const conveyors = DEMO_PARTS.filter((p) => p.kind === 'conveyor');
    expect(conveyors.map((c) => c.nodes[0]).sort((a, b) => a - b)).toEqual([2138, 3462, 5447]);
    const tails = TAGS.map((t) => t.tail.replace(/\./g, '/'));
    for (const c of conveyors) {
      expect(tails).toContain(c.bindings.run);
      expect(tails).toContain(c.bindings.speed);
    }
    const feeder2 = conveyors.find((c) => c.nodes[0] === 3462)!;
    expect(feeder2.params?.reverse).toBe(true);
  });

  test('fitBeltSlices recovers inclined belt slope and ignores end-slice spikes', () => {
    const inclined = [0.95, 0.14, 0.28, 0.35, 0.41, 0.48, 0.55, 0.62, 0.68, 1.2];
    const fit = fitBeltSlices(inclined, 1.2);
    expect(fit.y0).toBeCloseTo(0.08, 1);
    expect(fit.y1).toBeCloseTo(0.80, 1);
    const flat = [0.68, 0.65, 0.65, 0.65, 0.65, 0.65, 0.65, 0.65, 0.65, 0.68];
    const flatFit = fitBeltSlices(flat, 0.68);
    expect(flatFit.y0).toBeCloseTo(0.65, 2);
    expect(flatFit.y1).toBeCloseTo(0.65, 2);
  });

  test('detectParts rejects tall narrow guardrails and stacked skirtboards above a belt', () => {
    const nodes = [
      { name: 'root', children: [1, 2, 3], parent: -1 },
      { name: 'rail', children: [4], parent: 0 },
      { name: 'belt', children: [5], parent: 0 },
      { name: 'skirt', children: [6], parent: 0 },
      { name: 'm1', children: [], parent: 1 },
      { name: 'm2', children: [], parent: 2 },
      { name: 'm3', children: [], parent: 3 },
    ];
    const boxes: Record<number, { min: [number, number, number]; max: [number, number, number] }> = {
      0: { min: [-10, 0, -10], max: [10, 5, 10] },
      1: { min: [1.3, 0, -12.8], max: [1.49, 0.89, -7.26] },        // guardrail (0.19 x 0.89 x 5.54)
      2: { min: [-8.57, 0.23, -16.5], max: [-7.92, 0.68, -10.23] }, // real belt
      3: { min: [-8.59, 0.61, -16.2], max: [-7.87, 0.92, -10.57] }, // skirtboard directly above belt
    };
    const found = detectParts({ nodes, roots: [0], nodeBox: (i) => boxes[i] ?? null, footprint: 22 });
    const belts = found.filter((c) => c.kind === 'conveyor');
    expect(belts).toHaveLength(1);
    expect(belts[0].nodes).toEqual([2]);
  });
});
