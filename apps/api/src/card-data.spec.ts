import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { CardIndexBuilder } from '@mtg/card-index';
import { loadAdvisorData } from '@mtg/deck-advisor/node';
import { buildApp } from './app';

it('reports the loaded card data even after the file changes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'card-status-'));
  try {
    const cardIndexPath = join(dir, 'cards.gz');
    const bytes = gzipSync(JSON.stringify(new CardIndexBuilder().build()));
    writeFileSync(cardIndexPath, bytes);
    const { data } = loadAdvisorData({ cardIndexPath, metaDir: dir, combosPath: join(dir, 'none') });
    const app = buildApp({ advisor: data });
    try {
      writeFileSync(cardIndexPath, 'different');
      const response = await app.inject({ method: 'GET', url: '/api/card-data' });
      expect(response.json().sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
      expect(response.headers['cache-control']).toBe('no-store');
    } finally { await app.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('reports missing data independently of API liveness', async () => {
  const app = buildApp();
  try {
    expect((await app.inject({ method: 'GET', url: '/api/card-data' })).statusCode).toBe(503);
  } finally { await app.close(); }
});
