import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { FORMATS, type CardIndexFile } from '@mtg/card-index';
import { checkCoverage, gameChangers, removed, iona, unbanned } from '../../../libs/card-index/src/lib/refresh';

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function fixture(): CardIndexFile {
  const ids = [...gameChangers, ...removed, iona];
  const names = new Map([[unbanned[0], 'Griselbrand'], [unbanned[1], 'Sylvan Primordial'], [iona, 'Iona, Shield of Emeria']]);
  const now = new Date().toISOString();
  const bit = 1 << FORMATS.indexOf('commander');
  return {
    version: 1, builtAt: now, cardsUpdatedAt: now, tagsUpdatedAt: now, formats: FORMATS,
    tags: Array.from({ length: 1000 }, (_, i) => ({ id: String(i), slug: 'tag-' + i })),
    cards: Array.from({ length: 30000 }, (_, i) => {
      const o = ids[i] ?? String(i);
      return {
        o, n: names.get(o) ?? 'Card ' + i, c: 2, y: 1, k: 'B', i: 'B', m: '{1}{B}',
        t: o === unbanned[0] ? 'Legendary Creature — Demon' : 'Creature — Type' + i,
        l: o === iona ? 0 : bit, b: o === iona ? bit : 0, f: gameChangers.includes(o) ? 2 : 0,
        x: 'Draw a card. ' + i, g: [i % 1000],
      };
    }),
  };
}

it('publishes, recovers a truncated target, respects the lock and binds review to the input bytes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'refresh-cli-'));
  const active = join(dir, 'active.gz');
  const candidate = join(dir, 'candidate.gz');
  const run = (...args: string[]) => spawnSync(process.execPath,
    ['--import', 'tsx', 'scripts/data/refresh-cards.ts', '--out', active, '--publish', ...args], {
      cwd: resolve(__dirname, '../../..'), encoding: 'utf8', timeout: 60000,
      env: { ...process.env, LOG_LEVEL: 'silent', META_DIR: dir, COMBOS_PATH: join(dir, 'none') },
    });
  try {
    const file = fixture();
    writeFileSync(candidate, gzipSync(JSON.stringify(file)));
    const first = run('--candidate', candidate);
    expect(first.status, first.stderr).toBe(0);
    const good = sha(readFileSync(active));
    const broken = Buffer.from('truncated');
    writeFileSync(active, broken);
    const restore = run('--rollback', good);
    expect(restore.status, restore.stderr).toBe(0);
    expect(sha(readFileSync(active))).toBe(good);
    expect(existsSync(active + '.snapshots/' + sha(broken) + '.gz')).toBe(false);
    file.cards[100]!.l |= 1;
    writeFileSync(candidate, gzipSync(JSON.stringify(file)));
    const held = run('--candidate', candidate);
    expect(held.status).toBe(1);
    expect(held.stderr).toContain('Review format legality');
    expect(sha(readFileSync(active))).toBe(good);
    const review = JSON.parse(held.stderr.trim().split('\n').at(-1)!).review;
    expect(review).toBe(good + ':' + sha(readFileSync(candidate)));
    expect(run('--candidate', candidate, '--accept-legality', good + ':' + good).status).toBe(1);
    const approved = run('--candidate', candidate, '--accept-legality', review);
    expect(approved.status, approved.stderr).toBe(0);
    expect(sha(readFileSync(active))).not.toBe(good);
    mkdirSync(active + '.lock');
    expect(run('--rollback', good).stderr).toContain('EEXIST');
    expect(existsSync(active + '.lock')).toBe(true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 180000);

it('checks a running server and rejects a different loaded digest', async () => {
  const { createServer } = await import('node:http');
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const dir = mkdtempSync(join(tmpdir(), 'refresh-verify-'));
  const active = join(dir, 'active.gz');
  const bytes = Buffer.from('loaded');
  writeFileSync(active, bytes);
  const server = createServer((_request, reply) => reply.end(JSON.stringify({ sha256: sha(bytes) })));
  try {
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP port');
    const verify = () => promisify(execFile)(process.execPath, [
      '--import', 'tsx', 'scripts/data/refresh-cards.ts', '--out', active,
      '--verify', 'http://127.0.0.1:' + address.port,
    ], { cwd: resolve(__dirname, '../../..'), timeout: 60000 });
    expect((await verify()).stdout).toContain('"verified"');
    writeFileSync(active, 'changed');
    await expect(verify()).rejects.toThrow('Serving API has not loaded');
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 130000);

it('blocks bulk losses of tag assignments, rules text and type diversity', () => {
  for (const change of [{ g: [] }, { x: '' }, { t: 'Creature' }]) {
    const file = fixture();
    for (const card of file.cards) Object.assign(card, change);
    expect(() => checkCoverage(file)).toThrow('Incomplete bulk data');
  }
});
