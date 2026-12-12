// Where the twin's model + mapping come from: the site's active plant model
// (authenticated download) or, when none is uploaded, the bundled demo plant.

import { useCallback, useEffect, useState } from 'react';
import { subscribeScope, getScope } from '../../lib/scope';
import { live } from '../../lib/live';
import { useStore } from '../../lib/hooks';
import {
  DEMO_MODEL_URL, DEMO_PARTS, liveName, plantApi,
  type Kinds, type PlantModel, type PlantPart,
} from '../../lib/plantModel';

export interface SceneSource {
  status: 'loading' | 'ready' | 'error';
  url: string;
  parts: PlantPart[];
  model: PlantModel | null;   // null = bundled demo
  kinds: Kinds;
  reload: () => void;
}

const EMPTY: Kinds = {};

/** Resolves the model URL + part mapping for the current site's scope.
 *  A site model is fetched as a blob object URL, revoked on unmount or when
 *  the scope changes; falls back to the bundled demo when none is uploaded. */
export function useSceneSource(): SceneSource {
  const [attempt, setAttempt] = useState(0);
  const [scopeKey, setScopeKey] = useState(() => getScope()?.siteId ?? '');
  useEffect(() => subscribeScope(() => setScopeKey(getScope()?.siteId ?? '')), []);
  const reqKey = `${attempt}:${scopeKey}`;
  const [state, setState] = useState<Omit<SceneSource, 'reload'> & { key: string }>({
    key: '', status: 'loading', url: '', parts: [], model: null, kinds: EMPTY,
  });

  useEffect(() => {
    let dead = false;
    let objectUrl = '';
    (async () => {
      try {
        const kinds = await plantApi.kinds().catch(() => EMPTY);
        const { model, parts } = await plantApi.active();
        let url = DEMO_MODEL_URL;
        if (model) { url = objectUrl = await plantApi.fileUrl(model.id); }
        if (dead) { if (objectUrl) URL.revokeObjectURL(objectUrl); return; }
        setState({ key: reqKey, status: 'ready', url, parts: model ? parts : DEMO_PARTS, model, kinds });
      } catch {
        if (!dead) setState((s) => ({ ...s, key: reqKey, status: 'error' }));
      }
    })();
    return () => { dead = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [reqKey]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const status = state.key === reqKey ? state.status : 'loading';
  return { status, url: state.url, parts: state.parts, model: state.model, kinds: state.kinds, reload };
}

export const runFlag = (p: PlantPart) => p.bindings.run ?? p.bindings.open ?? p.bindings.state;
export const numRoles = (p: PlantPart) => Object.keys(p.bindings).filter((r) => !['run', 'open', 'state', 'door', 'high', 'low'].includes(r));

export function useAlarmed(parts: PlantPart[]) {
  useStore(() => live.version);
  const map = new Map<string, 'critical' | 'warning'>();
  const owner = new Map<string, string>();
  parts.forEach((p, i) => Object.values(p.bindings).forEach((path) => owner.set(liveName(path), String(i))));
  for (const a of live.alarms) {
    if (a.state === 'cleared') continue;
    const k = owner.get(a.tag);
    if (k === undefined) continue;
    const sev = a.severity === 'critical' ? 'critical' : 'warning';
    if (map.get(k) !== 'critical') map.set(k, sev);
  }
  return map;
}
