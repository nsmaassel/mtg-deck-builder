/**
 * A combo whose cards are all in the deck.
 *
 * The Commander Brackets rule two-card combos out of Brackets 1 to 3. Until
 * December 2026 Bracket 3 allowed them late in the game; now no speed makes
 * one fit. Commander Spellbook's data says what each pair produces and rates
 * it. Their rating still weighs speed, so a pair they rate low is judged by
 * what it produces (`comboBracket`). The caller finds the combos (the API
 * reads their bulk data through `@mtg/combos`) and hands them in, so this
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

/** Results that end the game as they stand, or as good as: every creature in the library at once, or any spell in it. */
const ENDS_GAME =
  /\b(?:wins?|loses?) the game\b|^put (?:all|a selection of) (?:creature|permanent) cards from your library onto the battlefield|^cast any spell of your choice from your library/i;
const ENDLESS = /^(?:near-)?infinite/i;
/**
 * Endless results that do nothing until a third card makes use of them:
 * "Infinite death triggers" wants a Blood Artist.
 */
const NEEDS_A_PAYOFF =
  /\b(?:ETB|LTB|triggers|storm count|looting|rummaging|scry|self-mill|blinking|untap of|casts of|proliferate|damage to (?:most |some )?creatures|copies of instant and sorcery spells)\b/i;

/** Whether a combo's two cards are enough by themselves: they end the game, or make something endless worth having. */
function isWholeCombo(produces: string[]): boolean {
  return produces.some(result => ENDS_GAME.test(result) || (ENDLESS.test(result) && !NEEDS_A_PAYOFF.test(result)));
}

/**
 * The bracket a combo puts a deck in. Only two-card combos count, which is
 * all the brackets rule on. One that Commander Spellbook rates 3 or 4, or does
 * not rate, needs Bracket 4. So does one they rate lower for being slow, if it
 * wins or runs away with the game: the published rule no longer looks at
 * speed. What is left is a note: pairs that need a third card to matter.
 */
export function comboBracket(combo: ComboResult): 1 | 2 | 4 {
  if ((combo.besidesCommander ?? combo.cardCount) > 2) return 1;
  const rated = combo.bracket ?? 3;
  if (rated >= 3 || isWholeCombo(combo.produces)) return 4;
  return rated as 1 | 2;
}
