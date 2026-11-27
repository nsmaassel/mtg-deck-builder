import type { CardIndex, IndexedCard } from '@mtg/card-index';
import { byScore, scoreFor } from './recommend';
import { RECOMMENDATION_SLOTS } from './types';
import type { CommanderProfile, Recommendation } from './types';

/** Compare cards within a role. The caller supplies the eligible (or owned) additions. */
export function upgradeSwaps(
  index: CardIndex,
  profile: CommanderProfile,
  main: readonly IndexedCard[],
  candidates: Iterable<IndexedCard>,
  limit: number,
): Array<{ add: Recommendation; cut: Recommendation }> {
  const inDeck = new Set(main.map(card => card.oracleId));
  function ranked(cards: Iterable<IndexedCard>, adding: boolean) {
    const seen = new Set<string>();
    const picks: Recommendation[] = [];
    for (const card of cards) {
      if (seen.has(card.oracleId) || (adding && inDeck.has(card.oracleId))) continue;
      seen.add(card.oracleId);
      const pick = scoreFor(index, profile, card);
      if (pick) picks.push(pick);
    }
    return picks.sort(byScore);
  }

  const adds = ranked(candidates, true);
  const cuts = ranked(main, false).reverse();
  const swaps = RECOMMENDATION_SLOTS.flatMap(slot => {
    const weakest = cuts.filter(card => card.slot === slot);
    const strongest = adds.filter(card => card.slot === slot);
    return weakest.flatMap((cut, i) => {
      const add = strongest[i];
      return add && add.score > cut.score ? [{ add, cut }] : [];
    });
  });
  const gain = (swap: typeof swaps[number]) => swap.add.score - swap.cut.score;
  return swaps.sort((a, b) => gain(b) - gain(a) || byScore(a.add, b.add)).slice(0, Math.max(0, limit));
}
