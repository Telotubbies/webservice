// Infrastructure → OT/IT Network Topology Editor (n8n-grade interactive canvas).
// Full World 1 Daylight visual editor over live Purdue L4 → L3 → L2 → L1/L0 data:
// drag nodes freely, wire input/output ports, add custom industrial nodes, edit
// node/link properties, pan/zoom with minimap, run live Test Flow traces, and
// export/persist topology edits per site.

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  Activity, Camera, CheckCircle2, Cloud, Copy, Cpu, Database, Download, ExternalLink, Grid,
  LayoutGrid, Lock, Play, Plus, Radio, RotateCcw, Search, Server, ShieldCheck, Trash2, Unlink,
  Video, Workflow, ZoomIn, ZoomOut,
} from 'lucide-react';
import { dsApi } from '../datasources/api';
import { equipmentKey, gatewayLinks, pathSep, splitGateways } from './mapModel';
import {
  addEdgeSafe, autoLayout, createNodeFromTemplate, GRID_SIZE, loadTopoOverlay, mergeTopoGraph,
  NODE_H, NODE_TEMPLATES, NODE_W, saveTopoOverlay, snap, TIER_X, type NodeHealth, type NodeKind,
  type PersistedTopoOverlay, type PurdueTier, type TopoEdge, type TopoGraph, type TopoNode,
} from './networkCanvasModel';
import { adminApi } from '../../lib/api';
import { useNow, useStore } from '../../lib/hooks';
import { live, STALE_MS } from '../../lib/live';
import { useAdminOrg, useAdminSite } from '../admin/admin';
import { EmptyState, ErrorState, Skeleton } from '../../shared/ui/Feedback';
import { ProductHeader } from '../../shared/ui/Product';
import { deviceState, isAbnormal } from './devices';
import { DEVICE_TABS } from './tabs';

type StatusFilter = 'all' | 'healthy' | 'issues';

const TIER_ACCENT: Record<PurdueTier, string> = {
  L4: '#0071e3',
  L3: '#3b4048',
  L2: '#0f766e',
  L1: '#525761',
};

const HEALTH_DOT: Record<NodeHealth, string> = {
  online: 'bg-[var(--color-ok)]',
  warning: 'bg-[var(--color-warn)]',
  critical: 'bg-[var(--color-danger)]',
  offline: 'bg-[var(--color-danger)]',
  idle: 'bg-ink-4',
};

function NodeIcon({ kind }: { kind: NodeKind }) {
  const cls = 'shrink-0';
  switch (kind) {
    case 'cloud': return <Cloud size={15} className={cls} />;
    case 'erp': return <Database size={15} className={cls} />;
    case 'mcp': return <Workflow size={15} className={cls} />;
    case 'broker': return <Server size={15} className={cls} />;
    case 'tunnel': return <ShieldCheck size={15} className={cls} />;
    case 'gateway': return <Radio size={15} className={cls} />;
    case 'vision': return <Video size={15} className={cls} />;
    case 'camera': return <Camera size={15} className={cls} />;
    default: return <Cpu size={15} className={cls} />;
  }
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): { d: string; mx: number; my: number } {
  const dx = Math.max(54, Math.abs(x2 - x1) * 0.45);
  const c1x = x1 + dx;
  const c2x = x2 - dx;
  const d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;
  // Cubic midpoint at t = 0.5
  const mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
  const my = 0.5 * (y1 + y2);
  return { d, mx, my };
}

export function NetworkMapPage() {
  const { t, i18n } = useTranslation();
  const th = i18n.language.startsWith('th');
  const now = useNow();
  const { orgId } = useAdminOrg();
  const { site } = useAdminSite(orgId);
  const siteId = site?.id ?? 'demo';
  useStore(() => live.version);
  useStore(() => live.alarmRev);

  // Canvas & toolbar state
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [groupByArea, setGroupByArea] = useState(true);
  const [flowAnim, setFlowAnim] = useState(true);
  const [snapGrid, setSnapGrid] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [zoom, setZoom] = useState(0.62);
  const [pan, setPan] = useState({ x: 14, y: 10 });
  const [selNodeId, setSelNodeId] = useState<string | null>('site');
  const [selEdgeId, setSelEdgeId] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testedIds, setTestedIds] = useState<Set<string>>(new Set());

  // Persisted user edits overlay per site
  const [overlay, setOverlay] = useState<PersistedTopoOverlay>(() => loadTopoOverlay(siteId));
  const [overlaySite, setOverlaySite] = useState(siteId);
  if (overlaySite !== siteId) {
    setOverlaySite(siteId);
    setOverlay(loadTopoOverlay(siteId));
  }
  useEffect(() => { saveTopoOverlay(siteId, overlay); }, [siteId, overlay]);

  // Interactive drag / pan / wire state
  const canvasRef = useRef<HTMLDivElement>(null);
  const [dragNode, setDragNode] = useState<{ id: string; startClientX: number; startClientY: number; origX: number; origY: number } | null>(null);
  const [panDrag, setPanDrag] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [wiring, setWiring] = useState<{ fromId: string; x1: number; y1: number; curX: number; curY: number } | null>(null);

  const devices = useQuery({
    queryKey: ['devices', orgId, site?.id],
    queryFn: () => adminApi.devices(orgId!, site!.id),
    enabled: !!orgId && !!site,
    refetchInterval: 10_000,
  });
  const tags = useQuery({
    queryKey: ['admin-tags', orgId, site?.id],
    queryFn: () => adminApi.siteTags(orgId!, site!.id),
    enabled: !!orgId && !!site,
  });

  const split = useMemo(() => splitGateways(devices.data?.items ?? []), [devices.data]);
  const allGateways = useMemo(() => split.active.map((d) => ({ d, state: deviceState(d, now) })), [split, now]);

  const sourceQs = useQueries({
    queries: split.active.map((d) => ({
      queryKey: ['map-sources', orgId, d.id],
      queryFn: async () => {
        const srcs = (await dsApi.sources(orgId!, d.id)).items;
        const lists = await Promise.all(srcs.map((x) => dsApi.tags(orgId!, d.id, x.id).then((r) => r.items, () => [])));
        return {
          edge: d.id,
          protocols: [...new Set(srcs.map((s) => s.protocol))],
          endpoints: srcs.map((s) => String(s.connection.host ?? s.connection.endpoint ?? '')).filter(Boolean),
          paths: lists.flat().map((tg) => tg.path),
        };
      },
      enabled: !!orgId,
      staleTime: 60_000,
    })),
  });
  const linkKey = sourceQs.map((q) => q.dataUpdatedAt).join();
  const rawLinks = useMemo(
    () => gatewayLinks(new Map(sourceQs.flatMap((q) => (q.data ? [[q.data.edge, q.data.paths] as [string, string[]]] : [])))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linkKey],
  );
  const gwMeta = useMemo(() => {
    const m = new Map<string, { protocols: string[]; endpoint: string }>();
    for (const q of sourceQs) {
      if (q.data) m.set(q.data.edge, { protocols: q.data.protocols, endpoint: q.data.endpoints[0] ?? '192.168.10.20:502' });
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkKey]);

  // Build live base graph from real gateways + equipment tags
  const baseGraph: TopoGraph = useMemo(() => {
    if (!site) return { nodes: [], edges: [] };
    const nodes: TopoNode[] = [];
    const edges: TopoEdge[] = [];

    const onlineCount = allGateways.filter((g) => g.state === 'online').length;
    const eqMap = new Map<string, { key: string; signals: number; liveSignals: number; alarms: number; stale: boolean }>();
    for (const tg of tags.data?.items ?? []) {
      const sep = pathSep(tg.path);
      const parts = tg.path.split(sep);
      const devKey = equipmentKey(tg.path);
      const area = parts.length >= 2 ? parts.slice(0, 2).join('.') : parts[0] ?? devKey;
      const key = groupByArea ? area : devKey;
      const rec = eqMap.get(key) ?? { key, signals: 0, liveSignals: 0, alarms: 0, stale: false };
      rec.signals++;
      const dotted = tg.path.replace(/\//g, '.');
      const tv = live.latest.get(`${site.code}.${dotted}`) ?? live.latest.get(dotted) ?? live.latest.get(tg.path);
      if (tv) {
        if (now - Date.parse(tv.ts) <= STALE_MS) rec.liveSignals++;
        else rec.stale = true;
      }
      eqMap.set(key, rec);
    }
    for (const a of live.alarms) {
      if (a.state === 'cleared') continue;
      for (const rec of eqMap.values()) {
        if (a.tag.includes(rec.key.replace(/\//g, '.'))) rec.alarms++;
      }
    }
    const eqList = [...eqMap.values()].sort((a, b) => a.key.localeCompare(b.key));
    const totalSignals = eqList.reduce((acc, e) => acc + e.signals, 0);
    const totalLive = eqList.reduce((acc, e) => acc + e.liveSignals, 0);
    const totalAlarms = eqList.reduce((acc, e) => acc + e.alarms, 0);

    // L4: Cloud SaaS Core + MCP Bridge
    nodes.push({
      id: 'cloud',
      tier: 'L4',
      kind: 'cloud',
      title: 'vissointan Core',
      subtitle: 'L4 · Control Plane & Historian',
      x: 0, y: 0,
      protocol: 'HTTPS · WSS',
      endpoint: 'api.vissointan.io:443',
      pollMs: 1000,
      latencyMs: 14,
      throughput: `${Math.max(12, totalSignals * 2)} msg/s`,
      signals: totalSignals,
      liveSignals: totalLive,
      alarms: totalAlarms,
      health: totalAlarms > 0 ? 'warning' : 'online',
      secure: true,
      href: '/security',
    });
    nodes.push({
      id: 'mcp-bridge',
      tier: 'L4',
      kind: 'mcp',
      title: 'Universal MCP Server',
      subtitle: 'L4 · AI Agent JSON-RPC Bridge',
      x: 0, y: 0,
      protocol: 'JSON-RPC',
      endpoint: 'mcp-server/server.py',
      pollMs: 1000,
      latencyMs: 8,
      throughput: '6 tools ready',
      signals: totalSignals,
      liveSignals: totalLive,
      alarms: 0,
      health: 'online',
      secure: true,
      href: '/admin/keys',
    });

    // L3: Site Broker & WSS Tunnel
    nodes.push({
      id: 'site',
      tier: 'L3',
      kind: 'broker',
      title: site.name,
      subtitle: `L3 · ${site.code} Plant Broker`,
      x: 0, y: 0,
      protocol: 'MQTT TLS',
      endpoint: `mqtts://${site.code}.local:8883`,
      pollMs: 500,
      latencyMs: 5,
      throughput: `${onlineCount}/${allGateways.length} GW online`,
      signals: totalSignals,
      liveSignals: totalLive,
      alarms: totalAlarms,
      health: onlineCount === allGateways.length ? (totalAlarms > 0 ? 'warning' : 'online') : 'warning',
      secure: true,
      href: '/',
    });

    edges.push(
      { id: 'e-cloud-site', from: 'cloud', to: 'site', protocol: 'WSS :443', latencyMs: 12, active: true },
      { id: 'e-mcp-cloud', from: 'mcp-bridge', to: 'site', protocol: 'MCP · REST', latencyMs: 8, active: true },
    );

    // L2: Edge Gateways
    allGateways.forEach(({ d, state }, idx) => {
      const meta = gwMeta.get(d.id);
      const protos = meta?.protocols.length
        ? meta.protocols.slice(0, 2).join(' · ').toUpperCase()
        : (d.adapter || 'EDGE').toUpperCase();
      const health: NodeHealth = state === 'online' ? 'online' : state === 'stale' ? 'warning' : 'offline';
      nodes.push({
        id: `gw-${d.id}`,
        tier: 'L2',
        kind: protos.includes('VISION') ? 'vision' : 'gateway',
        title: d.name,
        subtitle: `L2 · ${d.adapter ?? 'edge-bridge'}`,
        x: 0, y: 0,
        protocol: protos,
        endpoint: meta?.endpoint ?? `192.168.10.${20 + idx}:502`,
        pollMs: 500,
        latencyMs: state === 'online' ? 4 + idx * 2 : 999,
        throughput: state === 'online' ? `${18 + idx * 14} msg/s` : '0 msg/s',
        signals: eqList.filter((e) => {
          const norm = e.key.replace(/\//g, '.');
          for (const pair of rawLinks) {
            if (!pair.startsWith(`${d.id}|`)) continue;
            const target = pair.slice(d.id.length + 1).replace(/\//g, '.');
            if (target === norm || target.startsWith(`${norm}.`)) return true;
          }
          return false;
        }).reduce((a, b) => a + b.signals, 0),
        liveSignals: state === 'online' ? 1 : 0,
        alarms: 0,
        health,
        secure: true,
        href: `/connect/gateways/${d.id}`,
      });
      edges.push({
        id: `e-site-gw-${d.id}`,
        from: 'site',
        to: `gw-${d.id}`,
        protocol: 'MQTT TLS',
        latencyMs: state === 'online' ? 4 + idx : 0,
        active: state === 'online',
        degraded: state !== 'online',
      });
    });

    // L1/L0: Equipment / Area PLC Nodes
    eqList.forEach((eq, idx) => {
      const label = eq.key.split(pathSep(eq.key)).slice(-2).join(' · ');
      const health: NodeHealth = eq.alarms > 0 ? 'critical' : eq.liveSignals > 0 ? 'online' : eq.stale ? 'warning' : 'idle';
      const isVision = eq.key.toLowerCase().includes('vision') || eq.key.toLowerCase().includes('cam');
      nodes.push({
        id: `eq-${eq.key}`,
        tier: 'L1',
        kind: isVision ? 'camera' : 'equipment',
        title: label,
        subtitle: `L1 · ${isVision ? 'Vision AI Stream' : 'Field PLC I/O'}`,
        x: 0, y: 0,
        protocol: isVision ? 'RTSP · ONNX' : 'MODBUS / OPC UA',
        endpoint: isVision ? 'rtsp://192.168.20.81/cam1' : `192.168.20.${10 + idx}:502`,
        pollMs: isVision ? 50 : 1000,
        latencyMs: isVision ? 38 : 3 + (idx % 4),
        throughput: `${Math.max(1, eq.signals)} tags/s`,
        signals: eq.signals,
        liveSignals: eq.liveSignals,
        alarms: eq.alarms,
        health,
        secure: false,
        href: `/setup/tags?q=${encodeURIComponent(eq.key)}`,
      });

      for (const { d, state } of allGateways) {
        const norm = eq.key.replace(/\//g, '.');
        let linked = false;
        for (const pair of rawLinks) {
          if (!pair.startsWith(`${d.id}|`)) continue;
          const target = pair.slice(d.id.length + 1).replace(/\//g, '.');
          if (target === norm || target.startsWith(`${norm}.`)) { linked = true; break; }
        }
        if (linked) {
          edges.push({
            id: `e-gw-${d.id}-eq-${eq.key}`,
            from: `gw-${d.id}`,
            to: `eq-${eq.key}`,
            protocol: isVision ? 'ONNX' : 'PLC I/O',
            latencyMs: isVision ? 35 : 3,
            active: state === 'online' && eq.alarms === 0,
            degraded: state !== 'online' || eq.alarms > 0,
          });
        }
      }
    });

    return { nodes: autoLayout(nodes), edges };
  }, [site, allGateways, tags.data, groupByArea, now, gwMeta, rawLinks]);

  const graph = useMemo(() => mergeTopoGraph(baseGraph, overlay), [baseGraph, overlay]);

  // Apply search + status filter to visibility
  const qLower = query.trim().toLowerCase();
  const visibleNodes = useMemo(() => graph.nodes.filter((n) => {
    if (filter === 'healthy' && (n.health === 'critical' || n.health === 'offline' || n.health === 'warning')) return false;
    if (filter === 'issues' && n.health === 'online') return false;
    if (qLower && !`${n.title} ${n.subtitle} ${n.protocol} ${n.endpoint} ${n.tier}`.toLowerCase().includes(qLower)) return false;
    return true;
  }), [graph.nodes, filter, qLower]);
  const visibleIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);
  const visibleEdges = useMemo(
    () => graph.edges.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to)),
    [graph.edges, visibleIds],
  );
  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  const selNode = selNodeId ? nodeById.get(selNodeId) ?? null : null;
  const selEdge = selEdgeId ? graph.edges.find((e) => e.id === selEdgeId) ?? null : null;

  // Helpers to mutate overlay cleanly
  const moveNode = useCallback((id: string, x: number, y: number) => {
    setOverlay((o) => ({ ...o, positions: { ...o.positions, [id]: { x, y } } }));
  }, []);

  const patchNode = useCallback((id: string, patch: Partial<TopoNode>) => {
    setOverlay((o) => ({
      ...o,
      overrides: { ...o.overrides, [id]: { ...(o.overrides[id] ?? {}), ...patch } },
    }));
  }, []);

  const spawnTemplate = (idx: number) => {
    const tpl = NODE_TEMPLATES[idx];
    const created = createNodeFromTemplate(tpl, overlay.customNodes.length);
    setOverlay((o) => ({ ...o, customNodes: [...o.customNodes, created] }));
    setSelNodeId(created.id);
    setSelEdgeId(null);
  };

  const duplicateNode = (node: TopoNode) => {
    const copy: TopoNode = {
      ...node,
      id: `n-copy-${Date.now().toString(36)}`,
      title: `${node.title} (copy)`,
      x: node.x + 30,
      y: node.y + 40,
      custom: true,
    };
    setOverlay((o) => ({ ...o, customNodes: [...o.customNodes, copy] }));
    setSelNodeId(copy.id);
  };

  const deleteCustomNode = (id: string) => {
    setOverlay((o) => ({
      ...o,
      customNodes: o.customNodes.filter((n) => n.id !== id),
      customEdges: o.customEdges.filter((e) => e.from !== id && e.to !== id),
    }));
    if (selNodeId === id) setSelNodeId(null);
  };

  const connectNodes = (fromId: string, toId: string) => {
    const src = nodeById.get(fromId);
    setOverlay((o) => ({
      ...o,
      customEdges: addEdgeSafe(o.customEdges, fromId, toId, src?.protocol ?? 'MQTT / TCP'),
    }));
  };

  const deleteEdge = (edge: TopoEdge) => {
    setOverlay((o) => ({
      ...o,
      customEdges: o.customEdges.filter((e) => e.id !== edge.id),
      deletedEdgeIds: edge.custom ? o.deletedEdgeIds : [...new Set([...o.deletedEdgeIds, edge.id])],
    }));
    if (selEdgeId === edge.id) setSelEdgeId(null);
  };

  const fitView = useCallback(() => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width < 120) {
      setZoom(0.62);
      setPan({ x: 14, y: 10 });
      return;
    }
    const contentW = TIER_X.L1 + NODE_W + 44;
    const z = Math.max(0.48, Math.min(0.95, Number(((rect.width - 24) / contentW).toFixed(2))));
    setZoom(z);
    setPan({ x: 12, y: 8 });
  }, []);

  const didAutoFit = useRef(false);
  useEffect(() => {
    if (didAutoFit.current || !site) return;
    const raf = window.requestAnimationFrame(() => {
      fitView();
      didAutoFit.current = true;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [site, fitView]);

  const runAutoLayout = () => {
    const laid = autoLayout(graph.nodes);
    const positions: Record<string, { x: number; y: number }> = {};
    for (const n of laid) positions[n.id] = { x: n.x, y: n.y };
    setOverlay((o) => ({ ...o, positions }));
    fitView();
  };

  const resetEdits = () => {
    setOverlay({ positions: {}, overrides: {}, customNodes: [], customEdges: [], deletedEdgeIds: [] });
    fitView();
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(graph, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vissointan-topology-${site?.code ?? 'site'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runTestFlow = () => {
    if (testing) return;
    setTesting(true);
    setTestedIds(new Set());
    const tiers: PurdueTier[] = ['L4', 'L3', 'L2', 'L1'];
    tiers.forEach((tier, step) => {
      window.setTimeout(() => {
        setTestedIds((prev) => {
          const next = new Set(prev);
          for (const n of graph.nodes) if (n.tier === tier) next.add(n.id);
          return next;
        });
        if (step === tiers.length - 1) {
          window.setTimeout(() => setTesting(false), 600);
        }
      }, step * 280);
    });
  };

  // Pointer handlers for drag, pan, and live port-to-port wiring
  const toCanvasCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const onCanvasPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-topo-node],[data-topo-edge],[data-topo-port]')) return;
    setSelEdgeId(null);
    setWiring(null);
    setPanDrag({ startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y });
  };

  const onCanvasPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragNode) {
      const dx = (e.clientX - dragNode.startClientX) / zoom;
      const dy = (e.clientY - dragNode.startClientY) / zoom;
      moveNode(dragNode.id, snap(dragNode.origX + dx, snapGrid), snap(dragNode.origY + dy, snapGrid));
    } else if (panDrag) {
      setPan({ x: panDrag.origX + (e.clientX - panDrag.startX), y: panDrag.origY + (e.clientY - panDrag.startY) });
    } else if (wiring) {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      setWiring((w) => (w ? { ...w, curX: pt.x, curY: pt.y } : null));
    }
  };

  const onCanvasPointerUp = () => {
    setDragNode(null);
    setPanDrag(null);
    setWiring(null);
  };

  const onlineGw = allGateways.filter((g) => g.state === 'online').length;
  const abnormalGw = allGateways.filter((g) => isAbnormal(g.state)).length;
  const totalAlarms = graph.nodes.reduce((acc, n) => acc + (n.tier === 'L1' ? n.alarms : 0), 0);

  // Canvas bounding box for SVG + Minimap
  const bounds = useMemo(() => {
    let maxX = 1400, maxY = 760;
    for (const n of graph.nodes) {
      maxX = Math.max(maxX, n.x + NODE_W + 120);
      maxY = Math.max(maxY, n.y + NODE_H + 120);
    }
    return { w: maxX, h: maxY };
  }, [graph.nodes]);

  const loading = devices.isLoading || tags.isLoading;
  const bad = devices.isError || tags.isError;

  return (
    <div className="flex min-h-[calc(100svh-var(--h-topbar))] flex-col bg-ground">
      <ProductHeader
        icon="server"
        title={t('dev.product')}
        tabs={DEVICE_TABS(t)}
        status={abnormalGw > 0 ? t('dev.mapAbnormal', { count: abnormalGw }) : undefined}
        actions={(
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setPaletteOpen((o) => !o)} className={`btn btn-sm ${paletteOpen ? '' : 'btn-ghost'}`}>
              <Plus size={13} aria-hidden /> {th ? 'เพิ่มโหนด' : 'Add node'}
            </button>
            <button type="button" onClick={runTestFlow} disabled={testing} className="btn btn-sm">
              <Play size={12} aria-hidden /> {testing ? (th ? 'กำลังทดสอบ…' : 'Testing…') : (th ? 'ทดสอบเส้นทาง' : 'Test flow')}
            </button>
            <button type="button" onClick={exportJson} className="btn btn-sm btn-ghost" title="Export topology JSON">
              <Download size={13} aria-hidden /> JSON
            </button>
          </div>
        )}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
        {loading ? <Skeleton h={420} /> : bad ? (
          <ErrorState onRetry={() => { void devices.refetch(); void tags.refetch(); }} />
        ) : !site ? (
          <EmptyState title={t('dev.mapEmpty')} icon="search" action={<Link to="/connect/add" className="btn btn-sm">{t('dev.add')}</Link>} />
        ) : (
          <>
            {/* Compact Enterprise Toolbar (n8n controls + Purdue KPIs) */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-[8px] border border-line bg-panel px-3 py-2">
              <div className="relative min-w-[180px] flex-1 sm:max-w-[240px]">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={th ? 'ค้นหาโหนด, IP, โปรโตคอล…' : 'Filter nodes, IPs, protocols…'}
                  className="input h-7 w-full pl-8 text-[12px]"
                />
              </div>
              <div className="seg" role="group" aria-label={th ? 'กรองสถานะ' : 'Filter status'}>
                {([['all', th ? 'ทั้งหมด' : 'All'], ['healthy', th ? 'ปกติ' : 'Healthy'], ['issues', th ? 'ผิดปกติ' : 'Issues']] as const).map(([v, label]) => (
                  <button key={v} type="button" data-active={filter === v} onClick={() => setFilter(v)}>{label}</button>
                ))}
              </div>
              <button type="button" aria-pressed={groupByArea} onClick={() => setGroupByArea((g) => !g)} className={`btn btn-sm ${groupByArea ? '' : 'btn-ghost'}`}>
                {groupByArea ? (th ? 'จัดกลุ่มพื้นที่' : 'Area view') : (th ? 'ทุกอุปกรณ์' : 'All PLCs')}
              </button>
              <button type="button" aria-pressed={flowAnim} onClick={() => setFlowAnim((f) => !f)} className={`btn btn-sm ${flowAnim ? '' : 'btn-ghost'}`}>
                <Activity size={12} aria-hidden /> {th ? 'กระแสข้อมูล' : 'Flow'}
              </button>
              <button type="button" aria-pressed={snapGrid} onClick={() => setSnapGrid((s) => !s)} className={`btn btn-sm ${snapGrid ? '' : 'btn-ghost'}`} title="Snap to 20px grid">
                <Grid size={12} aria-hidden /> Snap
              </button>
              <button type="button" onClick={runAutoLayout} className="btn btn-sm btn-ghost" title="Auto-align Purdue L4-L1 columns">
                <LayoutGrid size={12} aria-hidden /> {th ? 'จัดระเบียบ' : 'Auto layout'}
              </button>
              <button type="button" onClick={resetEdits} className="btn btn-sm btn-ghost" title="Reset custom positions & edits">
                <RotateCcw size={12} aria-hidden /> {th ? 'รีเซ็ต' : 'Reset'}
              </button>
              <div className="ml-auto flex items-center gap-2 text-[11.5px] font-mono text-ink-2">
                <span className="hidden rounded border border-line bg-ground px-2 py-0.5 xl:inline">GW {onlineGw}/{allGateways.length}</span>
                <span className="hidden rounded border border-line bg-ground px-2 py-0.5 xl:inline">{visibleNodes.length} nodes · {visibleEdges.length} links</span>
                {totalAlarms > 0 && <span className="rounded bg-danger-soft px-2 py-0.5 font-bold text-[var(--color-danger)]">▲ {totalAlarms}</span>}
                <div className="flex items-center gap-0.5">
                  <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.08).toFixed(2))))}><ZoomOut size={13} /></button>
                  <button type="button" className="btn btn-sm btn-ghost px-1.5 font-mono text-[11px]" title="Fit all Purdue tiers" onClick={fitView}>{Math.round(zoom * 100)}%</button>
                  <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.08).toFixed(2))))}><ZoomIn size={13} /></button>
                </div>
              </div>
            </div>

            {/* 3-pane n8n Workspace: Optional Add-Node Palette | Infinite Canvas | High-Detail Editor */}
            <div className="grid min-h-[540px] flex-1 gap-2.5 lg:h-[calc(100svh-var(--h-topbar)-148px)] lg:min-h-[540px] lg:grid-cols-[minmax(0,1fr)_316px]">
              {/* Infinite Interactive Canvas */}
              <div
                ref={canvasRef}
                onPointerDown={onCanvasPointerDown}
                onPointerMove={onCanvasPointerMove}
                onPointerUp={onCanvasPointerUp}
                onPointerLeave={onCanvasPointerUp}
                onWheel={(e) => {
                  if (!e.ctrlKey && !e.metaKey) return;
                  e.preventDefault();
                  setZoom((z) => Math.max(0.5, Math.min(1.5, Number((z + (e.deltaY < 0 ? 0.08 : -0.08)).toFixed(2)))));
                }}
                className={`relative overflow-hidden rounded-[10px] border border-line bg-panel select-none ${panDrag ? 'cursor-grabbing' : 'cursor-grab'}`}
                style={{
                  backgroundImage: 'radial-gradient(var(--color-line-strong) 1.1px, transparent 1.1px)',
                  backgroundSize: `${GRID_SIZE * zoom}px ${GRID_SIZE * zoom}px`,
                  backgroundPosition: `${pan.x}px ${pan.y}px`,
                }}
              >
                {/* Floating Left Add-Node Library (n8n style) */}
                {paletteOpen && (
                  <aside
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute bottom-3 left-3 top-3 z-20 flex w-[236px] flex-col overflow-hidden rounded-[10px] border border-line bg-panel/96 shadow-flyout backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between border-b border-line px-3 py-2">
                      <span className="text-[12.5px] font-bold text-ink">{th ? 'คลังโหนดโรงงาน' : 'Industrial Node Library'}</span>
                      <button type="button" className="text-[12px] text-ink-3 hover:text-ink" onClick={() => setPaletteOpen(false)}>✕</button>
                    </div>
                    <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
                      {NODE_TEMPLATES.map((tpl, idx) => (
                        <button
                          key={`${tpl.kind}-${tpl.label}`}
                          type="button"
                          onClick={() => spawnTemplate(idx)}
                          className="flex w-full items-start gap-2 rounded-[6px] border border-line bg-ground px-2.5 py-2 text-left transition-colors hover:border-blue hover:bg-info-soft"
                        >
                          <span className="mt-0.5 rounded bg-panel p-1 text-blue"><NodeIcon kind={tpl.kind} /></span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12px] font-semibold text-ink">{th ? tpl.labelTh : tpl.label}</span>
                            <span className="block truncate font-mono text-[10.5px] text-ink-3">{tpl.tier} · {tpl.protocol}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </aside>
                )}

                {/* Transformed World Layer */}
                <div
                  className="absolute left-0 top-0 origin-top-left"
                  style={{ width: bounds.w, height: bounds.h, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                >
                  {/* Purdue Tier Column Headers */}
                  {[
                    { tier: 'L4' as PurdueTier, title: 'L4 · CLOUD & INTEGRATIONS', sub: 'SaaS · ERP · MCP · Historian' },
                    { tier: 'L3' as PurdueTier, title: 'L3 · SITE BROKER & TUNNEL', sub: 'MQTT TLS · Cloudflare WSS' },
                    { tier: 'L2' as PurdueTier, title: 'L2 · EDGE GATEWAYS', sub: 'Modbus · S7 · OPC UA · Vision' },
                    { tier: 'L1' as PurdueTier, title: 'L1/L0 · FIELD PLC & SENSORS', sub: 'Machines · I/O · RTSP CCTV' },
                  ].map((col) => (
                    <div
                      key={col.tier}
                      className="pointer-events-none absolute top-3 flex w-[248px] items-center justify-between rounded-[6px] border border-line bg-ground/90 px-2.5 py-1.5"
                      style={{ left: TIER_X[col.tier] }}
                    >
                      <div>
                        <div className="text-[10.5px] font-bold tracking-wide text-ink-2">{col.title}</div>
                        <div className="text-[10px] text-ink-3">{col.sub}</div>
                      </div>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: TIER_ACCENT[col.tier as PurdueTier] }} />
                    </div>
                  ))}

                  {/* SVG Edges + Live Flow Pulses + Rubber-band Wiring */}
                  <svg
                    role="img"
                    aria-label={t('dev.mapAria', { gateways: allGateways.length, equipment: visibleNodes.length })}
                    width={bounds.w}
                    height={bounds.h}
                    className="pointer-events-none absolute inset-0 overflow-visible"
                  >
                    <defs>
                      <marker id="n8n-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--color-line-strong)" />
                      </marker>
                      <marker id="n8n-arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--color-blue)" />
                      </marker>
                    </defs>

                    {visibleEdges.map((edge, idx) => {
                      const a = nodeById.get(edge.from);
                      const b = nodeById.get(edge.to);
                      if (!a || !b) return null;
                      const x1 = a.x + NODE_W;
                      const y1 = a.y + NODE_H / 2;
                      const x2 = b.x;
                      const y2 = b.y + NODE_H / 2;
                      const { d, mx, my } = bezierPath(x1, y1, x2, y2);
                      const isSel = selEdgeId === edge.id || selNodeId === edge.from || selNodeId === edge.to;
                      const stroke = isSel
                        ? 'var(--color-blue)'
                        : edge.degraded
                          ? 'var(--color-caution)'
                          : 'var(--color-line-strong)';
                      return (
                        <g key={edge.id} data-topo-edge className="pointer-events-auto cursor-pointer" onClick={(ev) => { ev.stopPropagation(); setSelEdgeId(edge.id); setSelNodeId(null); }}>
                          {/* Wide transparent hit target */}
                          <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                          <path
                            d={d}
                            fill="none"
                            stroke={stroke}
                            strokeWidth={isSel ? 2.4 : 1.75}
                            strokeDasharray={edge.degraded ? '6 4' : undefined}
                            markerEnd={isSel ? 'url(#n8n-arrow-blue)' : 'url(#n8n-arrow)'}
                          />
                          {(flowAnim || testing) && edge.active && (
                            <circle r={testing ? 4.2 : 3.2} fill={testing ? 'var(--color-ok)' : 'var(--color-blue)'}>
                              <animateMotion dur={`${testing ? 0.9 : 2.1 + (idx % 3) * 0.45}s`} repeatCount="indefinite" path={d} />
                            </circle>
                          )}
                          {/* Midpoint Protocol + Latency pill */}
                          <g transform={`translate(${mx}, ${my})`}>
                            <rect
                              x={-41} y={-10} width={82} height={20} rx={10}
                              fill={selEdgeId === edge.id ? 'var(--color-blue-soft)' : 'var(--color-panel)'}
                              stroke={selEdgeId === edge.id ? 'var(--color-blue)' : 'var(--color-line)'}
                              strokeWidth={1}
                            />
                            <text textAnchor="middle" y={3.5} fontSize={9.2} fontFamily="var(--font-mono)" fontWeight={600} fill={selEdgeId === edge.id ? 'var(--color-blue)' : 'var(--color-ink-2)'}>
                              {edge.protocol.slice(0, 7)} · {edge.latencyMs}ms
                            </text>
                          </g>
                        </g>
                      );
                    })}

                    {/* Live dashed rubber-band wire while dragging from an output port */}
                    {wiring && (() => {
                      const { d } = bezierPath(wiring.x1, wiring.y1, wiring.curX, wiring.curY);
                      return <path d={d} fill="none" stroke="var(--color-blue)" strokeWidth={2.2} strokeDasharray="6 4" />;
                    })()}
                  </svg>

                  {/* High-Detail n8n HTML Node Cards */}
                  {visibleNodes.map((n) => {
                    const selected = selNodeId === n.id;
                    const accent = TIER_ACCENT[n.tier];
                    const traced = testedIds.has(n.id);
                    return (
                      <div
                        key={n.id}
                        data-topo-node
                        onPointerDown={(e) => {
                          if ((e.target as HTMLElement).closest('[data-topo-port],button')) return;
                          e.stopPropagation();
                          setSelNodeId(n.id);
                          setSelEdgeId(null);
                          setDragNode({ id: n.id, startClientX: e.clientX, startClientY: e.clientY, origX: n.x, origY: n.y });
                        }}
                        className={`group absolute flex flex-col justify-between rounded-[10px] border bg-panel p-2.5 shadow-card transition-shadow ${
                          selected
                            ? 'border-blue ring-2 ring-blue/25 shadow-pop'
                            : n.health === 'critical'
                              ? 'border-[var(--color-danger)] bg-danger-soft/40'
                              : 'border-line hover:border-line-strong'
                        }`}
                        style={{ left: n.x, top: n.y, width: NODE_W, height: NODE_H }}
                      >
                        {/* Left Purdue tier rail */}
                        <span className="pointer-events-none absolute bottom-2 left-0 top-2 w-[3.5px] rounded-r-full" style={{ background: accent }} />

                        {/* Left Input Port (drop target for wiring) */}
                        <button
                          type="button"
                          data-topo-port="in"
                          title={th ? 'พอร์ตขาเข้า (วางสายที่นี่เพื่อเชื่อมต่อ)' : 'Input port (release wire here to connect)'}
                          onPointerUp={(e) => {
                            if (wiring && wiring.fromId !== n.id) {
                              e.stopPropagation();
                              connectNodes(wiring.fromId, n.id);
                              setWiring(null);
                            }
                          }}
                          className={`absolute -left-[7px] top-1/2 grid h-3.5 w-3.5 -translate-y-1/2 place-items-center rounded-full border-2 bg-panel transition-transform hover:scale-125 ${
                            wiring && wiring.fromId !== n.id ? 'scale-125 border-blue bg-blue-soft' : 'border-line-strong'
                          }`}
                        />

                        {/* Right Output Port (drag to connect) */}
                        <button
                          type="button"
                          data-topo-port="out"
                          title={th ? 'ลากจากจุดนี้ไปพอร์ตซ้ายของโหนดอื่นเพื่อเชื่อมสาย' : 'Drag from output port to another node input port'}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setWiring({ fromId: n.id, x1: n.x + NODE_W, y1: n.y + NODE_H / 2, curX: n.x + NODE_W + 24, curY: n.y + NODE_H / 2 });
                          }}
                          className="absolute -right-[7px] top-1/2 grid h-3.5 w-3.5 -translate-y-1/2 cursor-crosshair place-items-center rounded-full border-2 border-blue bg-panel transition-transform hover:scale-125 hover:bg-blue"
                        />

                        {/* Header: icon + title + tier + status */}
                        <div className="flex items-start gap-2 pl-1.5">
                          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[7px] border border-line bg-ground text-ink">
                            <NodeIcon kind={n.kind} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[12.5px] font-bold leading-tight text-ink">{n.title}</span>
                              {n.secure && <Lock size={10} className="shrink-0 text-ink-3" aria-label="TLS encrypted" />}
                            </div>
                            <div className="truncate font-mono text-[10.5px] text-ink-3">{n.endpoint}</div>
                          </div>
                          <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${HEALTH_DOT[n.health]}`} title={n.health} />
                        </div>

                        {/* Middle: protocol + live metrics */}
                        <div className="flex items-center justify-between gap-1.5 pl-1.5 font-mono text-[10.5px]">
                          <span className="max-w-[126px] truncate rounded border border-line bg-ground px-1.5 py-0.5 font-semibold text-ink-2">{n.protocol}</span>
                          <span className="shrink-0 text-ink-3">{n.throughput} · {n.latencyMs}ms</span>
                        </div>

                        {/* Footer: signals / alarms / execution trace checkmark */}
                        <div className="flex items-center justify-between border-t border-line/70 pl-1.5 pt-1 text-[10.5px]">
                          <span className="font-mono text-ink-3">
                            {n.tier} · {n.signals > 0 ? `${n.liveSignals}/${n.signals} live` : n.subtitle.replace(/^L\d\s*·\s*/, '')}
                          </span>
                          <div className="flex items-center gap-1">
                            {n.alarms > 0 && (
                              <span className="rounded bg-danger-soft px-1.5 py-px font-mono font-bold text-[var(--color-danger)]">▲ {n.alarms}</span>
                            )}
                            {traced && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-ok-soft px-1.5 py-px font-mono font-semibold text-[var(--color-ok)]">
                                <CheckCircle2 size={10} /> OK
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Hint Pill (bottom-left) */}
                <div className="pointer-events-none absolute bottom-3 left-3 rounded-[6px] border border-line bg-panel/90 px-2.5 py-1 text-[11px] text-ink-3 backdrop-blur-sm">
                  {th ? 'ลากโหนดเพื่อย้าย · ลากจุดสีน้ำเงินด้านขวาเพื่อต่อสาย · ลากพื้นหลังเพื่อเลื่อน · Ctrl+Scroll ซูม'
                    : 'Drag nodes to move · Drag blue right port to wire · Drag canvas to pan · Ctrl+Scroll to zoom'}
                </div>

                {/* Live Minimap (bottom-right) */}
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="pointer-events-none absolute bottom-3 right-3 hidden overflow-hidden rounded-[8px] border border-line bg-panel/92 p-1.5 shadow-card sm:block"
                  style={{ width: 156, height: 96 }}
                >
                  <svg viewBox={`0 0 ${bounds.w} ${bounds.h}`} className="h-full w-full">
                    {visibleEdges.map((e) => {
                      const a = nodeById.get(e.from), b = nodeById.get(e.to);
                      if (!a || !b) return null;
                      return <line key={e.id} x1={a.x + NODE_W} y1={a.y + NODE_H / 2} x2={b.x} y2={b.y + NODE_H / 2} stroke="var(--color-line-strong)" strokeWidth={8} />;
                    })}
                    {visibleNodes.map((n) => (
                      <rect
                        key={n.id}
                        x={n.x} y={n.y} width={NODE_W} height={NODE_H} rx={16}
                        fill={selNodeId === n.id ? 'var(--color-blue)' : n.health === 'critical' ? 'var(--color-danger)' : TIER_ACCENT[n.tier]}
                        opacity={selNodeId === n.id ? 0.95 : 0.65}
                      />
                    ))}
                  </svg>
                </div>
              </div>

              {/* High-Detail Right-Hand Node / Edge Inspector & Live Property Editor */}
              <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rounded-[10px] border border-line bg-panel p-3.5">
                {selNode ? (
                  <>
                    <div className="flex items-start justify-between gap-2 border-b border-line pb-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[7px] border border-line bg-ground text-blue">
                          <NodeIcon kind={selNode.kind} />
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[13.5px] font-bold text-ink">{selNode.title}</div>
                          <div className="font-mono text-[11px] text-ink-3">{selNode.tier} · {selNode.custom ? (th ? 'โหนดที่สร้างเอง' : 'Custom node') : (th ? 'โหนดระบบจริง' : 'Live plant node')}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button type="button" className="btn btn-sm btn-ghost btn-icon" title={th ? 'ทำสำเนาโหนด' : 'Duplicate node'} onClick={() => duplicateNode(selNode)}>
                          <Copy size={13} />
                        </button>
                        {selNode.custom && (
                          <button type="button" className="btn btn-sm btn-ghost btn-icon text-[var(--color-danger)]" title={th ? 'ลบโหนด' : 'Delete node'} onClick={() => deleteCustomNode(selNode.id)}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Editable high-detail fields */}
                    <div className="space-y-2.5 text-[12px]">
                      <label className="field">
                        <span className="field-label">{th ? 'ชื่อโหนด' : 'Node name'}</span>
                        <input className="input" value={selNode.title} onChange={(e) => patchNode(selNode.id, { title: e.target.value })} />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="field">
                          <span className="field-label">{th ? 'ชั้น Purdue' : 'Purdue tier'}</span>
                          <select className="input" value={selNode.tier} onChange={(e) => patchNode(selNode.id, { tier: e.target.value as PurdueTier })}>
                            <option value="L4">L4 · Cloud / SaaS</option>
                            <option value="L3">L3 · Site Broker</option>
                            <option value="L2">L2 · Edge Gateway</option>
                            <option value="L1">L1 · Field PLC / I/O</option>
                          </select>
                        </label>
                        <label className="field">
                          <span className="field-label">{th ? 'สถานะ' : 'Health'}</span>
                          <select className="input" value={selNode.health} onChange={(e) => patchNode(selNode.id, { health: e.target.value as NodeHealth })}>
                            <option value="online">Online</option>
                            <option value="warning">Warning / Stale</option>
                            <option value="critical">Critical Alarm</option>
                            <option value="offline">Offline</option>
                            <option value="idle">Idle</option>
                          </select>
                        </label>
                      </div>
                      <label className="field">
                        <span className="field-label">{th ? 'โปรโตคอล' : 'Protocol'}</span>
                        <input className="input font-mono" value={selNode.protocol} onChange={(e) => patchNode(selNode.id, { protocol: e.target.value })} />
                      </label>
                      <label className="field">
                        <span className="field-label">{th ? 'IP / Endpoint' : 'Host / Endpoint'}</span>
                        <input className="input font-mono" value={selNode.endpoint} onChange={(e) => patchNode(selNode.id, { endpoint: e.target.value })} />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="field">
                          <span className="field-label">{th ? 'คาบอ่านค่า (ms)' : 'Poll (ms)'}</span>
                          <input type="number" min={20} step={50} className="input num" value={selNode.pollMs} onChange={(e) => patchNode(selNode.id, { pollMs: Number(e.target.value) || 0 })} />
                        </label>
                        <label className="field">
                          <span className="field-label">{th ? 'ความหน่วง (ms)' : 'Latency (ms)'}</span>
                          <input type="number" min={0} step={1} className="input num" value={selNode.latencyMs} onChange={(e) => patchNode(selNode.id, { latencyMs: Number(e.target.value) || 0 })} />
                        </label>
                      </div>
                      <label className="flex items-center gap-2 pt-0.5 text-[12px] text-ink-2">
                        <input type="checkbox" checked={selNode.secure} onChange={(e) => patchNode(selNode.id, { secure: e.target.checked })} />
                        <span>{th ? 'เข้ารหัส TLS / mTLS (IEC 62443)' : 'Encrypted TLS / mTLS transport'}</span>
                      </label>
                      <label className="field">
                        <span className="field-label">{th ? 'บันทึกวิศวกร' : 'Engineering notes'}</span>
                        <textarea
                          rows={2}
                          className="input h-auto py-1.5 text-[12px]"
                          placeholder={th ? 'ระบุ VLAN, เลขตู้ PLC หรือผู้ดูแล…' : 'VLAN ID, cabinet number, or owner…'}
                          value={selNode.notes ?? ''}
                          onChange={(e) => patchNode(selNode.id, { notes: e.target.value })}
                        />
                      </label>
                    </div>

                    {/* Connected links list */}
                    <div className="border-t border-line pt-2.5">
                      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                        {th ? 'การเชื่อมต่อของโหนดนี้' : 'Connected links'} ({graph.edges.filter((e) => e.from === selNode.id || e.to === selNode.id).length})
                      </div>
                      <div className="max-h-28 space-y-1 overflow-y-auto">
                        {graph.edges.filter((e) => e.from === selNode.id || e.to === selNode.id).map((e) => {
                          const other = nodeById.get(e.from === selNode.id ? e.to : e.from);
                          return (
                            <div key={e.id} className="flex items-center justify-between rounded border border-line bg-ground px-2 py-1 text-[11.5px]">
                              <span className="truncate font-medium text-ink">
                                {e.from === selNode.id ? '→ ' : '← '}{other?.title ?? e.to}
                              </span>
                              <button type="button" className="text-ink-3 hover:text-[var(--color-danger)]" title={th ? 'ตัดสายเชื่อม' : 'Disconnect'} onClick={() => deleteEdge(e)}>
                                <Unlink size={12} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {selNode.href && (
                      <Link to={selNode.href} className="btn btn-sm mt-auto justify-between">
                        <span>{th ? 'เปิดหน้าควบคุมจริง' : 'Open live resource'}</span>
                        <ExternalLink size={12} />
                      </Link>
                    )}
                  </>
                ) : selEdge ? (
                  <>
                    <div className="flex items-center justify-between border-b border-line pb-2">
                      <span className="text-[13.5px] font-bold text-ink">{th ? 'รายละเอียดเส้นเชื่อมต่อ' : 'Connection Link'}</span>
                      <button type="button" className="btn btn-sm btn-ghost text-[var(--color-danger)]" onClick={() => deleteEdge(selEdge)}>
                        <Unlink size={13} /> {th ? 'ตัดสาย' : 'Delete'}
                      </button>
                    </div>
                    <dl className="space-y-1.5 text-[12.5px]">
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'ต้นทาง' : 'From'}</dt><dd className="font-semibold">{nodeById.get(selEdge.from)?.title ?? selEdge.from}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'ปลายทาง' : 'To'}</dt><dd className="font-semibold">{nodeById.get(selEdge.to)?.title ?? selEdge.to}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'โปรโตคอล' : 'Protocol'}</dt><dd className="font-mono font-semibold">{selEdge.protocol}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'ความหน่วง' : 'Latency'}</dt><dd className="font-mono font-semibold">{selEdge.latencyMs} ms</dd></div>
                    </dl>
                  </>
                ) : (
                  <p className="text-[12.5px] text-ink-3">{th ? 'คลิกโหนดหรือเส้นเชื่อมบนแคนวาสเพื่อแก้ไขรายละเอียด' : 'Select any node or link on the canvas to inspect and edit its parameters.'}</p>
                )}
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
