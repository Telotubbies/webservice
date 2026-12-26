import { revealRadius } from './logic';
// Theme switch as a circular reveal from the click point (View Transitions).
// Falls back to an instant switch when unsupported or motion is off.
import { applyTheme, writeThemePref, type ThemePref } from '../../theme/theme';
import { DUR } from '../../theme/motion';
import { motionOkNow } from './gate';

// The menu's onSelect carries no event, so remember where the user last pressed.
let last: { x: number; y: number } | undefined;
if (typeof addEventListener === 'function') addEventListener('pointerdown', (e: PointerEvent) => { last = { x: e.clientX, y: e.clientY }; }, true);

type VT = { ready: Promise<void> };
export function switchTheme(pref: ThemePref, origin = last): void {
  const paint = () => { writeThemePref(pref); applyTheme(pref); };
  const d = document as Document & { startViewTransition?: (cb: () => void) => VT };
  if (!d.startViewTransition || !motionOkNow()) { paint(); return; }
  const x = origin?.x ?? innerWidth / 2, y = origin?.y ?? innerHeight / 2;
  const r = revealRadius(x, y, innerWidth, innerHeight);
  d.startViewTransition(paint).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: DUR.process * 1000, easing: 'cubic-bezier(0.2,0,0,1)', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => { /* transition skipped; theme already painted */ });
}
