// Infrastructure → Network Topology Map: 4-tier Purdue (L4 Cloud → L3 Site Broker
// → L2 Edge Gateways → L1/L0 Field Equipment) interactive topology in World 1
// Daylight with live packet-flow pulses, search/status filters, zoom, and
// click-to-inspect drill-down drawer.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Activity, Cloud, Cpu, ExternalLink, Radio, Search, Server, ShieldCheck, ZoomIn, ZoomOut } from 'lucide-react';
import { dsApi } from '../datasources/api';
import { equipmentKey, gatewayLinks, pathSep, splitGateways } from './mapModel';
import { adminApi, type Device } from '../../lib/api';
import { useNow, useStore } from '../../lib/hooks';
import { live, STALE_MS } from '../../lib/live';
import { useAdminOrg, useAdminSite } from '../admin/admin';
import { EmptyState, ErrorState, Skeleton } from '../../shared/ui/Feedback';
import { ProductHeader } from '../../shared/ui/Product';
import { deviceState, isAbnormal, STATE_STYLE, type DeviceState } from './devices';
import { DEVICE_TABS } from './tabs';

type Fresh = 'fresh' | 'stale' | 'none';
type StatusFilter = 'all' | 'healthy' | 'issues';
type SelectedNode =
  | { kind: 'cloud' }
  | { kind: 'site' }
  | { kind: 'gateway'; id: string }
  | { kind: 'equipment'; key: string };

const FRESH_STROKE: Record<Fresh, string> = {
  fresh: 'var(--color-line-strong)',
  stale: 'var(--color-caution)',
  none: 'var(--color-line)',
};
const FRESH_BADGE: Record<Fresh, string> = {
  fresh: 'bg-ok-soft text-[var(--color-ok)]',
  stale: 'bg-caution-soft text-[var(--color-caution-ink)]',
  none: 'bg-subtle text-ink-46',
};

function bezier(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(40, (x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function NetworkMapPage() {
  const { t, i18n } = useTranslation();
  const th = i18n.language.startsWith('th');
  const now = useNow();
  const { orgId } = useAdminOrg();
  const { site } = useAdminSite(orgId);
  useStore(() => live.version);
  useStore(() => live.alarmRev);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [groupByArea, setGroupByArea] = useState(true);
  const [flowAnim, setFlowAnim] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<SelectedNode | null>({ kind: 'site' });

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
  const allGateways = useMemo(
    () => split.active.map((d) => ({ d, state: deviceState(d, now) })),
    [split, now],
  );

  const sourceQs = useQueries({
    queries: split.active.map((d) => ({
      queryKey: ['map-sources', orgId, d.id],
      queryFn: async () => {
        const srcs = (await dsApi.sources(orgId!, d.id)).items;
        const lists = await Promise.all(srcs.map((x) => dsApi.tags(orgId!, d.id, x.id).then((r) => r.items, () => [])));
        return {
          edge: d.id,
          protocols: [...new Set(srcs.map((s) => s.protocol))],
          paths: lists.flat().map((tg) => tg.path),
        };
      },
      enabled: !!orgId,
      staleTime: 60_000,
    })),
  });
  const linkKey = sourceQs.map((q) => q.dataUpdatedAt).join();
  const links = useMemo(
    () => gatewayLinks(new Map(sourceQs.flatMap((q) => (q.data ? [[q.data.edge, q.data.paths] as [string, string[]]] : [])))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linkKey],
  );
  const gwProtocols = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const q of sourceQs) if (q.data) m.set(q.data.edge, q.data.protocols);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkKey]);

  const allEquipment = useMemo(() => {
    const m = new Map<string, { key: string; area: string; signals: string[]; fresh: Fresh; known: number; alarms: number }>();
    for (const tg of tags.data?.items ?? []) {
      const sep = pathSep(tg.path);
      const parts = tg.path.split(sep);
      const devKey = equipmentKey(tg.path);
      const area = parts.length >= 2 ? parts.slice(0, 2).join('.') : parts[0] ?? devKey;
      const key = groupByArea ? area : devKey;
      const e = m.get(key) ?? { key, area, signals: [], fresh: 'none' as Fresh, known: 0, alarms: 0 };
      e.signals.push(parts[parts.length - 1]);
      const dotted = tg.path.replace(/\//g, '.');
      const tv = live.latest.get(`${site?.code}.${dotted}`) ?? live.latest.get(dotted) ?? live.latest.get(tg.path);
      if (tv) {
        e.known++;
        const ok = now - Date.parse(tv.ts) <= STALE_MS;
        if (ok && e.fresh !== 'stale') e.fresh = 'fresh';
        if (!ok) e.fresh = 'stale';
      }
      m.set(key, e);
    }
    for (const a of live.alarms) {
      if (a.state === 'cleared') continue;
      for (const e of m.values()) {
        if (a.tag.includes(e.key.replace(/\//g, '.'))) e.alarms++;
      }
    }
    return [...m.values()].sort((a, b) => a.key.localeCompare(b.key));
  }, [tags.data, site?.code, now, groupByArea]);

  const hasLink = (edgeId: string, eqKey: string) => {
    if (!groupByArea) return links.has(`${edgeId}|${eqKey}`);
    const norm = eqKey.replace(/\//g, '.');
    for (const pair of links) {
      if (!pair.startsWith(`${edgeId}|`)) continue;
      const target = pair.slice(edgeId.length + 1).replace(/\//g, '.');
      if (target === norm || target.startsWith(`${norm}.`)) return true;
    }
    return false;
  };

  const qLower = query.trim().toLowerCase();
  const gateways = useMemo(() => allGateways.filter(({ d, state }) => {
    if (filter === 'healthy' && state !== 'online') return false;
    if (filter === 'issues' && state === 'online') return false;
    if (qLower && !`${d.name} ${d.adapter ?? ''}`.toLowerCase().includes(qLower)) return false;
    return true;
  }), [allGateways, filter, qLower]);

  const equipment = useMemo(() => allEquipment.filter((e) => {
    if (filter === 'healthy' && (e.fresh !== 'fresh' || e.alarms > 0)) return false;
    if (filter === 'issues' && e.fresh === 'fresh' && e.alarms === 0) return false;
    if (qLower && !e.key.toLowerCase().includes(qLower)) return false;
    return true;
  }), [allEquipment, filter, qLower]);

  const parked = split.parked.length;
  const onlineCount = allGateways.filter((g) => g.state === 'online').length;
  const abnormalCount = allGateways.filter((g) => isAbnormal(g.state)).length;
  const totalSignals = allEquipment.reduce((acc, e) => acc + e.signals.length, 0);
  const activeLinks = gateways.reduce(
    (acc, g) => acc + equipment.filter((e) => hasLink(g.d.id, e.key)).length,
    0,
  );

  // 4-tier Purdue layout inside a 1120px wide SVG canvas (compact, fits one viewport when grouped by area)
  const COL = { cloud: 95, site: 325, gw: 590, eq: 925 };
  const ROW = 66;
  const gwRows = gateways.length + (parked ? 1 : 0);
  const rows = Math.max(gwRows, equipment.length, 2);
  const height = Math.max(380, rows * ROW + 76);
  const gy = (i: number, n: number) => 56 + ((height - 84) / Math.max(n, 1)) * (i + 0.5);
  // Keep L4 Cloud & L3 Site cleanly anchored near the top third when zoomed/tall
  const midY = Math.min(260, 56 + (height - 84) / 2);

  const isNodeSelected = (kind: SelectedNode['kind'], id?: string) =>
    selected?.kind === kind && (kind === 'cloud' || kind === 'site'
      || (kind === 'gateway' && selected.kind === 'gateway' && selected.id === id)
      || (kind === 'equipment' && selected.kind === 'equipment' && selected.key === id));

  const selectedGw: { d: Device; state: DeviceState } | null =
    selected?.kind === 'gateway' ? allGateways.find((g) => g.d.id === selected.id) ?? null : null;
  const selectedEq =
    selected?.kind === 'equipment' ? allEquipment.find((e) => e.key === selected.key) ?? null : null;

  const loading = devices.isLoading || tags.isLoading;
  const bad = devices.isError || tags.isError;

  return (
    <div className="flex min-h-[calc(100svh-var(--h-topbar))] flex-col bg-ground">
      <ProductHeader
        icon="server"
        title={t('dev.product')}
        tabs={DEVICE_TABS(t)}
        lede={t('dev.mapLede')}
        status={abnormalCount > 0 ? t('dev.mapAbnormal', { count: abnormalCount }) : undefined}
        actions={(
          <div className="flex flex-wrap items-center gap-1.5">
            <Link to="/connect/add" className="btn btn-sm">+ {t('dev.add')}</Link>
          </div>
        )}
      />

      <div className="flex flex-1 flex-col gap-3 p-4">
        {loading ? <Skeleton h={320} /> : bad ? (
          <ErrorState onRetry={() => { void devices.refetch(); void tags.refetch(); }} />
        ) : !site || (allGateways.length === 0 && parked === 0 && allEquipment.length === 0) ? (
          <EmptyState
            title={t('dev.mapEmpty')}
            icon="search"
            action={<Link to="/infrastructure/add" className="btn btn-sm">{t('dev.add')}</Link>}
          />
        ) : (
          <>
            {/* KPI summary bar — ISA-95 / Purdue health overview */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: th ? 'เกตเวย์ออนไลน์' : 'Gateways online', value: `${onlineCount}/${allGateways.length}`, tone: abnormalCount > 0 ? 'text-[var(--color-caution-ink)]' : 'text-[var(--color-ok)]' },
                { label: th ? 'เกตเวย์ผิดปกติ' : 'Abnormal / stale', value: String(abnormalCount), tone: abnormalCount > 0 ? 'text-[var(--color-danger)]' : 'text-ink' },
                { label: th ? 'ลิงก์ข้อมูลสด' : 'Active data links', value: String(activeLinks), tone: 'text-ink' },
                { label: th ? 'กลุ่มเครื่องจักร' : 'Equipment groups', value: String(allEquipment.length), tone: 'text-ink' },
                { label: th ? 'สัญญาณทั้งหมด' : 'Monitored signals', value: String(totalSignals), tone: 'text-ink' },
                { label: th ? 'โปรโตคอลขาออก' : 'Tunnel security', value: 'TLS · WSS 443', tone: 'text-blue' },
              ].map((k) => (
                <div key={k.label} className="rounded-[8px] border border-line bg-panel px-3 py-2">
                  <div className="text-[11px] font-medium text-ink-3">{k.label}</div>
                  <div className={`mt-0.5 font-mono text-[16px] font-bold tabular-nums ${k.tone}`}>{k.value}</div>
                </div>
              ))}
            </div>

            {/* Interactive topology controls */}
            <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-line bg-panel px-3 py-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-[280px]">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={th ? 'ค้นหาเกตเวย์, โปรโตคอล, อุปกรณ์…' : 'Filter gateways, protocols, equipment…'}
                  className="input h-8 w-full pl-8 text-[12.5px]"
                />
              </div>
              <div className="seg" role="group" aria-label={th ? 'กรองสถานะเครือข่าย' : 'Filter topology status'}>
                {([
                  ['all', th ? 'ทั้งหมด' : 'All'],
                  ['healthy', th ? 'ปกติ' : 'Healthy'],
                  ['issues', th ? 'ผิดปกติ' : 'Issues'],
                ] as const).map(([v, label]) => (
                  <button key={v} type="button" data-active={filter === v} onClick={() => setFilter(v)}>
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-pressed={groupByArea}
                onClick={() => setGroupByArea((g) => !g)}
                className={`btn btn-sm ${groupByArea ? '' : 'btn-ghost'}`}
              >
                {groupByArea ? (th ? 'จัดกลุ่มตามพื้นที่' : 'Grouped by area') : (th ? 'แสดงทุกอุปกรณ์' : 'All devices')}
              </button>
              <button
                type="button"
                aria-pressed={flowAnim}
                onClick={() => setFlowAnim((f) => !f)}
                className={`btn btn-sm ${flowAnim ? '' : 'btn-ghost'}`}
              >
                <Activity size={13} aria-hidden /> {th ? 'กระแสข้อมูลสด' : 'Live flow'}
              </button>
              <div className="ml-auto flex items-center gap-1">
                <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}>
                  <ZoomOut size={14} />
                </button>
                <span className="min-w-[44px] text-center font-mono text-[12px] text-ink-2">{Math.round(zoom * 100)}%</span>
                <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.45, Number((z + 0.15).toFixed(2))))}>
                  <ZoomIn size={14} />
                </button>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom(1)}>
                  {th ? 'พอดีจอ' : 'Reset'}
                </button>
              </div>
            </div>

            {/* Main canvas + Inspector side drawer */}
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_310px]">
              <div className="overflow-auto rounded-[8px] border border-line bg-panel p-3">
                <svg
                  role="img"
                  aria-label={t('dev.mapAria', { gateways: gateways.length, equipment: equipment.length })}
                  viewBox={`0 0 1120 ${height}`}
                  className="block"
                  style={{ width: `${Math.round(100 * zoom)}%`, minWidth: Math.round(920 * zoom), height: Math.round(height * zoom) }}
                >
                  <defs>
                    <pattern id="topo-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                      <circle cx="1" cy="1" r="0.9" fill="var(--color-line-strong)" opacity="0.45" />
                    </pattern>
                  </defs>
                  <rect x="0" y="0" width="1120" height={height} rx="6" fill="url(#topo-grid)" />

                  {/* Purdue tier column headers */}
                  {[
                    { x: COL.cloud, title: 'L4 · CLOUD SAAS', sub: 'API · RLS · Historian' },
                    { x: COL.site, title: `L3 · ${t('dev.mapColSite').toUpperCase()}`, sub: 'MQTT/TLS · WSS 443' },
                    { x: COL.gw, title: `L2 · ${t('dev.mapColGateway').toUpperCase()}`, sub: 'Edge Bridge' },
                    { x: COL.eq, title: `L1/L0 · ${t('dev.mapColEquipment').toUpperCase()}`, sub: 'PLC & Field I/O' },
                  ].map((col) => (
                    <g key={col.title}>
                      <text x={col.x} y={18} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="var(--color-ink-2)">{col.title}</text>
                      <text x={col.x} y={31} textAnchor="middle" fontSize={9.5} fill="var(--color-ink-3)">{col.sub}</text>
                    </g>
                  ))}

                  {/* L4 Cloud → L3 Site encrypted backbone */}
                  {(() => {
                    const d = bezier(COL.cloud + 78, midY, COL.site - 82, midY);
                    return (
                      <g>
                        <path d={d} fill="none" stroke="var(--color-blue)" strokeWidth={2} opacity={0.7} />
                        {flowAnim && (
                          <circle r={3.5} fill="var(--color-blue)">
                            <animateMotion dur="2.2s" repeatCount="indefinite" path={d} />
                          </circle>
                        )}
                      </g>
                    );
                  })()}

                  {/* L3 Site → L2 Gateways */}
                  {gateways.map((g, gi) => {
                    const y = gy(gi, gwRows);
                    const d = bezier(COL.site + 82, midY, COL.gw - 96, y);
                    const online = g.state === 'online';
                    const hi = isNodeSelected('gateway', g.d.id) || isNodeSelected('site');
                    return (
                      <g key={`s-${g.d.id}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke={online ? (hi ? 'var(--color-blue)' : 'var(--color-line-strong)') : g.state === 'stale' ? 'var(--color-caution)' : 'var(--color-danger)'}
                          strokeWidth={hi ? 2.2 : 1.5}
                          strokeDasharray={online ? undefined : '5 4'}
                        />
                        {flowAnim && online && (
                          <circle r={3} fill="var(--color-blue)">
                            <animateMotion dur={`${2 + (gi % 3) * 0.4}s`} repeatCount="indefinite" path={d} />
                          </circle>
                        )}
                      </g>
                    );
                  })}

                  {/* L2 Gateways → L1/L0 Equipment */}
                  {gateways.flatMap((g, gi) => equipment.flatMap((e, ei) => {
                    if (!hasLink(g.d.id, e.key)) return [];
                    const y1 = gy(gi, gwRows);
                    const y2 = gy(ei, equipment.length);
                    const d = bezier(COL.gw + 96, y1, COL.eq - 115, y2);
                    const online = g.state === 'online' && e.fresh === 'fresh';
                    const hi = isNodeSelected('gateway', g.d.id) || isNodeSelected('equipment', e.key);
                    return [(
                      <g key={`${g.d.id}-${e.key}`}>
                        <path
                          d={d}
                          fill="none"
                          stroke={hi ? 'var(--color-blue)' : online ? 'var(--color-line-strong)' : 'var(--color-caution)'}
                          strokeWidth={hi ? 2 : 1.25}
                          strokeDasharray={online ? undefined : '4 3'}
                          opacity={hi ? 1 : 0.75}
                        />
                        {flowAnim && online && (
                          <circle r={2.6} fill="var(--color-ok)">
                            <animateMotion dur={`${2.4 + ((gi + ei) % 4) * 0.35}s`} repeatCount="indefinite" path={d} />
                          </circle>
                        )}
                      </g>
                    )];
                  }))}

                  {/* L4 Cloud node */}
                  <g className="cursor-pointer" onClick={() => setSelected({ kind: 'cloud' })}>
                    <rect
                      x={COL.cloud - 78} y={midY - 30} width={156} height={60} rx={8}
                      fill="var(--color-panel)"
                      stroke={isNodeSelected('cloud') ? 'var(--color-blue)' : 'var(--color-line-strong)'}
                      strokeWidth={isNodeSelected('cloud') ? 2 : 1.2}
                    />
                    <text x={COL.cloud} y={midY - 6} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--color-ink)">vissointan Core</text>
                    <text x={COL.cloud} y={midY + 12} textAnchor="middle" fontSize={10} fill="var(--color-ink-3)">FORCE-RLS · Keycloak</text>
                  </g>

                  {/* L3 Site node */}
                  <g className="cursor-pointer" onClick={() => setSelected({ kind: 'site' })}>
                    <rect
                      x={COL.site - 82} y={midY - 30} width={164} height={60} rx={8}
                      fill="var(--color-panel)"
                      stroke={isNodeSelected('site') ? 'var(--color-blue)' : 'var(--color-line-strong)'}
                      strokeWidth={isNodeSelected('site') ? 2 : 1.2}
                    />
                    <text x={COL.site} y={midY - 6} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--color-ink)">{site.name.slice(0, 18)}</text>
                    <text x={COL.site} y={midY + 12} textAnchor="middle" fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-ink-3)">{site.code} · {onlineCount}/{allGateways.length} GW</text>
                  </g>

                  {/* L2 Gateway nodes */}
                  {gateways.map((g, gi) => {
                    const y = gy(gi, gwRows);
                    const s = g.state as DeviceState;
                    const sel = isNodeSelected('gateway', g.d.id);
                    const protos = gwProtocols.get(g.d.id) ?? [];
                    const sub = protos.length ? protos.join(', ').toUpperCase() : (g.d.adapter || 'edge-bridge');
                    return (
                      <g key={g.d.id} className="cursor-pointer" onClick={() => setSelected({ kind: 'gateway', id: g.d.id })}>
                        <rect
                          x={COL.gw - 96} y={y - 26} width={192} height={52} rx={8}
                          fill={s === 'online' ? 'var(--color-panel)' : s === 'stale' ? 'var(--color-caution-soft)' : 'var(--color-danger-soft)'}
                          stroke={sel ? 'var(--color-blue)' : s === 'online' ? 'var(--color-line-strong)' : s === 'stale' ? 'var(--color-caution)' : 'var(--color-danger)'}
                          strokeWidth={sel ? 2 : 1.3}
                        />
                        <circle cx={COL.gw - 80} cy={y - 6} r={4} fill={s === 'online' ? 'var(--color-ok)' : s === 'stale' ? 'var(--color-caution)' : 'var(--color-danger)'} />
                        <text x={COL.gw - 70} y={y - 2} fontSize={12} fontWeight={700} fill="var(--color-ink)">{g.d.name.slice(0, 20)}</text>
                        <text x={COL.gw - 82} y={y + 15} fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-ink-3)">{t(`dev.state.${s}`)} · {sub.slice(0, 18)}</text>
                      </g>
                    );
                  })}

                  {parked > 0 && (
                    <Link to="/infrastructure?status=disabled" aria-label={t('dev.mapParked', { count: parked })}>
                      <rect
                        x={COL.gw - 96} y={gy(gateways.length, gwRows) - 22} width={192} height={44} rx={8}
                        fill="var(--color-subtle)" stroke="var(--color-line-strong)" strokeDasharray="4 3"
                      />
                      <text x={COL.gw} y={gy(gateways.length, gwRows) + 4} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="var(--color-ink-2)">
                        ○ {t('dev.mapParked', { count: parked })}
                      </text>
                    </Link>
                  )}

                  {/* L1/L0 Equipment nodes */}
                  {equipment.map((e, ei) => {
                    const y = gy(ei, equipment.length);
                    const sel = isNodeSelected('equipment', e.key);
                    const label = e.key.split(pathSep(e.key)).slice(-2).join(' · ');
                    return (
                      <g key={e.key} className="cursor-pointer" onClick={() => setSelected({ kind: 'equipment', key: e.key })}>
                        <rect
                          x={COL.eq - 115} y={y - 25} width={230} height={50} rx={8}
                          fill={e.alarms > 0 ? 'var(--color-danger-soft)' : e.fresh === 'stale' ? 'var(--color-caution-soft)' : 'var(--color-panel)'}
                          stroke={sel ? 'var(--color-blue)' : e.alarms > 0 ? 'var(--color-danger)' : FRESH_STROKE[e.fresh]}
                          strokeWidth={sel ? 2 : 1.3}
                        />
                        <text x={COL.eq - 102} y={y - 3} fontSize={11.5} fontWeight={700} fill="var(--color-ink)">{label.slice(0, 26)}</text>
                        <text x={COL.eq - 102} y={y + 14} fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-ink-3)">
                          {t('dev.mapSignals', { count: e.signals.length })} · {t(`dev.fresh_${e.fresh}`)}{e.alarms > 0 ? ` · ▲${e.alarms}` : ''}
                        </text>
                      </g>
                    );
                  })}
                </svg>
                <p className="mt-2 text-[11.5px] text-ink-3">{t('dev.mapNote')}</p>
              </div>

              {/* Right-hand Node Diagnostics Inspector */}
              <aside className="flex flex-col gap-3 rounded-[8px] border border-line bg-panel p-4">
                {selected?.kind === 'cloud' && (
                  <>
                    <div className="flex items-center gap-2 text-[14px] font-bold"><Cloud size={16} className="text-blue" /> vissointan Control Plane</div>
                    <p className="text-[12.5px] leading-relaxed text-ink-2">
                      {th ? 'ชั้นควบคุมกลางระดับ L4 จัดการยืนยันตัวตน OIDC/MFA, แยกข้อมูลองค์กรด้วย PostgreSQL FORCE-RLS และกระจายข้อมูล WebSocket ผ่าน RabbitMQ Quorum'
                        : 'Purdue L4 multi-tenant control plane: Keycloak OIDC/MFA, PostgreSQL 16 FORCE-RLS, RabbitMQ Quorum queues, and SHA-256 command audit.'}
                    </p>
                    <dl className="space-y-1.5 border-t border-line pt-2 text-[12px]">
                      <div className="flex justify-between"><dt className="text-ink-3">Security</dt><dd className="font-mono font-semibold text-ink">IEC 62443 · mTLS</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">Ingress</dt><dd className="font-mono font-semibold text-ink">Zero-Port WSS :443</dd></div>
                    </dl>
                    <Link to="/security" className="btn btn-sm btn-ghost mt-auto justify-between">
                      <span className="inline-flex items-center gap-1.5"><ShieldCheck size={14} /> {th ? 'เปิดหน้าความปลอดภัย OT' : 'Security posture'}</span>
                      <ExternalLink size={12} />
                    </Link>
                  </>
                )}

                {selected?.kind === 'site' && (
                  <>
                    <div className="flex items-center gap-2 text-[14px] font-bold"><Server size={16} className="text-blue" /> {site.name}</div>
                    <p className="font-mono text-[12px] text-ink-3">{site.code} · Purdue L3 Plant Broker</p>
                    <dl className="space-y-1.5 border-t border-line pt-2 text-[12.5px]">
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'เกตเวย์ทำงาน' : 'Active gateways'}</dt><dd className="font-mono font-semibold">{onlineCount} / {allGateways.length}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'อุปกรณ์ที่ผูกแท็ก' : 'Equipment groups'}</dt><dd className="font-mono font-semibold">{allEquipment.length}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'สัญญาณทั้งหมด' : 'Signals'}</dt><dd className="font-mono font-semibold">{totalSignals}</dd></div>
                    </dl>
                    <div className="mt-auto flex flex-col gap-1.5 pt-2">
                      <Link to="/" className="btn btn-sm justify-between"><span>{t('nav.plantTwin')}</span><ExternalLink size={12} /></Link>
                      <Link to="/overview" className="btn btn-sm btn-ghost justify-between"><span>{t('nav.overview')}</span><ExternalLink size={12} /></Link>
                    </div>
                  </>
                )}

                {selectedGw && (
                  <>
                    <div className="flex items-center gap-2 text-[14px] font-bold"><Radio size={16} className="text-blue" /> {selectedGw.d.name}</div>
                    <span className={`self-start rounded px-2 py-0.5 text-[11px] font-semibold ${STATE_STYLE[selectedGw.state].pill}`}>
                      {STATE_STYLE[selectedGw.state].glyph} {t(`dev.state.${selectedGw.state}`)}
                    </span>
                    <dl className="space-y-1.5 border-t border-line pt-2 text-[12.5px]">
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'อะแดปเตอร์' : 'Adapter'}</dt><dd className="font-mono font-semibold">{selectedGw.d.adapter ?? 'edge-bridge'}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'โปรโตคอล' : 'Protocols'}</dt><dd className="font-mono font-semibold">{(gwProtocols.get(selectedGw.d.id) ?? ['modbus']).join(', ')}</dd></div>
                      <div className="flex justify-between"><dt className="text-ink-3">{th ? 'อุปกรณ์ที่อ่านค่า' : 'Fed equipment'}</dt><dd className="font-mono font-semibold">{allEquipment.filter((e) => hasLink(selectedGw.d.id, e.key)).length}</dd></div>
                    </dl>
                    <div className="mt-auto flex flex-col gap-1.5 pt-2">
                      <Link to={`/infrastructure/sources/${selectedGw.d.id}`} className="btn btn-sm justify-between">
                        <span>{th ? 'จัดการแหล่งข้อมูล & แท็ก' : 'Manage sources & tags'}</span><ExternalLink size={12} />
                      </Link>
                      <Link to={`/infrastructure?device=${selectedGw.d.id}`} className="btn btn-sm btn-ghost justify-between">
                        <span>{th ? 'ดูรายละเอียดเกตเวย์' : 'Gateway details'}</span><ExternalLink size={12} />
                      </Link>
                    </div>
                  </>
                )}

                {selectedEq && (
                  <>
                    <div className="flex items-center gap-2 text-[14px] font-bold"><Cpu size={16} className="text-blue" /> {selectedEq.key.split(pathSep(selectedEq.key)).slice(-2).join(' · ')}</div>
                    <span className={`self-start rounded px-2 py-0.5 text-[11px] font-semibold ${FRESH_BADGE[selectedEq.fresh]}`}>
                      {t(`dev.fresh_${selectedEq.fresh}`)} · {selectedEq.known}/{selectedEq.signals.length} {th ? 'สด' : 'live'}
                    </span>
                    <div className="border-t border-line pt-2">
                      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{th ? 'สัญญาณในอุปกรณ์นี้' : 'Signals'}</div>
                      <div className="flex max-h-40 flex-wrap gap-1 overflow-auto">
                        {selectedEq.signals.map((sig) => (
                          <span key={sig} className="rounded border border-line bg-ground px-1.5 py-0.5 font-mono text-[11px] text-ink-2">{sig}</span>
                        ))}
                      </div>
                    </div>
                    <div className="mt-auto flex flex-col gap-1.5 pt-2">
                      <Link to={`/tags?q=${encodeURIComponent(selectedEq.key)}`} className="btn btn-sm justify-between">
                        <span>{th ? 'เปิดตารางแท็กสด' : 'Inspect live tags'}</span><ExternalLink size={12} />
                      </Link>
                      <Link to="/trends" className="btn btn-sm btn-ghost justify-between">
                        <span>{th ? 'ดูกราฟเทรนด์' : 'Open trends'}</span><ExternalLink size={12} />
                      </Link>
                    </div>
                  </>
                )}
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
