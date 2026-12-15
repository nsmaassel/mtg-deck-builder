/** One-shot verified refresh. Run the existing builder against a separate candidate first. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync, gunzipSync } from 'node:zlib';
import { loadAdvisorData } from '@mtg/deck-advisor/node';
import type { CardIndexFile } from '@mtg/card-index';
import { DEFAULT_CARD_INDEX_PATH } from '@mtg/card-index/node';
import { reconcile } from '../../libs/card-index/src/lib/refresh';
import { buildApp } from '../../apps/api/src/app';

const sha = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const decode = (data: Buffer): CardIndexFile => JSON.parse(gunzipSync(data).toString());
const { values } = parseArgs({ options: {
  candidate: { type: 'string' }, out: { type: 'string' }, publish: { type: 'boolean' },
  rollback: { type: 'string' }, verify: { type: 'string' },
} });
const target = resolve(values.out ?? process.env['CARD_INDEX_PATH'] ?? DEFAULT_CARD_INDEX_PATH);
const store = target + '.snapshots';
const artifact = (digest: string) => resolve(store, digest + '.gz');

async function probe(path: string, expected: string) {
  const { data } = loadAdvisorData({ cardIndexPath: path });
  const app = buildApp({ advisor: data });
  try {
    const status = await app.inject({ method: 'GET', url: '/api/card-data' });
    if (status.statusCode !== 200 || status.json().sha256 !== expected) throw new Error('Loaded checksum mismatch');
    for (const [name, result] of [['Griselbrand', 200], ['Sylvan Primordial', 422], ['Iona, Shield of Emeria', 422]] as const) {
      if (!data.index.byName(name)) throw new Error('Missing control: ' + name);
      const response = await app.inject({ method: 'POST', url: '/api/decks/build-from-commander', payload: { commanderName: name } });
      const body = response.json();
      if (response.statusCode !== result || (result === 200 && !body.powerLevel.signals.gameChangers.includes(name))
        || (result === 422 && body.error !== (name === 'Sylvan Primordial' ? 'Not a commander' : 'Commander not legal'))) {
        throw new Error('Failed Commander probe: ' + name);
      }
    }
  } finally { await app.close(); }
}

function save(bytes: Buffer) {
  const path = artifact(sha(bytes));
  if (!existsSync(path)) {
    writeFileSync(path + '.part', bytes);
    renameSync(path + '.part', path);
  }
  if (sha(readFileSync(path)) !== sha(bytes)) throw new Error('Damaged snapshot');
  return path;
}

async function refresh() {
  if (!target.endsWith('.gz') || [values.candidate, values.rollback, values.verify].filter(Boolean).length !== 1) {
    throw new Error('Choose one of --candidate FILE, --rollback SHA256 or --verify API_ORIGIN');
  }
  if (values.verify) {
    const expected = sha(readFileSync(target));
    const response = await fetch(new URL('/api/card-data', values.verify), { signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (!response.ok || (await response.json() as { sha256: string }).sha256 !== expected) {
      throw new Error('Serving API has not loaded ' + expected);
    }
    console.log(JSON.stringify({ status: 'verified', sha256: expected }));
    return;
  }
  mkdirSync(dirname(target), { recursive: true });
  const lock = target + '.lock';
  mkdirSync(lock);
  try {
    const prior = existsSync(target) ? readFileSync(target) : undefined;
    const previous = prior && decode(prior);
    let bytes: Buffer;
    let corrections: string[] = [];
    if (values.rollback) {
      if (!/^[0-9a-f]{64}$/.test(values.rollback)) throw new Error('Invalid rollback digest');
      bytes = readFileSync(artifact(values.rollback));
      if (sha(bytes) !== values.rollback) throw new Error('Damaged rollback snapshot');
      if (reconcile(decode(bytes)).length) throw new Error('Rollback snapshot needs corrections');
    } else {
      const candidate = decode(readFileSync(values.candidate!));
      if (candidate.cards.length < 30000 || candidate.tags.length < 1000) throw new Error('Incomplete bulk data');
      corrections = reconcile(candidate, previous);
      const age = Date.now() - Date.parse(candidate.cardsUpdatedAt!);
      if (values.publish && (age > 36 * 3600000 || age < 0)) throw new Error('Review source freshness');
      // Scryfall can serve the same release on successive days. Ignore build time alone.
      const same = previous && JSON.stringify({ ...candidate, builtAt: previous.builtAt }) === JSON.stringify(previous);
      bytes = same ? prior! : gzipSync(JSON.stringify(candidate), { level: 9 });
    }
    const digest = sha(bytes);
    mkdirSync(store, { recursive: true });
    const path = save(bytes);
    await probe(path, digest);
    const old = prior && sha(prior);
    const changed = old !== digest;
    if (changed && values.publish) {
      if (prior) save(prior);
      const current = existsSync(target) ? sha(readFileSync(target)) : undefined;
      if (current !== old) throw new Error('Active file changed during validation');
      writeFileSync(target + '.next', bytes);
      renameSync(target + '.next', target);
    }
    console.log(JSON.stringify({
      status: !changed ? 'unchanged' : values.publish ? 'published' : 'preview',
      sha256: digest, previous: old, corrections, cardsUpdatedAt: decode(bytes).cardsUpdatedAt,
    }));
  } finally { rmdirSync(lock); }
}

refresh().catch(error => {
  console.error(JSON.stringify({ status: 'held', reason: error.message }));
  process.exitCode = 1;
});
