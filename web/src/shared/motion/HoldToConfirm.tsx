import { HOLD_MS, canStartHold, holdProgress } from './logic';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { DUR } from '../../theme/motion';
import { tr, useMotionOk } from './gate';

/** Extra step on top of an existing Confirm dialog. Hold pointer or Space/Enter; release cancels. */
export function HoldToConfirm({ children, onConfirm, durationMs = HOLD_MS, disabled, className, fillClassName, describedBy }: {
  children: ReactNode; onConfirm: () => void; durationMs?: number; disabled?: boolean;
  /** replaces the default danger styling, e.g. to match a house button */
  className?: string; fillClassName?: string; describedBy?: string;
}) {
  const { i18n } = useTranslation();
  const ok = useMotionOk();
  const [p, setP] = useState(0);
  const [locked, setLocked] = useState(false);
  const raf = useRef(0), t0 = useRef<number | null>(null);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const done = useRef(onConfirm);
  useEffect(() => { done.current = onConfirm; });
  const stop = () => { cancelAnimationFrame(raf.current); t0.current = null; setP(0); };
  const tick = (now: number) => {
    if (t0.current == null) return;
    const v = holdProgress(now - t0.current, durationMs);
    setP(v);
    if (v >= 1) {
      t0.current = null;
      setP(0);
      if (lockTimer.current != null) clearTimeout(lockTimer.current);
      setLocked(true);
      lockTimer.current = setTimeout(() => { setLocked(false); lockTimer.current = null; }, 140);
      done.current();
      return;
    }
    raf.current = requestAnimationFrame(tick);
  };
  const begin = () => { if (disabled || t0.current != null) return; t0.current = performance.now(); raf.current = requestAnimationFrame(tick); };
  useEffect(() => { if (disabled) stop(); }, [disabled]);
  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    if (lockTimer.current != null) clearTimeout(lockTimer.current);
  }, []);
  // Announce in 25% steps: a per-frame live region would flood screen readers.
  const pct = Math.floor(p * 4) * 25;
  const liveLabel = i18n.language?.startsWith('th') ? `กำลังกดค้าง ${pct}%` : `Holding ${pct}%`;
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onPointerDown={(e) => { if (!canStartHold(e.button, disabled)) return; begin(); }}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onBlur={stop}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) begin(); } }}
        onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') stop(); }}
        aria-describedby={describedBy}
        style={{
          touchAction: 'none',
          WebkitTouchCallout: 'none',
          transform: locked && ok ? 'scale(0.98)' : undefined,
          transition: tr(ok, DUR.instant),
        }}
        className={`relative touch-none select-none overflow-hidden ${className ?? 'rounded border border-sev-critical px-3 py-1.5 text-[13px] font-semibold text-ink disabled:opacity-50'}`}
      >
        <span aria-hidden className={`absolute inset-0 origin-left ${fillClassName ?? 'bg-sev-critical/25'}`} style={{ transform: `scaleX(${p})` }} />
        <span className="relative inline-flex items-center gap-1.5">{children}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">{p > 0 ? liveLabel : ''}</span>
    </>
  );
}
