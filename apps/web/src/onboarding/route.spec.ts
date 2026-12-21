import { describe, it, expect, beforeEach } from 'vitest';
import { hasVisited, markVisited, parseRoute } from './route';

describe('parseRoute', () => {
  it('opens the start page for a first visit with no address', () => {
    expect(parseRoute('', { firstVisit: true }).view).toBe('start');
    expect(parseRoute('#/', { firstVisit: true }).view).toBe('start');
  });

  it('opens the deck advisor for a returning visitor with no address', () => {
    expect(parseRoute('', { firstVisit: false }).view).toBe('advisor');
  });

  it('keeps every deep link, first visit or not', () => {
    for (const firstVisit of [true, false]) {
      expect(parseRoute('#/advisor', { firstVisit }).view).toBe('advisor');
      expect(parseRoute('#/commander', { firstVisit }).view).toBe('commander');
      expect(parseRoute('#/start', { firstVisit }).view).toBe('start');
      expect(parseRoute('#/commander/', { firstVisit }).view).toBe('commander');
    }
  });

  it('reads the options after the path', () => {
    const route = parseRoute('#/commander?commander=Krenko%2C%20Mob%20Boss', { firstVisit: false });
    expect(route.view).toBe('commander');
    expect(route.params.get('commander')).toBe('Krenko, Mob Boss');
    expect(parseRoute('#/advisor?try=sample', { firstVisit: true }).params.get('try')).toBe('sample');
  });

  it('treats an address it does not know like no address', () => {
    expect(parseRoute('#/nowhere', { firstVisit: true }).view).toBe('start');
    expect(parseRoute('#/nowhere', { firstVisit: false }).view).toBe('advisor');
  });
});

describe('visited flag', () => {
  beforeEach(() => localStorage.clear());

  it('remembers that this browser has used a tool', () => {
    expect(hasVisited()).toBe(false);
    markVisited();
    expect(hasVisited()).toBe(true);
  });
});
