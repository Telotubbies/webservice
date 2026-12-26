import { isTouchSwipe, swipeOpens } from './logic';
import { useRef, useState, type ReactNode } from 'react';
import { DUR } from '../../theme/motion';
import { tr, useMotionOk } from './gate';

const W = 96;
/** Touch swipe reveals the action; inline fallback button renders unless `hideFallbackButton` is set. */
export function SwipeAction({
  children,
  actionLabel,
  onAction,
  hideFallbackButton = false,
}: {
  children: ReactNode;
  actionLabel: string;
  onAction: () => void;
  hideFallbackButton?: boolean;
}) {
  const ok = useMotionOk();
  const x0 = useRef<number | null>(null);
  const [drag, setDrag] = useState(false);
  const [dx, setDx] = useState(0);
  const touch = (e: React.PointerEvent) => isTouchSwipe(e.pointerType);
  const cancel = () => {
    if (x0.current == null) return;
    x0.current = null;
    setDrag(false);
    setDx(0);
  };
  return (
    <div className="relative overflow-hidden rounded border border-line">
      <button type="button" tabIndex={-1} aria-hidden onClick={onAction}
        className="absolute inset-y-0 right-0 bg-[var(--color-danger)] text-[13px] text-on-accent" style={{ width: W }}>{actionLabel}</button>
      <div className="relative flex items-center gap-2 bg-paper p-2"
        style={{ transform: `translateX(${dx}px)`, transition: drag ? 'none' : tr(ok, DUR.base), touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          if (!touch(e)) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          x0.current = e.clientX - dx;
          setDrag(true);
        }}
        onPointerMove={(e) => { if (x0.current != null && touch(e)) setDx(Math.max(-W, Math.min(0, e.clientX - x0.current))); }}
        onPointerUp={() => { if (x0.current == null) return; x0.current = null; setDrag(false); setDx(swipeOpens(dx, W) ? -W : 0); }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}>
        <div className="min-w-0 flex-1">{children}</div>
        {!hideFallbackButton && (
          <button type="button" onClick={onAction} className="shrink-0 rounded border border-line px-2 py-1 text-[13px]">{actionLabel}</button>
        )}
      </div>
    </div>
  );
}
