import type { ReactNode } from 'react';
import { Crossfade } from './Crossfade';

export function SkeletonSwap({ loading, skeleton, children }: { loading: boolean; skeleton: ReactNode; children: ReactNode }) {
  return <Crossfade showB={!loading} a={skeleton} b={children} />;
}
