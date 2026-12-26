// Pure, DOM-free helpers behind the primitives (unit-tested in motion.test.ts).
export const MAX_LAYERS = 3;
export const stackLayers = (count: number): number => Math.min(Math.max(count, 0), MAX_LAYERS);


/** Connector i (before step i) is filled once step i is reached. */
export const connectorFill = (i: number, current: number): 0 | 1 => (i <= current ? 1 : 0);


export const burstVectors = (n: number, radius = 28): Array<{ x: number; y: number }> =>
  Array.from({ length: n }, (_, i) => ({ x: Math.round(Math.cos((2 * Math.PI * i) / n) * radius), y: Math.round(Math.sin((2 * Math.PI * i) / n) * radius) }));


/** Rubber-band offset: diminishing return, capped at `max` px. */
export const rubber = (delta: number, max = 72): number => Math.sign(delta) * max * (1 - Math.exp(-Math.abs(delta) / max));


export const SWIPE_FRACTION = 0.35;
/** Left swipe past the fraction of the reveal width opens the action; else closes. */
export const swipeOpens = (dx: number, width: number, fraction = SWIPE_FRACTION): boolean => -dx >= width * fraction;
/** Only touch pointers start a swipe drag; mouse/pen clicks leave drag state untouched. */
export const isTouchSwipe = (pointerType: string): boolean => pointerType === 'touch';


export const HOLD_MS = 1200;
export const holdProgress = (elapsedMs: number, durationMs = HOLD_MS): number =>
  Math.min(1, Math.max(0, elapsedMs / durationMs));
/** Only primary button (0) while enabled may start a pointer hold. */
export const canStartHold = (button: number, disabled?: boolean): boolean => button === 0 && !disabled;


export const revealRadius = (x: number, y: number, w: number, h: number): number =>
  Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
