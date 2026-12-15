import { describe, expect, it } from 'vitest';
import { FORMATS, type CardIndexFile } from './types';
import { reconcile, gameChangers, removed, unbanned, iona } from './refresh';

const mask = 1 << FORMATS.indexOf('commander');
function snapshot(): CardIndexFile {
  return {
    version: 1, builtAt: '2026-12-14T20:17:08Z', cardsUpdatedAt: '2026-12-14T10:06:26.010+00:00',
    tagsUpdatedAt: '2026-12-14T10:00:33Z', formats: FORMATS, tags: [{ id: '1', slug: 'a' }],
    cards: [...gameChangers, ...removed, iona].map(o => ({
      o, n: o, c: 1, t: 'Creature', y: 1, l: o === iona ? 1 : mask | 1,
      b: o === iona ? mask : 0, f: gameChangers.includes(o) ? 2 : 0,
    })),
  };
}

describe('reviewed Commander update', () => {
  it('repairs the announcement-day file while preserving other formats and flags', () => {
    const file = snapshot();
    for (const c of file.cards.filter(c => unbanned.includes(c.o))) {
      c.l = 1; c.b = mask | 2; c.f = 1;
    }
    file.cards.find(c => c.o === removed[0])!.f = 2;
    const changes = reconcile(file);
    expect(changes.length).toBe(3);
    expect(file.cards.find(c => c.o === unbanned[0])).toMatchObject({ l: mask | 1, b: 2, f: 3 });
    expect(reconcile(file)).toEqual([]);
    expect(file.cards.filter(c => (c.f ?? 0) & 2)).toHaveLength(59);
  });

  it('holds a later reversal, an extra Game Changer, and a missing control', () => {
    const later = snapshot();
    later.cardsUpdatedAt = '2026-12-15T10:00:00Z';
    expect(reconcile(later)).toEqual([]);
    later.cards.find(c => c.o === unbanned[0])!.f = 0;
    expect(() => reconcile(later)).toThrow('Review Commander rules');
    const file = snapshot();
    file.cards.push({ ...file.cards[0]!, o: 'unexpected' });
    expect(() => reconcile(file)).toThrow('Review Commander rules');
    const missing = snapshot();
    missing.cards.pop();
    expect(() => reconcile(missing)).toThrow('Missing rule control');
  });

  it('rejects duplicate IDs, older source data and unexplained bans across formats', () => {
    const previous = snapshot();
    const file = snapshot();
    file.cards.push(file.cards[0]!);
    expect(() => reconcile(file, previous)).toThrow('Duplicate Oracle ID');
    file.cards.pop();
    file.cards[0]!.b = 2;
    expect(() => reconcile(file, previous)).toThrow('Review format legality');
    file.cards[0]!.b = 0;
    delete previous.cardsUpdatedAt;
    expect(() => reconcile(file, previous)).toThrow('Undated previous');
    previous.cardsUpdatedAt = '2026-12-15T10:00:00Z';
    expect(() => reconcile(file, previous)).toThrow('Source timestamp regressed');
  });
});
