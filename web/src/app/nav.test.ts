import { describe, expect, test } from 'bun:test';
import { activeGroup, isItAdmin, NAV, navForRole } from './nav';

const IT_APM_ROUTES = [
  '/incidents',
  '/teams',
  '/traces',
  '/processes',
  '/sessions',
  '/synthetics',
  '/catalog',
  '/errors',
  '/assistant',
];

const routesOf = (groups: typeof NAV) => groups.flatMap((g) => g.items.map((i) => i.to));

describe('navForRole (Modern SCADA vs IT-APM gating)', () => {
  test('hides all 9 IT-APM routes from operator and viewer', () => {
    for (const role of ['viewer', 'operator']) {
      const routes = routesOf(navForRole(role, role === 'operator'));
      for (const r of IT_APM_ROUTES) {
        expect(routes).not.toContain(r);
      }
      // Core SCADA routes stay visible
      expect(routes).toContain('/');
      expect(routes).toContain('/overview');
      expect(routes).toContain('/live');
      expect(routes).toContain('/alarms');
      expect(routes).toContain('/dashboards');
    }
  });

  test('shows enabled IT-APM routes for admin and owner', () => {
    const enabledItApm = routesOf(NAV).filter((r) => IT_APM_ROUTES.includes(r));
    for (const role of ['admin', 'owner']) {
      const routes = routesOf(navForRole(role, true));
      for (const r of enabledItApm) {
        expect(routes).toContain(r);
      }
    }
  });

  test('isItAdmin matches only admin and owner', () => {
    expect(isItAdmin('admin')).toBe(true);
    expect(isItAdmin('owner')).toBe(true);
    expect(isItAdmin('operator')).toBe(false);
    expect(isItAdmin('viewer')).toBe(false);
  });

  test('activeGroup resolves longest matching route', () => {
    expect(activeGroup('/')).toBe('nav.plantTwin');
    expect(activeGroup('/production/stops')).toBe('nav.production');
    expect(activeGroup('/alarms/quality')).toBe('nav.alarms');
  });
});
