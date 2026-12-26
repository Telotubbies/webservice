import { stackLayers } from './logic';
/** Stacked-card glyph: one offset layer per selected row (max 3) plus the count. */
export function SelectionStack({ count }: { count: number }) {
  const n = stackLayers(count);
  if (n === 0) return null;
  return (
    <span className="relative inline-block h-8 w-10" role="img" aria-label={`${count} selected`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="absolute h-6 w-8 rounded border border-line bg-paper shadow-card"
          style={{ left: (n - 1 - i) * 3, top: (n - 1 - i) * 3, zIndex: i, transition: 'transform 0.14s' }} />
      ))}
      <span className="absolute left-1 top-1 z-10 text-[13px] font-semibold tabular-nums text-ink">{count}</span>
    </span>
  );
}
