import { rubber } from './logic';
import { useRef, type ReactNode } from 'react';
import { DUR } from '../../theme/motion';
import { motionOkNow, tr } from './gate';

/** Touch-only edge bounce; mouse/trackpad keep native overscroll. */
export function ElasticScroll({ children, className = '' }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const set = (y: number, anim: boolean) => {
    if (!inner.current) return;
    inner.current.style.transition = anim ? tr(motionOkNow(), DUR.slow) : 'none';
    inner.current.style.transform = y ? `translateY(${y}px)` : '';
  };
  const reset = () => { start.current = null; set(0, true); };
  return (
    <div ref={box} tabIndex={0} className={`overflow-auto focus-visible:outline-2 focus-visible:outline-blue ${className}`} style={{ overscrollBehaviorY: 'contain' }}
      onTouchStart={(e) => { start.current = e.touches[0].clientY; }}
      onTouchMove={(e) => {
        const b = box.current; if (!b || start.current == null || !motionOkNow()) return;
        const dy = e.touches[0].clientY - start.current;
        const atTop = b.scrollTop <= 0 && dy > 0, atEnd = b.scrollTop + b.clientHeight >= b.scrollHeight - 1 && dy < 0;
        set(atTop || atEnd ? rubber(dy) : 0, false);
      }}
      onTouchEnd={reset}
      onTouchCancel={reset}>
      <div ref={inner}>{children}</div>
    </div>
  );
}
