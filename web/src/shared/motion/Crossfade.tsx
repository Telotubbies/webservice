import type { ReactNode } from 'react';
import { DUR } from '../../theme/motion';
import { tr, useMotionOk } from './gate';

/** Two layers in one grid cell (no layout jump); `showB` fades B over A. */
export function Crossfade({ showB, a, b }: { showB: boolean; a: ReactNode; b: ReactNode }) {
  const ok = useMotionOk();
  const layer = (on: boolean) => ({
    gridArea: '1 / 1', opacity: on ? 1 : 0, transition: tr(ok, DUR.base), pointerEvents: on ? ('auto' as const) : ('none' as const),
  });
  return (
    <div style={{ display: 'grid' }}>
      <div style={layer(!showB)} aria-hidden={showB} inert={showB}>{a}</div>
      <div style={layer(showB)} aria-hidden={!showB} inert={!showB}>{b}</div>
    </div>
  );
}
