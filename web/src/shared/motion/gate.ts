// One gate for every primitive: motion runs only when the user's calm pref is
// "full" AND the OS has not asked for reduced motion. State always changes.
import { useEffect, useState } from 'react';
import { MOTION_EVENT, readMotionPref, type MotionPref } from '../../theme/motion';

export const motionAllowed = (pref: MotionPref, osReduced: boolean): boolean => pref === 'full' && !osReduced;

const osReduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const motionOkNow = (): boolean => motionAllowed(readMotionPref(), osReduced());

export function useMotionOk(): boolean {
  const [ok, setOk] = useState(motionOkNow);
  useEffect(() => {
    const h = () => setOk(motionOkNow());
    window.addEventListener(MOTION_EVENT, h);
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener('change', h);
    return () => { window.removeEventListener(MOTION_EVENT, h); mq.removeEventListener('change', h); };
  }, []);
  return ok;
}

/** Transition string for transform/opacity only; "none" when motion is off. */
export const tr = (ok: boolean, sec: number, ease = 'cubic-bezier(0.2,0,0,1)'): string =>
  ok ? `transform ${sec}s ${ease}, opacity ${sec}s ${ease}` : 'none';
