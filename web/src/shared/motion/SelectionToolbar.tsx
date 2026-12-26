import type { ReactNode } from 'react';
import { DUR } from '../../theme/motion';
import { tr, useMotionOk } from './gate';

/** Sticks to the bottom of its (relative) table wrapper while rows are selected. */
export function SelectionToolbar({ count, label, children }: { count: number; label: string; children: ReactNode }) {
  const ok = useMotionOk();
  const on = count > 0;
  return (
    <div role="toolbar" aria-label={label} aria-hidden={!on} inert={!on}
      className="sticky bottom-2 z-10 mx-auto mt-2 flex w-fit items-center gap-3 rounded-[10px] border border-line-strong bg-paper/92 px-4 py-1.5 text-[13px] text-ink shadow-[var(--shadow-glass)] backdrop-blur-md [&_.text-slate-300]:text-ink-68 [&_.text-slate-300]:hover:text-ink"
      style={{ transform: on ? 'none' : 'translateY(16px)', opacity: on ? 1 : 0, transition: tr(ok, DUR.base), pointerEvents: on ? 'auto' : 'none' }}>
      <span className="font-medium tabular-nums">{count} {label}</span>{children}
    </div>
  );
}
