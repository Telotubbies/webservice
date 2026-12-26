import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Crossfade } from './Crossfade';
import { ActionButton, BirdMascot, CopyButton, ElasticScroll, HoldToConfirm, RollingNumber, SwipeAction, ValueFlash, burstVectors, canStartHold, connectorFill, holdProgress, isTouchSwipe, motionAllowed, revealRadius, rubber, stackLayers, swipeOpens } from './index';

describe('motion primitives logic', () => {
  test('holdProgress clamps and reaches 1 at duration', () => {
    expect(holdProgress(-5)).toBe(0);
    expect(holdProgress(600)).toBeCloseTo(0.5);
    expect(holdProgress(1200)).toBe(1);
    expect(holdProgress(9999)).toBe(1);
  });
  test('canStartHold rejects non-primary buttons and disabled state', () => {
    expect(canStartHold(0, false)).toBe(true);
    expect(canStartHold(2, false)).toBe(false);
    expect(canStartHold(1, false)).toBe(false);
    expect(canStartHold(0, true)).toBe(false);
  });
  test('swipeOpens only past the threshold, leftwards', () => {
    expect(swipeOpens(-20, 96)).toBe(false);
    expect(swipeOpens(-40, 96)).toBe(true);
    expect(swipeOpens(50, 96)).toBe(false);
  });
  test('isTouchSwipe ignores mouse and pen clicks', () => {
    expect(isTouchSwipe('touch')).toBe(true);
    expect(isTouchSwipe('mouse')).toBe(false);
    expect(isTouchSwipe('pen')).toBe(false);
  });
  test('stackLayers caps at 3 and floors at 0', () => {
    expect([0, 1, 2, 5, -1].map(stackLayers)).toEqual([0, 1, 2, 3, 0]);
  });
  test('motionAllowed needs full pref and no OS reduce', () => {
    expect(motionAllowed('full', false)).toBe(true);
    expect(motionAllowed('calm', false)).toBe(false);
    expect(motionAllowed('full', true)).toBe(false);
  });
  test('rubber is bounded and signed', () => {
    expect(rubber(0)).toBe(0);
    expect(rubber(1000)).toBeLessThanOrEqual(72);
    expect(rubber(-30)).toBeLessThan(0);
  });
  test('connectorFill, revealRadius, burstVectors', () => {
    expect([0, 1, 2].map((i) => connectorFill(i, 1))).toEqual([1, 1, 0]);
    expect(revealRadius(0, 0, 300, 400)).toBe(500);
    expect(burstVectors(4)[0]).toEqual({ x: 28, y: 0 });
  });
  test('SwipeAction hides inline fallback button when hideFallbackButton is true and uses semantic danger token', () => {
    const shown = renderToStaticMarkup(createElement(SwipeAction, { actionLabel: 'Ack', onAction: () => {}, children: 'Row' }));
    const hidden = renderToStaticMarkup(createElement(SwipeAction, { actionLabel: 'Ack', onAction: () => {}, hideFallbackButton: true, children: 'Row' }));
    expect((shown.match(/<button/g) ?? []).length).toBe(2);
    expect((hidden.match(/<button/g) ?? []).length).toBe(1);
    expect(hidden).toContain('aria-hidden="true"');
    expect(shown).toContain('bg-[var(--color-danger)]');
    expect(shown).toContain('text-on-accent');
    expect(shown).not.toContain('bg-red-700');
  });
  test('HoldToConfirm renders touch-none, select-none, and disabled attribute', () => {
    const html = renderToStaticMarkup(createElement(HoldToConfirm, { onConfirm: () => {}, disabled: true, children: 'Stop' }));
    expect(html).toContain('touch-none');
    expect(html).toContain('select-none');
    expect(html).toContain('touch-action:none');
    expect(html).toContain('disabled=""');
  });
  test('Crossfade marks only the hidden layer as inert', () => {
    const showA = renderToStaticMarkup(createElement(Crossfade, { showB: false, a: 'LayerA', b: 'LayerB' }));
    expect(showA).toMatch(/aria-hidden="false"[^>]*>LayerA/);
    expect(showA).not.toMatch(/inert=""[^>]*>LayerA/);
    expect(showA).toMatch(/aria-hidden="true"[^>]*inert=""[^>]*>LayerB/);

    const showB = renderToStaticMarkup(createElement(Crossfade, { showB: true, a: 'LayerA', b: 'LayerB' }));
    expect(showB).toMatch(/aria-hidden="true"[^>]*inert=""[^>]*>LayerA/);
    expect(showB).toMatch(/aria-hidden="false"[^>]*>LayerB/);
    expect(showB).not.toMatch(/inert=""[^>]*>LayerB/);
  });
  test('ElasticScroll is keyboard-focusable', () => {
    const html = renderToStaticMarkup(createElement(ElasticScroll, { children: 'Items' }));
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('focus-visible:outline-2');
  });
  test('BirdMascot renders decorative SVG with mood and size', () => {
    const calm = renderToStaticMarkup(createElement(BirdMascot, { mood: 'calm', size: 64 }));
    expect(calm).toContain('<svg');
    expect(calm).toContain('aria-hidden="true"');
    expect(calm).toContain('width="64"');
    expect(calm).toContain('data-mood="calm"');
    expect(calm).toContain('var(--color-blue)');

    const offline = renderToStaticMarkup(createElement(BirdMascot, { mood: 'offline' }));
    expect(offline).toContain('data-mood="offline"');
    expect(offline).toContain('width="56"');
    expect(offline).toContain('<line');
  });
  test('RollingNumber renders tabular-nums with full numeric value and stationary punctuation', () => {
    const html = renderToStaticMarkup(createElement(RollingNumber, { value: '42.8 kPa' }));
    expect(html).toContain('tabular-nums');
    expect(html).toContain('42.8 kPa');
    expect(html).toContain('.');
  });
  test('ValueFlash renders children with invisible overlay on initial mount', () => {
    const html = renderToStaticMarkup(createElement(ValueFlash, { trigger: 10, tone: 'warn' }, '10 bar'));
    expect(html).toContain('10 bar');
    expect(html).toContain('opacity:0');
    expect(html).toContain('pointer-events-none');
  });
  test('ActionButton renders idle, busy, ok, and err states with proper a11y', () => {
    const idle = renderToStaticMarkup(createElement(ActionButton, { state: 'idle', idleLabel: 'Save' }));
    expect(idle).toContain('Save');
    expect(idle).not.toContain('aria-busy="true"');

    const busy = renderToStaticMarkup(createElement(ActionButton, { state: 'busy', idleLabel: 'Save', busyLabel: 'Saving…' }));
    expect(busy).toContain('Saving…');
    expect(busy).toContain('aria-busy="true"');
    expect(busy).toContain('disabled=""');

    const okHtml = renderToStaticMarkup(createElement(ActionButton, { state: 'ok', idleLabel: 'Save', okLabel: 'Saved' }));
    expect(okHtml).toContain('Saved');
    expect(okHtml).toContain('<svg');

    const err = renderToStaticMarkup(createElement(ActionButton, { state: 'err', idleLabel: 'Save', errLabel: 'Retry' }));
    expect(err).toContain('Retry');
    expect(err).toContain('var(--color-danger)');
  });
  test('CopyButton renders accessible button and live status region', () => {
    const html = renderToStaticMarkup(createElement(CopyButton, { text: 'TAG-01', label: 'Copy tag', copiedLabel: 'Tag copied' }));
    expect(html).toContain('aria-label="Copy tag"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });
});
