// Pure state model for the n8n-grade interactive OT/IT network topology editor.
// Supports dragging nodes, port-to-port wiring, adding/editing/deleting nodes,
// snap-to-grid, auto Purdue L0-L4 layout, and per-site persistence.

export type PurdueTier = 'L4' | 'L3' | 'L2' | 'L1';
export type NodeKind =
  | 'cloud'
  | 'erp'
  | 'mcp'
  | 'broker'
  | 'tunnel'
  | 'gateway'
  | 'vision'
  | 'plc'
  | 'equipment'
  | 'camera';

export type NodeHealth = 'online' | 'warning' | 'critical' | 'offline' | 'idle';

export interface TopoNode {
  id: string;
  tier: PurdueTier;
  kind: NodeKind;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  protocol: string;
  endpoint: string;
  pollMs: number;
  latencyMs: number;
  throughput: string;
  signals: number;
  liveSignals: number;
  alarms: number;
  health: NodeHealth;
  secure: boolean;
  notes?: string;
  /** Optional deep-link back to live console pages */
  href?: string;
  /** True for user-created nodes (not derived from live devices/tags) */
  custom?: boolean;
}

export interface TopoEdge {
  id: string;
  from: string;
  to: string;
  protocol: string;
  latencyMs: number;
  active: boolean;
  degraded?: boolean;
  custom?: boolean;
}

export interface TopoGraph {
  nodes: TopoNode[];
  edges: TopoEdge[];
}

export interface NodeTemplate {
  kind: NodeKind;
  tier: PurdueTier;
  label: string;
  labelTh: string;
  protocol: string;
  endpoint: string;
  pollMs: number;
  secure: boolean;
}

export const NODE_TEMPLATES: readonly NodeTemplate[] = [
  { kind: 'gateway', tier: 'L2', label: 'Modbus TCP Gateway', labelTh: 'เกตเวย์ Modbus TCP', protocol: 'MODBUS TCP', endpoint: '192.168.10.20:502', pollMs: 500, secure: true },
  { kind: 'gateway', tier: 'L2', label: 'Siemens S7 Gateway', labelTh: 'เกตเวย์ Siemens S7', protocol: 'S7COMM', endpoint: '192.168.10.30:102', pollMs: 500, secure: true },
  { kind: 'gateway', tier: 'L2', label: 'OPC UA Collector', labelTh: 'ตัวเก็บค่า OPC UA', protocol: 'OPC UA', endpoint: 'opc.tcp://192.168.10.40:4840', pollMs: 1000, secure: true },
  { kind: 'vision', tier: 'L2', label: 'Vision AI Edge Node', labelTh: 'โหนด Vision AI Edge', protocol: 'ONNX · RTSP', endpoint: '192.168.10.55:8554', pollMs: 50, secure: true },
  { kind: 'plc', tier: 'L1', label: 'PLC Controller', labelTh: 'ตู้ควบคุม PLC', protocol: 'MODBUS / S7', endpoint: '192.168.20.10:502', pollMs: 250, secure: false },
  { kind: 'camera', tier: 'L1', label: 'IP CCTV Camera', labelTh: 'กล้อง CCTV อุตสาหกรรม', protocol: 'RTSP / H.264', endpoint: 'rtsp://192.168.20.80/stream1', pollMs: 50, secure: false },
  { kind: 'broker', tier: 'L3', label: 'Site MQTT Broker', labelTh: 'MQTT Broker หน้างาน', protocol: 'MQTT · TLS 1.3', endpoint: 'mqtts://broker.plant.local:8883', pollMs: 100, secure: true },
  { kind: 'tunnel', tier: 'L3', label: 'Cloudflare WSS Tunnel', labelTh: 'ท่อเชื่อมต่อ WSS :443', protocol: 'HTTPS / WSS', endpoint: 'wss://edge.vissointan.io:443', pollMs: 100, secure: true },
  { kind: 'erp', tier: 'L4', label: 'Odoo / ERP Sync', labelTh: 'เชื่อมต่อ ERP / Odoo', protocol: 'REST · HTTPS', endpoint: 'https://erp.company.local/api', pollMs: 60000, secure: true },
  { kind: 'mcp', tier: 'L4', label: 'AI MCP Client', labelTh: 'เชื่อมต่อ AI MCP', protocol: 'JSON-RPC stdio', endpoint: 'mcp://vissointan-factory', pollMs: 1000, secure: true },
];

export const NODE_W = 248;
export const NODE_H = 104;
export const GRID_SIZE = 20;

export function snap(n: number, enabled: boolean): number {
  return enabled ? Math.round(n / GRID_SIZE) * GRID_SIZE : Math.round(n);
}

/** Purdue column X anchors for clean L4 → L3 → L2 → L1 auto-layout (102px channel gap). */
export const TIER_X: Record<PurdueTier, number> = {
  L4: 40,
  L3: 390,
  L2: 740,
  L1: 1090,
};

export function autoLayout(nodes: TopoNode[]): TopoNode[] {
  const byTier: Record<PurdueTier, TopoNode[]> = { L4: [], L3: [], L2: [], L1: [] };
  for (const n of nodes) byTier[n.tier].push(n);
  const out = new Map<string, { x: number; y: number }>();
  const maxRows = Math.max(1, byTier.L4.length, byTier.L3.length, byTier.L2.length, byTier.L1.length);
  // Keep L4/L3/L2 centered in the prime upper viewport (~640px) rather than sunk below a giant top gap.
  const anchorSpan = Math.min(640, Math.max(420, maxRows * 116));
  for (const tier of ['L4', 'L3', 'L2', 'L1'] as PurdueTier[]) {
    const list = byTier[tier];
    const step = list.length >= 5 ? 116 : 136;
    const blockH = Math.max(0, (list.length - 1) * step + NODE_H);
    const startY = list.length >= 5
      ? 80
      : Math.max(80, Math.round(80 + (anchorSpan - blockH) / 2));
    list.forEach((n, idx) => {
      out.set(n.id, { x: TIER_X[tier], y: snap(startY + idx * step, true) });
    });
  }
  return nodes.map((n) => ({ ...n, ...(out.get(n.id) ?? {}) }));
}

export function addEdgeSafe(edges: TopoEdge[], from: string, to: string, protocol = 'MQTT / TCP'): TopoEdge[] {
  if (!from || !to || from === to) return edges;
  if (edges.some((e) => e.from === from && e.to === to)) return edges;
  return [
    ...edges,
    {
      id: `e-${from}-${to}-${Date.now().toString(36)}`,
      from,
      to,
      protocol,
      latencyMs: 6,
      active: true,
      custom: true,
    },
  ];
}

export function createNodeFromTemplate(tpl: NodeTemplate, existingCount: number): TopoNode {
  const id = `n-${tpl.kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  return {
    id,
    tier: tpl.tier,
    kind: tpl.kind,
    title: `${tpl.label} ${existingCount + 1}`,
    subtitle: `${tpl.tier} · Custom node`,
    x: TIER_X[tpl.tier] + (existingCount % 3) * 20,
    y: 80 + (existingCount % 5) * 124,
    protocol: tpl.protocol,
    endpoint: tpl.endpoint,
    pollMs: tpl.pollMs,
    latencyMs: tpl.tier === 'L1' ? 4 : tpl.tier === 'L2' ? 9 : 18,
    throughput: tpl.tier === 'L1' ? '24 msg/s' : '64 msg/s',
    signals: tpl.tier === 'L1' ? 8 : 0,
    liveSignals: tpl.tier === 'L1' ? 8 : 0,
    alarms: 0,
    health: 'online',
    secure: tpl.secure,
    custom: true,
  };
}

export interface PersistedTopoOverlay {
  positions: Record<string, { x: number; y: number }>;
  overrides: Record<string, Partial<TopoNode>>;
  customNodes: TopoNode[];
  customEdges: TopoEdge[];
  deletedEdgeIds: string[];
}

const EMPTY_OVERLAY: PersistedTopoOverlay = {
  positions: {},
  overrides: {},
  customNodes: [],
  customEdges: [],
  deletedEdgeIds: [],
};

const STORE_KEY = (siteId: string) => `wds.topo.v2:${siteId || 'default'}`;

export function loadTopoOverlay(siteId: string, storage: Pick<Storage, 'getItem'> = globalThis.localStorage): PersistedTopoOverlay {
  try {
    const raw = storage?.getItem(STORE_KEY(siteId));
    if (!raw) return EMPTY_OVERLAY;
    const p = JSON.parse(raw) as Partial<PersistedTopoOverlay>;
    return {
      positions: p.positions && typeof p.positions === 'object' ? p.positions : {},
      overrides: p.overrides && typeof p.overrides === 'object' ? p.overrides : {},
      customNodes: Array.isArray(p.customNodes) ? p.customNodes : [],
      customEdges: Array.isArray(p.customEdges) ? p.customEdges : [],
      deletedEdgeIds: Array.isArray(p.deletedEdgeIds) ? p.deletedEdgeIds : [],
    };
  } catch {
    return EMPTY_OVERLAY;
  }
}

export function saveTopoOverlay(siteId: string, overlay: PersistedTopoOverlay, storage: Pick<Storage, 'setItem'> = globalThis.localStorage): void {
  try {
    storage?.setItem(STORE_KEY(siteId), JSON.stringify(overlay));
  } catch {
    /* ignore storage quota/private errors */
  }
}

/** Merge live derived base topology with user edits (positions, overrides, custom nodes/edges). */
export function mergeTopoGraph(base: TopoGraph, overlay: PersistedTopoOverlay): TopoGraph {
  const deleted = new Set(overlay.deletedEdgeIds);
  const nodes: TopoNode[] = [
    ...base.nodes.map((n) => ({
      ...n,
      ...(overlay.overrides[n.id] ?? {}),
      ...(overlay.positions[n.id] ?? {}),
    })),
    ...overlay.customNodes.map((n) => ({
      ...n,
      ...(overlay.overrides[n.id] ?? {}),
      ...(overlay.positions[n.id] ?? {}),
    })),
  ];
  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges: TopoEdge[] = [
    ...base.edges.filter((e) => !deleted.has(e.id) && nodeIds.has(e.from) && nodeIds.has(e.to)),
    ...overlay.customEdges.filter((e) => !deleted.has(e.id) && nodeIds.has(e.from) && nodeIds.has(e.to)),
  ];
  return { nodes, edges };
}
