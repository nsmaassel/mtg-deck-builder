/**
 * A combo whose cards are all in the deck.
 *
 * The Commander Brackets rule two-card combos out of Brackets 1 to 3. Until
 * December 2026 Bracket 3 allowed them late in the game; now no speed makes
 * one fit. Which pairs are more than a minor loop is Commander Spellbook's
 * call, not ours: their data gives every combo a tag, from how many cards it
 * needs, how much mana, and whether what it produces wins the game. The caller finds the combos (the
 * API reads their bulk data through `@mtg/combos`) and hands them in, so this
 * library needs no network.
 */
export interface ComboResult {
  /** Combo ID from Commander Spellbook */
  id: string;
  /** Cards required for this combo */
  uses: string[];
  /** Number of cards in this combo (2 = two-card combo) */
  cardCount: number;
  /**
   * How many of those cards are not the deck's commander. A commander is
   * always to hand, so the brackets' "two-card combo" is two cards besides
   * it, as Commander Spellbook's estimator counts too. Absent means none of
   * the cards is the commander.
   */
  besidesCommander?: number;
  /** Short description of what the combo produces */
  produces: string[];
  /**
   * Commander Spellbook's own rating of this combo, on the scale their
   * estimator used before December 2026: 4 for a fast combo that wins, 3 for a
   * slower one, 2 for a slow or minor one, 1 for a loop that wins nothing.
   * Absent when their data has no tag for it. `comboBracket` reads it against
   * today's brackets.
   */
  bracket?: 1 | 2 | 3 | 4;
}

/** Commander Spellbook's one-letter bracket tags, as the brackets their own estimator maps them to. */
const SPELLBOOK_TAG_BRACKET: Record<string, 1 | 2 | 3 | 4> = { R: 4, S: 3, P: 3, O: 2, C: 2, E: 1 };

export function bracketOfTag(tag: string | undefined): 1 | 2 | 3 | 4 | undefined {
  return tag === undefined ? undefined : SPELLBOOK_TAG_BRACKET[tag];
}

/**
 * The bracket a combo puts a deck in. Only two-card combos count, which is
 * all the brackets rule on. One that Commander Spellbook rates 3 or 4, or does
 * not rate, needs Bracket 4: the published rule no longer looks at how fast it
 * is. The ones they call minor, or that win nothing, are left as a note.
 */
export function comboBracket(combo: ComboResult): 1 | 2 | 4 {
  if ((combo.besidesCommander ?? combo.cardCount) > 2) return 1;
  const rated = combo.bracket ?? 3;
  return rated >= 3 ? 4 : rated as 1 | 2;
}
