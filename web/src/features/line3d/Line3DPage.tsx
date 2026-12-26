// Plant twin — the site's .glb (or the bundled demo) in 3D, plus a 2D plan
// and front elevation derived from the same model, all driven by the
// operator's node→equipment mapping. Lazy three.js scene bound to the live
// store: buildScene returns a view handle; applyState shades parts on each
// store flush.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Boxes, Gauge, Play, Plus, Trash2 } from 'lucide-react';
import { live } from '../../lib/live';
import { useStore } from '../../lib/hooks';
import { getScope } from '../../lib/scope';
import { canAdmin, useRole } from '../../app/session';
import { PageBar, Card } from '../../shared/ui/Page';
import { DemoNotice, ErrorState, Skeleton, StaleNotice } from '../../shared/ui/Feedback';
import { Icon } from '../../shared/ui/Icon';
import type { LineSceneView, PlanImage, PlanKind, SceneStats, ShadingMode, XrayMode } from './scene';
import { KIT_CATALOG, loadCustomProps, makeProp, saveCustomProps, type CustomProp, type PropAnim } from './customProps';
import { PartPanel } from './PartPanel';
import { PlanView } from './PlantPlan';
import { HmiView } from './HmiView';
import { useSceneSource } from './useSceneSource';
import { BoardPage } from './BoardPage';
import './i18n';

type Mode = '3d' | 'hmi' | 'board' | 'top' | 'front';

export function Line3DPage() {
  const { t, i18n } = useTranslation();
  const th = i18n.language.startsWith('th');
  const role = useRole();
  const src = useSceneSource();
  const siteKey = getScope()?.siteId ?? 'demo';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<LineSceneView | null>(null);
  const applyRef = useRef<typeof import('./scene').applyState | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [sceneView, setSceneView] = useState<LineSceneView | null>(null);
  const [fail, setFail] = useState(false);
  const [mode, setMode] = useState<Mode>('3d');
  const modeRef = useRef<Mode>('3d');
  useEffect(() => { modeRef.current = mode; }, [mode]);
  const [xray, setXray] = useState<XrayMode>('off');
  const [shading, setShading] = useState<ShadingMode>('studio');
  const [stats, setStats] = useState<SceneStats | null>(null);
  const [dragging, setDragging] = useState(false);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const [isolated, setIsolated] = useState<string | null>(null);
  const [simAll, setSimAll] = useState(false);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(1);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [props, setProps] = useState<CustomProp[]>(() => loadCustomProps(siteKey));
  const [selPropId, setSelPropId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [plans, setPlans] = useState<Partial<Record<PlanKind, PlanImage>>>({});
  const ver = useStore(() => live.version);
  const ws = useStore(() => live.ws);
  useStore(() => live.alarmRev);

  useEffect(() => {
    const id = window.setTimeout(() => saveCustomProps(siteKey, props), 250);
    return () => window.clearTimeout(id);
  }, [siteKey, props]);
  useEffect(() => { sceneView?.setCustomProps(props); }, [sceneView, props]);
  const openAlarms = live.alarms.filter((a) => a.state !== 'cleared');
  const hasCritical = openAlarms.some((a) => a.severity === 'critical');
  // ?part=<label> (the board's control link) selects that part so its panel and control sheet open
  const [params] = useSearchParams();
  const wanted = params.get('part');
  const [appliedWanted, setAppliedWanted] = useState<string | null>(null);
  if (ready && wanted && appliedWanted !== wanted) {
    setAppliedWanted(wanted);
    const i = src.parts.findIndex((p) => p.label === wanted);
    if (i >= 0) { setMode('3d'); setSel(String(i)); }
  }
  const reduced = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => {
    if (src.status !== 'ready') return;
    let dead = false;
    let view: LineSceneView | null = null;
    let raf = 0;
    let ro: ResizeObserver | null = null;
    void import('./scene').then(({ buildScene, applyState }) => {
      if (dead || !canvasRef.current) return;
      setReady(false); setFail(false); setPlans({}); setSel(null);
      return buildScene(canvasRef.current, { url: src.url, parts: src.parts }).then((v) => {
        if (dead) { v.dispose(); return; }
        view = v;
        viewRef.current = v;
        applyRef.current = applyState;
        const host = canvasRef.current!.parentElement!;
        const size = () => view?.setSize(host.clientWidth, host.clientHeight);
        size();
        ro = new ResizeObserver(size);
        ro.observe(host);
        const tick = (now: number, last: number) => {
          // Performance: skip WebGL frame work while tab is hidden or user is on 2D/HMI/Board mode
          if (!document.hidden && modeRef.current === '3d') {
            view?.tick(Math.min(now - last, 100));
          }
          raf = requestAnimationFrame((n) => tick(n, now));
        };
        raf = requestAnimationFrame((n) => tick(n, n));
        setSceneView(v);
        setReady(true);
        applyState(v, live, { reduceMotion: reduced, preview: simAll, simSpeed });
      });
    }).catch(() => { if (!dead) setFail(true); });
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      view?.dispose();
      viewRef.current = null;
      setSceneView(null);
    };
  }, [src.status, src.url, src.parts, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  // shade the scene on every live flush or simulation control change
  useEffect(() => {
    const v = viewRef.current;
    if (v && applyRef.current) applyRef.current(v, live, { selected: sel, reduceMotion: reduced, preview: simAll, simSpeed });
  }, [ver, sel, ready, reduced, simAll, simSpeed]);

  // view tools: X-ray / shading / isolate act on the scene handle
  useEffect(() => { sceneView?.setXray(xray, null); }, [sceneView, xray]);
  useEffect(() => { sceneView?.setShading(shading); }, [sceneView, shading]);
  useEffect(() => { sceneView?.isolate(isolated); }, [sceneView, isolated]);

  // Refresh lightweight polygon & FPS telemetry every 750ms (and on selection/prop changes)
  useEffect(() => {
    if (!sceneView || !ready || mode !== '3d') return;
    const sample = () => setStats(sceneView.getStats(sel));
    sample();
    const id = window.setInterval(sample, 750);
    return () => window.clearInterval(id);
  }, [sceneView, ready, mode, sel, props.length, shading]);

  // 2D views are rendered once per kind from the loaded scene
  useEffect(() => {
    const v = viewRef.current;
    if (mode === '3d' || mode === 'hmi' || mode === 'board' || !ready || !v || plans[mode]) return;
    const kind = mode;
    setPlans((p) => ({ ...p, [kind]: v.plan(kind, 1800) }));
  }, [mode, ready, plans]);

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointerDownRef.current = { x: e.clientX, y: e.clientY };
    setDragging(true);
  };
  const onCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDragging(false);
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    // Skip raycast when user dragged/orbited (> 5px) so grabbing the 3D model never stalls
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
    const v = viewRef.current;
    if (!v) return;
    setSel(v.pick(e.clientX, e.clientY));
  };

  // part boxes only change with the scene / mapping
  const boxes = useMemo(() => (ready && sceneView ? sceneView.partBoxes() : []), [ready, sceneView]);

  const part = sel !== null ? src.parts[Number(sel)] : undefined;
  const failed = src.status === 'error' || fail;

  return (
    <>
      <PageBar
        title={t('plant.title')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex overflow-hidden rounded border border-line" role="group" aria-label={t('plant.view')}>
              {(['3d', 'hmi', 'board', 'top', 'front'] as Mode[]).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
                  className={`min-h-11 px-2.5 text-[11px] font-semibold md:min-h-0 md:h-7 ${mode === m ? 'bg-info-soft text-blue' : 'text-ink-68 hover:bg-subtle'}`}>
                  {m === 'board' ? t('board.mode') : t(`plant.mode.${m}`)}
                </button>
              ))}
            </div>
            <button type="button" aria-pressed={simAll} disabled={mode !== '3d'}
              className={`btn btn-sm min-h-11 md:min-h-0 ${simAll ? '' : 'btn-ghost'}`}
              onClick={() => setSimAll((v) => !v)}>
              <Play size={12} aria-hidden /> {th ? 'ขยับเครื่องจักรทั้งหมด' : 'Run mechanics'}
            </button>
            <button type="button" disabled={mode !== '3d'}
              className="btn btn-sm btn-ghost min-h-11 font-mono md:min-h-0"
              onClick={() => setSimSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              title={th ? 'ความเร็วแอนิเมชัน' : 'Animation speed'}>
              <Gauge size={13} aria-hidden /> {simSpeed}x
            </button>
            <button type="button" aria-pressed={builderOpen} disabled={mode !== '3d'}
              className={`btn btn-sm min-h-11 md:min-h-0 ${builderOpen ? '' : 'btn-ghost'}`}
              onClick={() => setBuilderOpen((b) => !b)}>
              <Boxes size={13} aria-hidden /> {th ? 'ปั้น / เพิ่มเครื่อง 3D' : '3D Builder'}{props.length > 0 ? ` (${props.length})` : ''}
            </button>
            <div className="flex overflow-hidden rounded border border-line" role="group" aria-label={th ? 'โหมดโพลีกอน' : 'Polygon shading'}>
              {([
                ['studio', th ? 'สตูดิโอ' : 'Studio'],
                ['polygons', th ? 'โพลีกอน' : 'Polygons'],
                ['wireframe', th ? 'โครงตาข่าย' : 'Wireframe'],
              ] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  disabled={mode !== '3d'}
                  aria-pressed={shading === m}
                  onClick={() => setShading(m)}
                  className={`min-h-11 px-2 text-[11px] font-semibold md:min-h-0 md:h-7 ${shading === m ? 'bg-info-soft text-blue' : 'text-ink-68 hover:bg-subtle'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" aria-pressed={xray !== 'off'} disabled={mode !== '3d'}
              className={`btn btn-sm min-h-11 md:min-h-0 ${xray !== 'off' ? '' : 'btn-ghost'}`}
              onClick={() => setXray((m) => (m === 'off' ? 'all' : 'off'))}>
              {t('plant.editor.xray')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost min-h-11 md:min-h-0" disabled={mode !== '3d' || sel === null}
              onClick={() => viewRef.current?.focus(sel)}>
              {t('plant.editor.zoom')}
            </button>
            <button type="button" aria-pressed={isolated !== null} className={`btn btn-sm min-h-11 md:min-h-0 ${isolated !== null ? '' : 'btn-ghost'}`}
              disabled={mode !== '3d' || (sel === null && isolated === null)}
              onClick={() => setIsolated((c) => (c !== null ? null : sel))}>
              {isolated !== null ? t('plant.editor.showAll') : t('plant.editor.isolate')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost min-h-11 md:min-h-0" onClick={() => viewRef.current?.resetView()} disabled={mode !== '3d'}>
              <Icon name="refresh" size={13} /> {t('line3d.resetView')}
            </button>
            {canAdmin(role) && (
              <Link to="/setup/model" className="btn btn-sm min-h-11 md:min-h-0">
                <Icon name="tag" size={13} /> {t('plant.editMapping')}
              </Link>
            )}
          </div>
        }
      />
      {((src.status === 'ready' && !src.model) || ws === 'closed' || ws === 'reconnecting') && (
        <div className="space-y-2 px-4 pt-3">
          {src.status === 'ready' && !src.model && (
            <DemoNotice>{t('plant.demoBanner')}</DemoNotice>
          )}
          {(ws === 'closed' || ws === 'reconnecting') && (
            <StaleNotice>{ws === 'closed' ? t('ui.linkOffline') : t('ui.linkReconnecting')}</StaleNotice>
          )}
        </div>
      )}
      {mode === 'board' && src.status === 'ready' && <BoardPage src={src} />}
      <div className={`flex flex-col gap-3 p-4 lg:h-[calc(100svh-146px)] lg:flex-row ${mode === 'board' ? 'hidden' : ''}`}>
        <div className="relative min-h-[360px] flex-1 overflow-hidden rounded-[5px] border border-line bg-paper shadow-card lg:h-full lg:min-h-0 lg:min-w-0">
          {failed ? (
            <ErrorState onRetry={() => { setFail(false); setReady(false); src.reload(); }} />
          ) : (
            <>
              {!ready && (
                <div className="absolute inset-0 grid place-items-center" role="status" aria-label={t('line3d.loading')}>
                  <Skeleton w={220} h={20} />
                </div>
              )}
              <canvas
                ref={canvasRef}
                className={`h-full w-full touch-none select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'} ${mode === '3d' ? '' : 'invisible'}`}
                aria-label={t('line3d.canvasLabel')}
                onPointerDown={onCanvasPointerDown}
                onPointerUp={onCanvasPointerUp}
                onPointerCancel={() => { pointerDownRef.current = null; setDragging(false); }}
              />
              {mode === 'hmi' && ready && sceneView && (
                <HmiView parts={src.parts} boxes={boxes} kinds={src.kinds} sel={sel} onSelect={setSel} />
              )}
              {(mode === 'top' || mode === 'front') && plans[mode] && (
                <PlanView kind={mode} img={plans[mode]!} view={sceneView} parts={src.parts} sel={sel} onSelect={setSel} />
              )}
              {mode === '3d' && (
                <>
                  <p className="pointer-events-none absolute bottom-2 left-3 rounded bg-paper/85 px-2 py-0.5 text-[11px] text-ink-68">{t('line3d.selectHint')}</p>
                  {stats && (
                    <div
                      data-poly-hud
                      className="pointer-events-none absolute right-3 top-2.5 flex flex-col items-end gap-1 rounded-[6px] border border-line bg-paper/92 px-2.5 py-1.5 font-mono text-[10.5px] text-ink-2 shadow-card backdrop-blur-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span>{stats.triangles.toLocaleString()} tris</span>
                        <span className="text-ink-46">·</span>
                        <span>{stats.vertices.toLocaleString()} verts</span>
                        <span className="text-ink-46">·</span>
                        <span>{stats.meshes.toLocaleString()} meshes</span>
                        <span className="text-ink-46">·</span>
                        <span>{stats.drawCalls} calls</span>
                        <span className="text-ink-46">·</span>
                        <span className="font-bold text-blue">{stats.fps} fps</span>
                      </div>
                      {stats.part && (
                        <div className="flex items-center gap-2 border-t border-line/80 pt-1 text-[10px] text-ink-3">
                          <span className="font-semibold text-ink">{stats.part.label}</span>
                          <span>{stats.part.triangles.toLocaleString()} tris</span>
                          <span>·</span>
                          <span>{stats.part.meshes} sub</span>
                          <span>·</span>
                          <span>{stats.part.size[0]}×{stats.part.size[1]}×{stats.part.size[2]}m</span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
        <div className="flex w-full shrink-0 flex-col gap-3 overflow-auto lg:w-[340px]">
          {builderOpen && mode === '3d' && (
            <Card title={th ? 'ปั้นเพิ่ม / แต่งเครื่องจักร 3D' : '3D Modular Machine Builder'}>
              <p className="mb-2 text-[12px] text-ink-3">
                {th ? 'คลิกเพิ่มโมเดลเครื่องจักรลงบนโรงงาน แล้วปรับตำแหน่ง หมุน ขนาด และแอนิเมชันได้ทันที' : 'Spawn modular 3D machines onto the plant yard and tune position, rotation, scale, and motion live.'}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {KIT_CATALOG.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const created = makeProp(item.id, props.length);
                      setProps((list) => [...list, created]);
                      setSelPropId(created.id);
                    }}
                    className="flex flex-col items-start gap-0.5 rounded-[6px] border border-line bg-ground px-2 py-1.5 text-left text-[11px] font-medium text-ink hover:border-blue hover:bg-info-soft"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold text-blue"><Plus size={11} /> {th ? item.labelTh : item.label}</span>
                  </button>
                ))}
              </div>

              {props.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-line pt-2.5">
                  <div className="flex flex-wrap gap-1">
                    {props.map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => setSelPropId(pr.id)}
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${selPropId === pr.id ? 'border-blue bg-info-soft text-blue' : 'border-line bg-panel text-ink-2'}`}
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                  {(() => {
                    const active = props.find((x) => x.id === selPropId) ?? props[props.length - 1];
                    if (!active) return null;
                    const patchProp = (patch: Partial<CustomProp>) =>
                      setProps((list) => list.map((x) => (x.id === active.id ? { ...x, ...patch } : x)));
                    return (
                      <div className="space-y-2 rounded-[6px] border border-line bg-ground p-2.5 text-[12px]">
                        <div className="flex items-center gap-1.5">
                          <input
                            className="input h-7 flex-1 text-[12px]"
                            value={active.label}
                            onChange={(e) => patchProp({ label: e.target.value })}
                            aria-label="Label"
                          />
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost text-[var(--color-danger)]"
                            aria-label={th ? 'ลบโมเดล' : 'Delete prop'}
                            onClick={() => { setProps((l) => l.filter((x) => x.id !== active.id)); setSelPropId(null); }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(['x', 'y', 'z'] as const).map((axis) => (
                            <label key={axis} className="flex flex-col gap-0.5 text-[11px] text-ink-3">
                              {axis.toUpperCase()} ({active[axis]})
                              <input
                                type="range"
                                min={axis === 'y' ? 0 : -14}
                                max={axis === 'y' ? 10 : 14}
                                step={0.2}
                                value={active[axis]}
                                onChange={(e) => patchProp({ [axis]: Number(e.target.value) })}
                              />
                            </label>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">
                            {th ? 'หมุน' : 'Rotate'} ({active.rotY}°)
                            <input type="range" min={0} max={360} step={5} value={active.rotY} onChange={(e) => patchProp({ rotY: Number(e.target.value) })} />
                          </label>
                          <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">
                            {th ? 'ขนาด' : 'Scale'} ({active.scale.toFixed(1)}x)
                            <input type="range" min={0.5} max={4.5} step={0.1} value={active.scale} onChange={(e) => patchProp({ scale: Number(e.target.value) })} />
                          </label>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">
                            {th ? 'แอนิเมชัน' : 'Animation'}
                            <select
                              className="input h-7 text-[11.5px]"
                              value={active.anim}
                              onChange={(e) => patchProp({ anim: e.target.value as PropAnim })}
                            >
                              <option value="oscillate">{th ? 'สวิง/แขนกล' : 'Oscillate / Robot'}</option>
                              <option value="spin">{th ? 'หมุนต่อเนื่อง' : 'Spin'}</option>
                              <option value="piston">{th ? 'ชักขึ้นลง' : 'Piston stroke'}</option>
                              <option value="vibrate">{th ? 'สั่นทำงาน' : 'Running vibration'}</option>
                              <option value="pulse">{th ? 'แสงสแกน' : 'Optical scan pulse'}</option>
                              <option value="none">{th ? 'นิ่ง' : 'Static'}</option>
                            </select>
                          </label>
                          <label className="flex flex-col gap-0.5 text-[11px] text-ink-3">
                            {th ? 'ความเร็ว' : 'Speed'} ({active.speed}x)
                            <input type="range" min={0.25} max={4} step={0.25} value={active.speed} onChange={(e) => patchProp({ speed: Number(e.target.value) })} />
                          </label>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </Card>
          )}
          <Card title={part ? part.label : t('faceplate.title')}>
            {/* canvas picking is pointer-only — this list is the keyboard path to
                the same selection (and the cage highlight) */}
            <input type="search" className="input mb-2 h-11 w-full text-[12px] md:h-7" value={q} onChange={(e) => setQ(e.target.value)}
              placeholder={t('plant.search')} aria-label={t('plant.search')} />
            <ul className="mb-3 flex max-h-56 flex-wrap gap-1 overflow-auto" aria-label={t('palette.equipment')}>
              {/* natural order (Belt conveyor 2 before 10) so numbered equipment reads as one run */}
              {src.parts.map((p, i) => ({ p, i })).filter(({ p }) => !q || `${p.label} ${src.kinds[p.kind]?.label ?? p.kind}`.toLowerCase().includes(q.toLowerCase()))
                .sort((x, y) => x.p.label.localeCompare(y.p.label, undefined, { numeric: true })).map(({ p, i }) => (
                <li key={`${p.label}-${i}`}>
                  <button
                    type="button"
                    aria-pressed={sel === String(i)}
                    onClick={() => setSel(sel === String(i) ? null : String(i))}
                    className={`min-h-11 rounded border px-2 text-[11px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue md:min-h-0 md:h-6 ${
                      sel === String(i) ? 'border-blue bg-info-soft text-blue' : 'border-line text-ink-68 hover:bg-subtle'
                    }`}
                  >
                    {p.label}
                  </button>
                </li>
              ))}
            </ul>
            {part ? <div key={sel} className="panel-reveal"><PartPanel part={part} kind={src.kinds[part.kind]} /></div> : <p className="text-[12px] text-ink-46">{t('line.selectHint')}</p>}
          </Card>
          <nav
            aria-label={t('nav.grpPlant')}
            className="grid grid-cols-2 gap-1.5 rounded-[5px] border border-line bg-paper p-2 shadow-card"
          >
            <Link to="/overview" className="inline-flex min-h-11 items-center gap-1.5 rounded border border-line bg-subtle px-2.5 text-[12px] font-medium text-ink-68 hover:bg-info-soft hover:text-blue md:min-h-8">
              <Icon name="overview" size={14} /> {t('nav.overview')}
            </Link>
            <Link to="/live" className="inline-flex min-h-11 items-center gap-1.5 rounded border border-line bg-subtle px-2.5 text-[12px] font-medium text-ink-68 hover:bg-info-soft hover:text-blue md:min-h-8">
              <Icon name="line" size={14} /> {t('nav.live')}
            </Link>
            <Link to="/vision/events" className="inline-flex min-h-11 items-center gap-1.5 rounded border border-line bg-subtle px-2.5 text-[12px] font-medium text-ink-68 hover:bg-info-soft hover:text-blue md:min-h-8">
              <Icon name="sparkle" size={14} /> {t('nav.visionEvents')}
            </Link>
            <Link to="/alarms" className="inline-flex min-h-11 items-center justify-between gap-1.5 rounded border border-line bg-subtle px-2.5 text-[12px] font-medium text-ink-68 hover:bg-info-soft hover:text-blue md:min-h-8">
              <span className="inline-flex items-center gap-1.5">
                <Icon name="alarm" size={14} /> {t('nav.alarms')}
              </span>
              {openAlarms.length > 0 && (
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                  hasCritical ? 'bg-danger-soft text-danger' : 'bg-caution-soft text-caution-ink'
                }`}>
                  {openAlarms.length}
                </span>
              )}
            </Link>
          </nav>
        </div>
      </div>
    </>
  );
}
