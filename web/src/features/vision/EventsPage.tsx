// Vision events explorer (roadmap 9.8): filterable table with thumbnails,
// a detail side panel, keyboard review (C/W + arrows), bulk review and a
// YOLO export ZIP of "wrong" events for retraining.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CircleDot, Download, FlaskConical, Layers, TriangleAlert, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { ApiError, getToken } from '../../lib/api';
import { useMotionOk } from '../../shared/motion';
import { DUR, EASE } from '../../theme/motion';
import { saveBlob } from '../../lib/saveBlob';
import { useAdminOrg } from '../admin/admin';
import { FacetSidebar, passesFacets, toggleFacet, type FacetDef, type FacetSel } from '../../shared/ui/Facets';
import { StatusPill } from '../../shared/ui/Status';
import { EmptyState, ErrorState, Notice, SkeletonRows } from '../../shared/ui/Feedback';
import { Icon } from '../../shared/ui/Icon';
import { ProductHeader } from '../../shared/ui/Product';
import { VISION_TABS } from '../devices/tabs';
import { visionApi, type EventFilter, type VisionEvent } from './api';
import { CameraCascade, useCameraPick, type CameraChoice } from './CameraSelect';
import './i18n';

const KINDS = ['rule_fire', 'blocked', 'dry_run', 'alert_object', 'material'] as const;

/** Thumbnails need the bearer token — <img src> cannot send it, so fetch
 * into an object URL, abort superseded requests cleanly, and defer revoke
 * briefly so an in-flight <img> decode never hits ERR_FILE_NOT_FOUND. */
function useAuthedThumb(orgId: string | null, ev: VisionEvent | null): string | null {
  const key = orgId && ev?.has_thumb ? `${orgId}:${ev.id}` : null;
  const [res, setRes] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!key || !orgId || !ev) return;
    let dead = false;
    let obj: string | null = null;
    const ac = new AbortController();
    fetch(visionApi.thumbUrl(orgId, ev.id), {
      headers: { Authorization: `Bearer ${getToken()}` },
      signal: ac.signal,
    })
      .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((b) => { if (!dead) { obj = URL.createObjectURL(b); setRes({ key, url: obj }); } })
      .catch(() => { if (!dead && !ac.signal.aborted) setRes(null); });
    return () => {
      dead = true;
      ac.abort();
      if (obj) {
        const u = obj;
        window.setTimeout(() => URL.revokeObjectURL(u), 250);
      }
    };
  }, [key, orgId, ev?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return key && res?.key === key ? res.url : null;
}

const fmt = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(lang.startsWith('th') ? 'th-TH' : 'en-GB');

// ISA-101 redundant coding for event kind: colour + shape + text; calm neutral at rest.
const KIND_BADGE: Record<string, { cls: string; Icon: LucideIcon }> = {
  blocked: { cls: 'bg-danger-soft text-danger', Icon: Ban },
  alert_object: { cls: 'bg-caution-soft text-caution-ink', Icon: TriangleAlert },
  rule_fire: { cls: 'bg-info-soft text-blue-hover', Icon: CircleDot },
  dry_run: { cls: 'bg-neutral-soft text-ink-muted', Icon: FlaskConical },
  material: { cls: 'bg-neutral-soft text-ink-muted', Icon: Layers },
};

function KindBadge({ kind, label }: { kind: string; label: string }) {
  const b = KIND_BADGE[kind] ?? KIND_BADGE.dry_run;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold ${b.cls}`}>
      <b.Icon size={12} aria-hidden />
      {label}
    </span>
  );
}

function ReviewBadge({ verdict, label }: { verdict: string; label: string }) {
  return <StatusPill tone={verdict === 'wrong' ? 'warn' : 'ok'}>{label}</StatusPill>;
}

// ── Row pieces ───────────────────────────────────────────────────────────────

function RowThumb({ orgId, ev }: { orgId: string | null; ev: VisionEvent }) {
  const url = useAuthedThumb(orgId, ev.has_thumb ? ev : null);
  return url
    ? <img src={url} alt="" className="h-10 w-14 rounded border border-line object-cover" />
    : <div className="h-10 w-14 rounded border border-line bg-paper" aria-hidden />;
}

/** "Correct class" picker in the detail panel — picking one files a 'wrong'
 *  review with the corrected class id in the same call. */
function WrongPicker({ ev, classes, onPick, t }: {
  orgId: string | null; ev: VisionEvent; classes: string[];
  onPick: (cid: number | null) => void; t: (k: string) => string;
}) {
  return (
    <select className="input h-11 w-full md:h-8" aria-label={t('vis.pickWrong')}
      value={ev.review?.corrected_class_id ?? ''}
      onChange={(e) => onPick(e.target.value === '' ? null : Number(e.target.value))}>
      <option value="">{t('vis.pickWrong')}</option>
      {classes.map((c, i) => <option key={i} value={i}>{c}</option>)}
    </select>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export function EventsPage() {
  const { t, i18n } = useTranslation();
  const { orgId } = useAdminOrg();
  const motionOk = useMotionOk();
  const qc = useQueryClient();
  // filters live in the URL (?cam= ?kind= ?outcome= ?class=) so a filtered
  // view is shareable — same useSearchParams pattern as the alarms page
  const [params, setParams] = useSearchParams();
  const setParam = (k: string, v: string) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (v) n.set(k, v); else n.delete(k);
    return n;
  }, { replace: true });
  const [choice, setChoice] = useState<CameraChoice | null>(null);
  const pickCam = (c: CameraChoice | null) => { setChoice(c); setParam('cam', c?.camera.id ?? ''); };
  const pick = useCameraPick(orgId, choice?.camera.id ?? null, pickCam);
  // deep link: reselect ?cam= once the cascade has loaded that camera
  const wantCam = params.get('cam');
  useEffect(() => {
    if (wantCam && !choice && (pick.cams.data?.items ?? []).some((c) => c.id === wantCam)) pick.select(wantCam);
  }, [wantCam, choice, pick.cams.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const kind = params.get('kind') ?? '';
  const outcome = params.get('outcome') ?? '';
  const cls = params.get('class') ?? '';
  const [cursor, setCursor] = useState<string | null>(null);
  const [stack, setStack] = useState<VisionEvent[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState(0);
  const [msg, setMsg] = useState('');
  const [exporting, setExporting] = useState(false);

  const hasFilters = Boolean(choice || kind || outcome || cls);
  const clearFilters = () => {
    setChoice(null);
    setParams(new URLSearchParams(), { replace: true });
    setCursor(null); setStack([]); setSel(new Set()); setFocus(0); setFacetSel({});
  };

  const clsNum = Number(cls);
  const filter: EventFilter = {
    camera: choice?.camera.id, kind: kind || undefined,
    outcome: (outcome || undefined) as EventFilter['outcome'],
    class_id: cls === '' || !Number.isFinite(clsNum) ? undefined : clsNum,
    limit: 50, cursor: cursor ?? undefined,
  };
  const events = useQuery({
    queryKey: ['vis-events', orgId, filter.camera, kind, outcome, cls, cursor],
    queryFn: () => visionApi.events(orgId!, filter), enabled: !!orgId,
  });
  // first page replaces; "load more" appends — dedup by event id so an
  // invalidated refetch of an already-loaded page never duplicates rows
  const scopeKey = `${orgId ?? ''}:${choice?.camera.id ?? ''}`;
  const [prevScope, setPrevScope] = useState(scopeKey);
  const [seenData, setSeenData] = useState<typeof events.data>(undefined);
  if (prevScope !== scopeKey) {
    setPrevScope(scopeKey);
    setCursor(null); setStack([]); setSel(new Set()); setFocus(0);
  }
  if (events.data && events.data !== seenData) {
    setSeenData(events.data);
    setStack((s) => {
      if (!cursor) return events.data!.items;
      const seen = new Set(s.map((x) => x.id));
      return [...s, ...events.data!.items.filter((x) => !seen.has(x.id))];
    });
  }
  const reset = () => { setCursor(null); setStack([]); setSel(new Set()); setFocus(0); };

  const rules = useQuery({
    queryKey: ['vis-rules-map', orgId],
    queryFn: () => visionApi.rules(orgId!), enabled: !!orgId,
  });
  const ruleName = useMemo(() => {
    const m = new Map((rules.data?.items ?? []).map((r) => [r.id, r.name]));
    return (id: string | null) => (id ? m.get(id) ?? id.slice(0, 8) : '—');
  }, [rules.data]);

  const pin = useQuery({
    queryKey: ['vis-pin', orgId, choice?.camera.id],
    queryFn: () => visionApi.pin(orgId!, choice!.camera.id), enabled: !!orgId && !!choice,
  });
  const classes = pin.data?.classes ?? [];
  const className = (id: number | null) => (id == null ? '—' : classes[id] ?? `class ${id}`);

  const [facetSel, setFacetSel] = useState<FacetSel>({});
  const camName = useMemo(() => {
    const m = new Map((pick.cams.data?.items ?? []).map((c) => [c.id, c.name]));
    return (id: string) => m.get(id) ?? id.slice(0, 8);
  }, [pick.cams.data]);
  const facetPick = (ev: VisionEvent) => (f: string) =>
    f === 'camera' ? ev.camera_id : f === 'class' ? String(ev.class_id ?? '') : (ev.review?.verdict ?? 'unreviewed');
  const items = useMemo(() => stack.filter((ev) => passesFacets(facetSel, facetPick(ev))), [stack, facetSel]);
  // counts follow every other facet (skip the one being counted), like an explorer
  const facets: FacetDef[] = useMemo(() => {
    const count = (facet: string, val: (ev: VisionEvent) => string) => {
      const m = new Map<string, number>();
      for (const ev of stack) if (passesFacets(facetSel, facetPick(ev), facet)) m.set(val(ev), (m.get(val(ev)) ?? 0) + 1);
      return [...m].sort((a, b) => b[1] - a[1]);
    };
    return [
      { id: 'camera', title: t('vis.facetCamera'), values: count('camera', (e) => e.camera_id).map(([v, n]) => ({ value: v, label: camName(v), count: n })) },
      { id: 'class', title: t('vis.facetClass'), values: count('class', (e) => String(e.class_id ?? '')).map(([v, n]) => ({ value: v, label: v === '' ? '—' : className(Number(v)), count: n })) },
      { id: 'verdict', title: t('vis.facetVerdict'), values: count('verdict', (e) => e.review?.verdict ?? 'unreviewed').map(([v, n]) => ({ value: v, label: t(`vis.out_${v}`), count: n, dot: v === 'wrong' ? 'var(--color-caution)' : v === 'correct' ? 'var(--color-ok)' : 'var(--color-ink-46)' })) },
    ];
  }, [stack, facetSel, camName, classes, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur: VisionEvent | null = items[focus] ?? null;
  const thumb = useAuthedThumb(orgId, cur);
  const refresh = () => {
    setMsg('');
    void qc.invalidateQueries({ queryKey: ['vis-events'] });
  };
  const fail = (e: unknown) => setMsg(e instanceof ApiError ? String(e.message) : t('dev.errNetwork'));
  const review = useMutation({
    mutationFn: (b: { id: string; verdict: 'correct' | 'wrong'; corrected_class_id?: number | null }) =>
      visionApi.review(orgId!, b.id, b),
    onSuccess: refresh, onError: fail,
  });
  const bulk = useMutation({
    mutationFn: (verdict: 'correct' | 'wrong') => visionApi.bulkReview(orgId!, [...sel], verdict),
    onSuccess: () => { setSel(new Set()); refresh(); }, onError: fail,
  });

  const mark = useCallback((verdict: 'correct' | 'wrong') => {
    if (cur) review.mutate({ id: cur.id, verdict });
  }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps

  // keyboard review: C/W verdict the focused row; arrows move focus
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
      if (e.key === 'c' || e.key === 'C') { e.preventDefault(); mark('correct'); }
      else if (e.key === 'w' || e.key === 'W') { e.preventDefault(); mark('wrong'); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setFocus((f) => Math.min(f + 1, items.length - 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setFocus((f) => Math.max(f - 1, 0)); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [mark, items.length]);

  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const doExport = async () => {
    if (exporting || !orgId) return;
    setExporting(true);
    setMsg('');
    try {
      const blob = await visionApi.exportWrong(orgId, choice?.camera.id);
      saveBlob('vision-review-export.zip', blob);
    } catch (e) { fail(e); } finally { setExporting(false); }
  };

  return (
    <div className="flex min-h-[calc(100svh-var(--h-topbar))] flex-col">
      <ProductHeader icon="eye" title={t('nav.vision')} tabs={VISION_TABS(t)} lede={t('vis.eventsLede')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/" className="btn btn-sm btn-ghost min-h-11 md:min-h-0">
              <Icon name="line3d" size={14} /> {t('nav.plantTwin')}
            </Link>
            <Link to="/live" className="btn btn-sm btn-ghost min-h-11 md:min-h-0">
              <Icon name="line" size={14} /> {t('nav.live')}
            </Link>
            <button type="button" className="btn btn-sm min-h-11 md:min-h-0" title={t('vis.exportHint')}
              disabled={exporting || !orgId} onClick={() => void doExport()}>
              <Download size={14} aria-hidden /> {exporting ? t('vis.exporting') : t('vis.exportZip')}
            </button>
          </div>
        } />
      <div className="flex-1 space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <CameraCascade pick={pick} choice={choice?.camera.id ?? null} t={t} />
          <select className="input h-11 md:h-8" aria-label={t('vis.filterKind')} value={kind}
            onChange={(e) => { setParam('kind', e.target.value); reset(); }}>
            <option value="">{t('vis.filterAll')}</option>
            {KINDS.map((k) => <option key={k} value={k}>{t(`vis.kind_${k}`)}</option>)}
          </select>
          <select className="input h-11 md:h-8" aria-label={t('vis.filterOutcome')} value={outcome}
            onChange={(e) => { setParam('outcome', e.target.value); reset(); }}>
            <option value="">{t('vis.filterAll')}</option>
            <option value="reviewed">{t('vis.out_reviewed')}</option>
            <option value="unreviewed">{t('vis.out_unreviewed')}</option>
            <option value="correct">{t('vis.out_correct')}</option>
            <option value="wrong">{t('vis.out_wrong')}</option>
          </select>
          <input className="input h-11 w-24 md:h-8 md:w-20" placeholder={t('vis.filterClass')} inputMode="numeric"
            aria-label={t('vis.filterClass')} value={cls}
            onChange={(e) => { setParam('class', e.target.value); reset(); }} />
          {hasFilters && (
            <button type="button" className="btn btn-sm btn-ghost min-h-11 md:min-h-0" onClick={clearFilters}>
              {t('vis.clearFilters')}
            </button>
          )}
        </div>
        {msg && <Notice tone="error">{msg}</Notice>}
        {sel.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-line bg-subtle px-3 py-2 text-[13px]">
            <span className="font-medium tabular-nums">{t('vis.eventsSelected', { count: sel.size })}</span>
            <button type="button" className="btn btn-sm min-h-11 md:min-h-0" disabled={bulk.isPending} onClick={() => bulk.mutate('correct')}>{t('vis.bulkCorrect')}</button>
            <button type="button" className="btn btn-sm btn-ghost min-h-11 md:min-h-0" disabled={bulk.isPending} onClick={() => bulk.mutate('wrong')}>{t('vis.bulkWrong')}</button>
            <button type="button" className="btn btn-sm btn-ghost min-h-11 md:min-h-0" onClick={() => setSel(new Set())}>{t('vis.clearSel')}</button>
          </div>
        )}
        <div className="flex flex-col gap-3 lg:flex-row">
          <details className="shrink-0 rounded-[5px] border border-line bg-paper px-3 py-1 lg:w-56 lg:self-start" open={typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches}>
            <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-semibold lg:min-h-8">{t('vis.facetsShow')}</summary>
            <FacetSidebar facets={facets} sel={facetSel} searchLabel={t('vis.facetSearch')}
              onToggle={(f, v) => { setFacetSel((s) => toggleFacet(s, f, v)); setFocus(0); }}
              onClear={() => setFacetSel({})} viewMore={t('vis.facetMore')} clearLabel={t('vis.facetClear')} />
            <p className="py-2 text-[11px] text-ink-68">{t('vis.facetNote', { n: stack.length })}</p>
          </details>
          <div className="min-w-0 flex-1">
            {stack.length > 0 && <p className="mb-1 text-[12px] tabular-nums text-ink-68" role="status">{t('vis.eventsFound', { shown: items.length, n: stack.length })}</p>}
            {events.isError ? <ErrorState onRetry={() => void events.refetch()} />
              : events.isLoading && !items.length ? <SkeletonRows rows={6} />
              : items.length === 0 ? (
                <EmptyState
                  icon="info"
                  title={stack.length ? t('vis.noEventsFiltered') : t('vis.noEvents')}
                  action={hasFilters || stack.length ? (
                    <button type="button" className="btn btn-sm btn-ghost min-h-11 md:min-h-0" onClick={clearFilters}>
                      {t('vis.clearFilters')}
                    </button>
                  ) : undefined}
                />
              ) : (
              <div className="overflow-x-auto rounded-[5px] border border-line bg-paper">
                <table className="w-full min-w-[760px] text-[13px]">
                  <thead>
                    <tr className="border-b border-line bg-subtle text-left text-[12px] text-ink-68">
                      <th className="w-8 px-2 py-2" aria-label="select" />
                      <th className="px-2 py-2 font-medium" />
                      <th className="px-3 py-2 font-medium">{t('vis.colTime')}</th>
                      <th className="px-3 py-2 font-medium">{t('vis.colCamera')}</th>
                      <th className="px-3 py-2 font-medium">{t('vis.colKind')}</th>
                      <th className="px-3 py-2 font-medium">{t('vis.colClass')}</th>
                      <th className="px-3 py-2 font-medium">{t('vis.colDetScore')}</th>
                      <th className="px-3 py-2 font-medium">{t('vis.colReview')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((ev, i) => (
                      <tr key={ev.id}
                        className={`cursor-pointer border-b border-line last:border-0 ${i === focus ? 'bg-info-soft' : 'hover:bg-subtle'}`}
                        onClick={() => setFocus(i)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFocus(i); } }}
                        tabIndex={0} aria-current={i === focus ? 'true' : undefined}>
                        <td className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={`${t('vis.colReview')} ${ev.id.slice(0, 8)}`}
                            checked={sel.has(ev.id)} onChange={() => toggle(ev.id)} />
                        </td>
                        <td className="px-2 py-1.5"><RowThumb orgId={orgId} ev={ev} /></td>
                        <td className="px-3 py-1.5 whitespace-nowrap tabular-nums">{fmt(ev.fired_at, i18n.language)}</td>
                        <td className="max-w-32 truncate px-3 py-1.5" title={camName(ev.camera_id)}>{camName(ev.camera_id)}</td>
                        <td className="px-3 py-1.5">
                          <KindBadge kind={ev.kind} label={t(`vis.kind_${ev.kind}`)} />
                          {ev.blocked_reason && <div className="mt-0.5 text-[11px] text-danger">{t('vis.blockedBy', { reason: ev.blocked_reason })}</div>}
                        </td>
                        <td className="px-3 py-1.5">{className(ev.class_id)}</td>
                        <td className="px-3 py-1.5 font-mono tabular-nums">{ev.score != null ? `${Math.round(ev.score * 100)}%` : '—'}</td>
                        <td className="whitespace-nowrap px-3 py-1.5">
                          {ev.review ? <ReviewBadge verdict={ev.review.verdict} label={t(`vis.out_${ev.review.verdict}`)} /> : <span className="text-ink-46">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {events.data?.next_cursor && (
                  <div className="border-t border-line p-2 text-center">
                    <button type="button" className="btn btn-sm btn-ghost min-h-11 md:min-h-0"
                      disabled={events.isFetching}
                      onClick={() => setCursor(events.data!.next_cursor)}>{t('vis.moreEvents')}</button>
                  </div>
                )}
              </div>
            )}
          </div>
          {cur && (
            <aside className="w-full shrink-0 space-y-2.5 rounded-[5px] border border-line bg-paper p-3 text-[13px] lg:w-80">
              <div className="relative overflow-hidden rounded border border-line">
                {thumb ? <img src={thumb} alt={`${className(cur.class_id)} ${fmt(cur.fired_at, i18n.language)}`} className="block w-full" />
                  : <div className="flex h-40 items-center justify-center bg-subtle text-ink-68">{t('vis.noThumb')}</div>}
                <motion.div
                  key={cur.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-2"
                  initial={motionOk ? { scale: 1.08, opacity: 0 } : false}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={motionOk ? { duration: DUR.base, ease: EASE.standard } : { duration: 0 }}
                >
                  <span className="absolute left-0 top-0 h-3.5 w-3.5 border-l-2 border-t-2 border-[var(--color-blue)]/80" />
                  <span className="absolute right-0 top-0 h-3.5 w-3.5 border-r-2 border-t-2 border-[var(--color-blue)]/80" />
                  <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b-2 border-l-2 border-[var(--color-blue)]/80" />
                  <span className="absolute bottom-0 right-0 h-3.5 w-3.5 border-b-2 border-r-2 border-[var(--color-blue)]/80" />
                </motion.div>
              </div>
              <div className="tabular-nums"><span className="text-ink-68">{t('vis.colTime')}:</span> {fmt(cur.fired_at, i18n.language)}</div>
              <div className="flex items-center gap-1.5">
                <span className="text-ink-68">{t('vis.colKind')}:</span>
                <KindBadge kind={cur.kind} label={t(`vis.kind_${cur.kind}`)} />
              </div>
              <div>
                <span className="text-ink-68">{t('vis.colClass')}:</span> {className(cur.class_id)}
                {cur.score != null ? <span className="font-mono tabular-nums">{` · ${Math.round(cur.score * 100)}%`}</span> : ''}
              </div>
              <div>
                <span className="text-ink-68">{t('vis.evRule')}:</span>{' '}
                {cur.rule_id ? (
                  <Link to="/vision/rules" className="text-blue hover:underline">{ruleName(cur.rule_id)}</Link>
                ) : '—'}
              </div>
              {cur.blocked_reason && <div className="text-danger">{t('vis.blockedBy', { reason: cur.blocked_reason })}</div>}
              {cur.review && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-ink-68">{t('vis.colReview')}:</span>
                  <ReviewBadge verdict={cur.review.verdict} label={t(`vis.out_${cur.review.verdict}`)} />
                  {cur.review.corrected_class_id != null && ` → ${className(cur.review.corrected_class_id)}`}
                </div>
              )}
              {cur.detail && (
                <pre tabIndex={0} className="max-h-28 overflow-auto rounded border border-line bg-subtle p-2 font-mono text-[11px] text-ink-68">{JSON.stringify(cur.detail, null, 1)}</pre>
              )}
              <WrongPicker orgId={orgId} ev={cur} classes={classes}
                onPick={(cid) => review.mutate({ id: cur.id, verdict: 'wrong', corrected_class_id: cid })} t={t} />
              <div className="flex gap-2">
                <button type="button" className="btn btn-sm min-h-11 flex-1 justify-center md:min-h-0" disabled={review.isPending} onClick={() => mark('correct')}>{t('vis.markCorrect')}</button>
                <button type="button" className="btn btn-sm btn-ghost min-h-11 flex-1 justify-center md:min-h-0" disabled={review.isPending} onClick={() => mark('wrong')}>{t('vis.markWrong')}</button>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
