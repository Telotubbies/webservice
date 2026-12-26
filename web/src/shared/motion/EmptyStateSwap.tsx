import type { ReactNode } from 'react';
import { Crossfade } from './Crossfade';

export function EmptyStateSwap({ empty, emptyView, children }: { empty: boolean; emptyView: ReactNode; children: ReactNode }) {
  return <Crossfade showB={!empty} a={emptyView} b={children} />;
}
