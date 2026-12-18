/**
 * Writes the decks the Forge benchmark plays: each reference precon as sold,
 * with its published upgrade guide applied, and with our own swaps applied.
 * Our swaps draw on the same release-date card pool the guide's author had,
 * and there are as many of them.
 *
 * Usage: tsx --tsconfig tsconfig.json scripts/evals/forge-decks.ts <out.json>
 */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_CARD_INDEX_PATH, loadCardIndex } from '@mtg/card-index/node';
import { profileCommander, upgradeSwaps } from '@mtg/commander-recs';

interface Guide { name: string; commander: string; main: Record<string, number>; adds: string[]; cuts: string[] }
type Swap = { cut: string; add: string };

const out = process.argv[2];
assert(out, 'Say where to write the decks');
const directory = join(__dirname, 'precons');
const indexPath = process.env.CARD_INDEX_PATH ?? DEFAULT_CARD_INDEX_PATH;
const index = loadCardIndex(indexPath);
const pools = JSON.parse(gunzipSync(readFileSync(join(directory, 'ixalan-pools.json.gz'))).toString()) as { release: string[] };
const known = (name: string) => {
  const card = index.byName(name);
  assert(card, `Missing from card index: ${name}`);
  return card;
};

/** One copy out, one in. Every deck stays at 99 cards. */
function apply(main: Record<string, number>, swaps: Swap[]): Record<string, number> {
  const next = { ...main };
  for (const { cut, add } of swaps) {
    assert(next[cut], `Not in the deck: ${cut}`);
    if (--next[cut]! === 0) delete next[cut];
    next[add] = (next[add] ?? 0) + 1;
  }
  assert.equal(Object.values(next).reduce((sum, n) => sum + n, 0), 99);
  return next;
}

const decks = ['ahoy', 'blood', 'explorers'].map(id => {
  const guide = JSON.parse(readFileSync(join(directory, `${id}.json`), 'utf8')) as Guide;
  const names = new Map(Object.keys(guide.main).map(name => [known(name).oracleId, name]));
  const ours = upgradeSwaps(
    index, profileCommander(index, known(guide.commander)), Object.keys(guide.main).map(known), pools.release.map(known), guide.adds.length,
  ).map(swap => ({ cut: names.get(swap.cut.oracleId)!, add: swap.add.name }));
  const theirs = guide.cuts.map((cut, i) => ({ cut, add: guide.adds[i]! }));
  assert.equal(guide.cuts.length, guide.adds.length);
  return {
    id,
    name: guide.name,
    commander: guide.commander,
    versions: {
      stock: { main: guide.main, swaps: [] as Swap[] },
      guide: { main: apply(guide.main, theirs), swaps: theirs },
      ours: { main: apply(guide.main, ours), swaps: ours },
    },
  };
});

const cardIndexSha256 = createHash('sha256').update(readFileSync(indexPath)).digest('hex');
writeFileSync(out, `${JSON.stringify({ cardIndexSha256, decks }, null, 2)}\n`);
for (const deck of decks) console.log(deck.id, Object.entries(deck.versions).map(([key, version]) => `${key} ${version.swaps.length} swaps`).join(', '));
