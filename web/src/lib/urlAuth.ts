// Dev-only URL auth parameter parsing (?token= and ?demo=).
// Production builds gate calls behind `import.meta.env.DEV` so Vite dead-code
// eliminates this path; even in dev, the params are stripped immediately via
// history.replaceState so tokens do not linger in browser history or Referer.

export interface UrlAuthResult {
  token: string | null;
  cleanSearch: string;
  stripped: boolean;
}

export function parseDevUrlAuth(search: string, isDev: boolean): UrlAuthResult {
  if (!isDev) return { token: null, cleanSearch: search, stripped: false };
  const p = new URLSearchParams(search);
  if (!p.has('token') && !p.has('demo')) {
    return { token: null, cleanSearch: search, stripped: false };
  }
  const rawToken = p.get('token')?.trim() || null;
  const rawDemo = p.get('demo')?.trim() || null;
  const token = rawToken ?? (rawDemo ? `demo-${rawDemo}` : null);
  p.delete('token');
  p.delete('demo');
  const rest = p.toString();
  return { token, cleanSearch: rest ? `?${rest}` : '', stripped: true };
}

export function consumeDevUrlAuth(
  loc: Pick<Location, 'pathname' | 'search' | 'hash'>,
  hist: Pick<History, 'replaceState' | 'state'>,
  isDev: boolean,
): UrlAuthResult {
  const res = parseDevUrlAuth(loc.search, isDev);
  if (res.stripped) {
    hist.replaceState(hist.state ?? null, '', `${loc.pathname}${res.cleanSearch}${loc.hash}`);
  }
  return res;
}
