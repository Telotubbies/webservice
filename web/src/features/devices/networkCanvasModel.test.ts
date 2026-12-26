import { describe, expect, test } from 'bun:test';
import {
  addEdgeSafe, autoLayout, createNodeFromTemplate, loadTopoOverlay, mergeTopoGraph, NODE_TEMPLATES, saveTopoOverlay, snap,
  type TopoGraph,
} from './networkCanvasModel';

describe('networkCanvasModel (n8n-grade topology editor)', () => {
  test('snap aligns coordinates to 20px grid when enabled', () => {
    expect(snap(33, true)).toBe(40);
    expect(snap(33, false)).toBe(33);
  });

  test('addEdgeSafe prevents self-loops and duplicate links', () => {
    let edges = addEdgeSafe([], 'a', 'a');
    expect(edges).toHaveLength(0);
    edges = addEdgeSafe(edges, 'a', 'b', 'MODBUS');
    expect(edges).toHaveLength(1);
    edges = addEdgeSafe(edges, 'a', 'b', 'MODBUS');
    expect(edges).toHaveLength(1);
  });

  test('autoLayout positions nodes neatly into L4..L1 columns', () => {
    const n1 = createNodeFromTemplate(NODE_TEMPLATES[0], 0);
    const n2 = createNodeFromTemplate(NODE_TEMPLATES[9], 1);
    const laid = autoLayout([n1, n2]);
    const l4 = laid.find((n) => n.tier === 'L4')!;
    const l2 = laid.find((n) => n.tier === 'L2')!;
    expect(l4.x).toBeLessThan(l2.x);
  });

  test('mergeTopoGraph overlays dragged positions, custom nodes, and deleted edges', () => {
    const nA = createNodeFromTemplate(NODE_TEMPLATES[6], 0);
    const nB = createNodeFromTemplate(NODE_TEMPLATES[0], 1);
    const custom = createNodeFromTemplate(NODE_TEMPLATES[5], 2);
    const base: TopoGraph = {
      nodes: [nA, nB],
      edges: [{ id: 'e1', from: nA.id, to: nB.id, protocol: 'MQTT', latencyMs: 5, active: true }],
    };
    const merged = mergeTopoGraph(base, {
      positions: { [nA.id]: { x: 200, y: 180 } },
      overrides: { [nB.id]: { title: 'Renamed PLC GW' } },
      customNodes: [custom],
      customEdges: [{ id: 'ec1', from: nB.id, to: custom.id, protocol: 'RTSP', latencyMs: 8, active: true, custom: true }],
      deletedEdgeIds: ['e1'],
    });
    expect(merged.nodes).toHaveLength(3);
    expect(merged.nodes.find((n) => n.id === nA.id)).toMatchObject({ x: 200, y: 180 });
    expect(merged.nodes.find((n) => n.id === nB.id)?.title).toBe('Renamed PLC GW');
    expect(merged.edges.map((e) => e.id)).toEqual(['ec1']);
  });

  test('saveTopoOverlay and loadTopoOverlay round-trip cleanly', () => {
    const map = new Map<string, string>();
    const st = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    saveTopoOverlay('site1', { positions: { a: { x: 40, y: 80 } }, overrides: {}, customNodes: [], customEdges: [], deletedEdgeIds: ['e0'] }, st);
    expect(loadTopoOverlay('site1', st)).toMatchObject({ positions: { a: { x: 40, y: 80 } }, deletedEdgeIds: ['e0'] });
  });
});
