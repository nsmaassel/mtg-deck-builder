import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { DEFAULT_CARD_INDEX_PATH, loadCardIndex } from '@mtg/card-index/node';
import { profileCommander, upgradeSwaps } from '@mtg/commander-recs';

const directory = join(__dirname, 'precons');
const indexPath = process.env.CARD_INDEX_PATH ?? DEFAULT_CARD_INDEX_PATH;
const index = loadCardIndex(indexPath);
const digest = createHash('sha256').update(readFileSync(indexPath)).digest('hex');
const pools: { expansion: string; release: string[]; later: string[]; binder: string[] } =
  JSON.parse(gunzipSync(readFileSync(process.argv[2] ?? join(directory, 'ixalan-pools.json.gz'))).toString());
function resolveCard(name: string) {
  const card = index.byName(name);
  assert(card, 'Missing from card index: ' + name);
  return card;
}

interface Guide {
  name: string;
  commander: string;
  main: Record<string, number>;
  adds: string[];
  cuts: string[];
}

const binder = new Set(pools.binder);
const release = new Set(pools.release);
// A set-level release date once admitted these later cards through reprints.
assert(!release.has('Demand Answers') && !release.has('Lazotep Quarry'));
if (pools.expansion === 'MKM') assert(pools.later.includes('Demand Answers'));
const expanded = [...pools.release, ...pools.later];
assert.equal(new Set(expanded).size, expanded.length);
console.log('Card index SHA-256', digest);
for (const file of ['ahoy', 'blood', 'explorers']) {
  const guide: Guide = JSON.parse(readFileSync(join(directory, file + '.json'), 'utf8'));
  const commander = resolveCard(guide.commander);
  const profile = profileCommander(index, commander);
  assert.equal(Object.values(guide.main).reduce((total, n) => total + n, 0), 99);
  const main = Object.keys(guide.main).map(resolveCard);
  const stock = new Set(main.map(card => card.oracleId));
  const adds = new Set(guide.adds.map(name => resolveCard(name).oracleId));
  const cuts = new Set(guide.cuts.map(name => resolveCard(name).oracleId));
  assert([...cuts].every(id => stock.has(id)));
  assert([...adds].every(id => !stock.has(id)));
  assert(main.every(card => release.has(card.name)) && release.has(commander.name));
  assert(guide.adds.every(name => release.has(resolveCard(name).name)));
  for (const owned of [false, true]) {
    let previous: string[] = [];
    for (const later of [false, true]) {
      const names = (later ? expanded : pools.release).filter(name => !owned || binder.has(name));
      const candidates = names.map(resolveCard);
      const eligible = new Set(candidates.map(card => card.oracleId));
      const swaps = upgradeSwaps(index, profile, main, candidates, guide.adds.length);
      assert(swaps.length > 0 && swaps.length <= guide.adds.length);
      const addHits = swaps.filter(swap => adds.has(swap.add.oracleId)).length;
      const cutHits = swaps.filter(swap => cuts.has(swap.cut.oracleId)).length;
      const eligibleGuideAdds = [...adds].filter(id => eligible.has(id)).length;
      if (owned) assert(eligibleGuideAdds < adds.size, 'Binder must withhold some guide picks');
      console.log('\n', guide.name, owned ? 'binder' : 'all', later ? '+ ' + pools.expansion : 'release');
      console.log(swaps.length, 'swaps;', addHits + '/' + eligibleGuideAdds, 'eligible guide adds;', cutHits + '/' + cuts.size, 'guide cuts');
      const picks = swaps.map(swap => swap.add.name);
      assert.equal(new Set(picks).size, swaps.length);
      assert.equal(new Set(swaps.map(swap => swap.cut.oracleId)).size, swaps.length);
      for (const { add, cut } of swaps) {
        assert(eligible.has(add.oracleId) && !stock.has(add.oracleId) && stock.has(cut.oracleId));
        assert(add.oracleId !== commander.oracleId && add.slot === cut.slot && add.score > cut.score);
        const card = resolveCard(add.name);
        assert(card.legal.includes('commander') && card.colorIdentity.every(color => commander.colorIdentity.includes(color)));
        console.log(' ', cut.name, '→', add.name, '(' + add.slot + '):', add.reasons.join('. '));
      }
      if (later) {
        console.log('Entered:', picks.filter(name => !previous.includes(name)).join(', ') || 'none');
        console.log('Displaced:', previous.filter(name => !picks.includes(name)).join(', ') || 'none');
      }
      previous = picks;
    }
  }
}
