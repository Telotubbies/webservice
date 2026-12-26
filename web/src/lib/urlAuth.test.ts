import { describe, expect, test } from 'bun:test';
import { consumeDevUrlAuth, parseDevUrlAuth } from './urlAuth';

describe('parseDevUrlAuth', () => {
  test('ignores ?token= and ?demo= when isDev is false (production)', () => {
    expect(parseDevUrlAuth('?token=secret-jwt&foo=1', false)).toEqual({
      token: null,
      cleanSearch: '?token=secret-jwt&foo=1',
      stripped: false,
    });
    expect(parseDevUrlAuth('?demo=admin', false)).toEqual({
      token: null,
      cleanSearch: '?demo=admin',
      stripped: false,
    });
  });

  test('parses ?token= in dev and strips it while preserving other params', () => {
    expect(parseDevUrlAuth('?token=dev-tok&tab=alarms', true)).toEqual({
      token: 'dev-tok',
      cleanSearch: '?tab=alarms',
      stripped: true,
    });
  });

  test('parses ?demo= in dev as demo-<role> and strips it', () => {
    expect(parseDevUrlAuth('?demo=operator', true)).toEqual({
      token: 'demo-operator',
      cleanSearch: '',
      stripped: true,
    });
  });

  test('prefers ?token= over ?demo= and strips both', () => {
    expect(parseDevUrlAuth('?demo=viewer&token=demo-explicit', true)).toEqual({
      token: 'demo-explicit',
      cleanSearch: '',
      stripped: true,
    });
  });

  test('strips empty/whitespace ?token= or ?demo= without returning a token', () => {
    expect(parseDevUrlAuth('?token=%20%20&demo=', true)).toEqual({
      token: null,
      cleanSearch: '',
      stripped: true,
    });
  });

  test('leaves unrelated query params untouched', () => {
    expect(parseDevUrlAuth('?group=active&range=1h', true)).toEqual({
      token: null,
      cleanSearch: '?group=active&range=1h',
      stripped: false,
    });
  });
});

describe('consumeDevUrlAuth', () => {
  test('does not touch history or return token when isDev is false', () => {
    const calls: Array<[unknown, string, string | URL | null | undefined]> = [];
    const hist = {
      state: { idx: 0 },
      replaceState: (data: unknown, unused: string, url?: string | URL | null) => {
        calls.push([data, unused, url]);
      },
    };
    const res = consumeDevUrlAuth(
      { pathname: '/alarms', search: '?token=leak&demo=admin', hash: '#top' },
      hist,
      false,
    );
    expect(res.token).toBeNull();
    expect(res.stripped).toBe(false);
    expect(calls).toHaveLength(0);
  });

  test('strips ?token= via history.replaceState in dev while keeping pathname, other params, and hash', () => {
    const calls: Array<[unknown, string, string | URL | null | undefined]> = [];
    const hist = {
      state: { idx: 2 },
      replaceState: (data: unknown, unused: string, url?: string | URL | null) => {
        calls.push([data, unused, url]);
      },
    };
    const res = consumeDevUrlAuth(
      { pathname: '/alarms', search: '?token=my-secret&group=active', hash: '#row-1' },
      hist,
      true,
    );
    expect(res).toEqual({
      token: 'my-secret',
      cleanSearch: '?group=active',
      stripped: true,
    });
    expect(calls).toEqual([[{ idx: 2 }, '', '/alarms?group=active#row-1']]);
  });

  test('strips ?demo= via history.replaceState in dev', () => {
    const calls: Array<[unknown, string, string | URL | null | undefined]> = [];
    const hist = {
      state: null,
      replaceState: (data: unknown, unused: string, url?: string | URL | null) => {
        calls.push([data, unused, url]);
      },
    };
    const res = consumeDevUrlAuth(
      { pathname: '/', search: '?demo=admin', hash: '' },
      hist,
      true,
    );
    expect(res.token).toBe('demo-admin');
    expect(calls).toEqual([[null, '', '/']]);
  });
});
