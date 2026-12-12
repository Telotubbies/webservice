// Toast queue — pure, so ordering, de-duplication and expiry are tested
// without a DOM. Newest on top, at most `max`, one entry per id (a repeat
// replaces its earlier self). A critical toast never times out: something
// that needs a person must not disappear before one has seen it.

export type ToastTone = 'info' | 'ok' | 'warn' | 'crit';
export interface ToastItem { id: string; tone: ToastTone; text: string; ttlMs: number }

export function pushToast(q: ToastItem[], t: ToastItem, max = 4): ToastItem[] {
  return [t, ...q.filter((x) => x.id !== t.id)].slice(0, max);
}

/** `born`: id → time first shown (ms). */
export function expire(q: ToastItem[], now: number, born: Map<string, number>): ToastItem[] {
  return q.filter((x) => x.tone === 'crit' || now - (born.get(x.id) ?? now) < x.ttlMs);
}

let queue: ToastItem[] = [];
const born = new Map<string, number>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const set = (q: ToastItem[]) => { queue = q; emit(); };

let seq = 0;
export function toast(t: Omit<ToastItem, 'id' | 'ttlMs'> & { id?: string; ttlMs?: number }): void {
  const item: ToastItem = { id: t.id ?? `t${++seq}`, tone: t.tone, text: t.text, ttlMs: t.ttlMs ?? 5000 };
  born.set(item.id, Date.now());
  set(pushToast(queue, item));
}

export const dismissToast = (id: string) => { born.delete(id); set(queue.filter((x) => x.id !== id)); };
export const subscribeToast = (fn: () => void) => { subs.add(fn); return () => subs.delete(fn); };
export const getToasts = () => queue;
export const expireToasts = () => {
  const next = expire(queue, Date.now(), born);
  if (next.length !== queue.length) set(next);
};
