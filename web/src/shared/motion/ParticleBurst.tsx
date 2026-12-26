import { burstVectors } from './logic';
import { useEffect, useRef } from 'react';
import { motionOkNow } from './gate';

const DOTS = burstVectors(8);
/** Bump `fire` to play a small burst; renders nothing visible when motion is off. */
export function ParticleBurst({ fire }: { fire: number }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!fire || !motionOkNow() || !box.current) return;
    Array.from(box.current.children).forEach((el, i) =>
      el.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${DOTS[i].x}px,${DOTS[i].y}px) scale(0.3)`, opacity: 0 }], { duration: 520, easing: 'cubic-bezier(0,0,0,1)', fill: 'both' }));
  }, [fire]);
  return (
    <span ref={box} aria-hidden className="pointer-events-none absolute left-1/2 top-1/2">
      {DOTS.map((_, i) => <span key={i} className="absolute -ml-[3px] -mt-[3px] h-1.5 w-1.5 rounded-full bg-[var(--color-ok)]" style={{ opacity: 0 }} />)}
    </span>
  );
}
