import type { DeckCard, DeckList, DeckAnalysis } from '@mtg/deck-builder';
import type { BracketFinding } from './method.js';
import { comboBracket } from './combos.js';
import { PERMANENT_FAST_MANA } from './fast-mana.js';
import type { ComboResult } from './combos.js';

/**
 * Minimal card shape needed for swap suggestions.
 * Callers pass this in; a `Recommendation` from @mtg/commander-recs fits as it is.
 */
export interface SwapCandidate {
  name: string;
  /** 0–1, from Scryfall's EDHREC rank: how widely played across Commander, not with this commander */
  popularity: number;
  /** 0–1: how well the card works with this commander */
  synergy?: number;
  /** Deck slot the card fills (e.g. 'ramp', 'draw', 'interaction', 'synergy') */
  slot: string;
  /** On the Commander Game Changers list, per Scryfall's card data */
  gameChanger?: boolean;
  /** What the card does that the brackets single out, from Scryfall's Tagger tags */
  traits?: string[];
}

export type Bracket = 1 | 2 | 3 | 4 | 5;
/** The names Wizards gave the brackets on December 14, 2026. */
export type BracketLabel = 'Exhibition' | 'Battlecruiser' | 'Clash' | 'High-Power' | 'Unlimited';

export interface PowerLevelSignals {
  /** Cards in the deck that are on the Commander Game Changers list, as Scryfall's card data marks them */
  gameChangers: string[];
  /** Those of the Game Changers that Wizards lists as permanent fast mana (`fast-mana.ts`) */
  permanentFastMana: string[];
  /** Cheap tutors that find any card (Scryfall's Tagger tag `tutor-card`, mana value 2 or less) */
  tutors: string[];
  /** Mass land denial, by Scryfall's Tagger tag of that name */
  massLandDenial: string[];
  /** Cards that take an extra turn, by Scryfall's Tagger tag */
  extraTurns: string[];
  /** Average CMC of non-land cards with known mana cost */
  avgCmc: number;
  /** Number of interaction cards (removal + counterspells) */
  interactionCount: number;
  /** Percent of the cards we would pick for this commander, with every card available, that the deck includes. Shown, not scored. */
  topPicksCoverage: number;
  /**
   * 0–100: how widely played the deck's spells are across Commander, on average
   * (Scryfall's EDHREC rank). A stand-in for how tuned a list is when it has no
   * Game Changers, tutors or combos to go by. It is about the deck's own cards,
   * so a strong list is not marked down for differing from our picks.
   */
  averagePopularity: number;
  /** Ratio of cheap ramp (mana value 0 or 1) to total ramp. Not the official fast-mana category: Sol Ring counts here. */
  fastManaRatio: number;
  /** Combo lines in the deck, from Commander Spellbook's data (empty when the caller supplied none) */
  combos: ComboResult[];
  /** Two-card combos that Brackets 1 to 3 rule out (see `comboBracket`) */
  twoCardComboCount: number;
}

/** A ranked alternative to a card being removed to lower bracket */
export interface SwapAlternative {
  name: string;
  /** 0–1, from Scryfall's EDHREC rank — higher = more widely played across Commander */
  popularity: number;
  /** 0–1 — how well this card works with this commander */
  synergy?: number;
  slot: string;
}

/** One specific swap: remove a high-power card, add one of the alternatives */
export interface SwapSuggestion {
  /** The card to remove from the deck */
  remove: string;
  /** Human-readable reason why this card raises the bracket */
  removeReason: string;
  /** Which deck slot this card occupies */
  removeSlot: string;
  /**
   * Ranked replacement candidates (up to 3) from the recommendations for this commander.
   * Empty if no candidate pool was provided at assessment time.
   */
  alternatives: SwapAlternative[];
}

export interface PowerLevelResult {
  /** Official WotC Commander Bracket (1–5) */
  bracket: Bracket;
  /** Derived 1–10 community scale (bracket × ~2, with nuance) */
  score: number;
  /** Plain-English bracket label */
  label: BracketLabel;
  /** Individual signals used to compute the bracket */
  signals: PowerLevelSignals;
  /**
   * Plain-English explanation of why the deck scored this bracket.
   * Each string is a single reason: the text of `findings`, in order.
   */
  explanation: string[];
  /**
   * The same reasons, each marked as a rule of the published brackets or as
   * our own estimate, with the bracket it puts the deck in.
   */
  findings: BracketFinding[];
  /**
   * The bracket the user requested to target (may differ from actual bracket).
   * Present only when a target was provided.
   */
  targetBracket?: Bracket;
  /**
   * Specific swap suggestions for reaching `targetBracket`.
   * Each entry names a card to remove + ranked alternatives.
   * Only present when targetBracket differs from actual bracket.
   */
  targetSuggestions?: SwapSuggestion[];
}

const BRACKET_LABELS: Record<Bracket, BracketLabel> = {
  1: 'Exhibition',
  2: 'Battlecruiser',
  3: 'Clash',
  4: 'High-Power',
  5: 'Unlimited',
};

/**
 * Maps bracket to a 1–10 community power level range.
 * Returns the midpoint of the range for display.
 */
const BRACKET_TO_SCORE: Record<Bracket, number> = {
  1: 2,
  2: 4,
  3: 6,
  4: 8,
  5: 10,
};

/**
 * Assesses the power level of a built deck using the Official Commander Brackets
 * framework (Wizards of the Coast; see `method.ts`). Returns bracket 1–5, a derived 1–10 score, and a
 * plain-English explanation of every signal that influenced the result.
 *
 * @param deck             The built deck list (100 cards)
 * @param analysis         The DeckAnalysis from buildDeck()
 * @param targetBracket    Optional — if provided, generates swap suggestions
 * @param swapCandidates   Optional — recommended cards NOT in the deck, used to
 *                         populate swap alternatives in targetSuggestions
 * @param combos           Optional — combo lines whose cards are all in the deck.
 *                         Without them the assessment goes by the other signals.
 */
export function assessPowerLevel(
  deck: DeckList,
  analysis: DeckAnalysis,
  targetBracket?: Bracket,
  swapCandidates?: SwapCandidate[],
  combos: ComboResult[] = [],
): PowerLevelResult {
  return _assess(deck, analysis, combos, targetBracket, swapCandidates);
}

function _assess(
  deck: DeckList,
  analysis: DeckAnalysis,
  combos: ComboResult[],
  targetBracket?: Bracket,
  swapCandidates?: SwapCandidate[],
): PowerLevelResult {
  const allCards = [deck.commander, ...Object.values(deck.slots).flat()];

  // --- Collect signals ---
  const withTrait = (trait: NonNullable<DeckCard['traits']>[number]) =>
    allCards.filter(c => c.traits?.includes(trait)).map(c => c.name);
  const gameChangers = allCards.filter(c => c.gameChanger).map(c => c.name);
  const permanentFastMana = gameChangers.filter(name => PERMANENT_FAST_MANA.has(name));

  const interactionCount = (deck.slots['interaction'] ?? []).length;

  // Ramp cards with CMC 0 or 1
  const rampCards = deck.slots['ramp'] ?? [];
  const fastManaCount = rampCards.filter(c => c.cmc <= 1).length;
  const fastManaRatio = rampCards.length > 0 ? fastManaCount / rampCards.length : 0;

  const twoCardComboCount = combos.filter(c => comboBracket(c) >= 4).length;

  const signals: PowerLevelSignals = {
    gameChangers,
    permanentFastMana,
    tutors: withTrait('tutor'),
    massLandDenial: withTrait('mass-land-denial'),
    extraTurns: withTrait('extra-turn'),
    avgCmc: analysis.averageCmc,
    interactionCount,
    topPicksCoverage: analysis.topPicksCoveragePercent,
    averagePopularity: analysis.averagePopularityPercent,
    fastManaRatio,
    combos,
    twoCardComboCount,
  };

  // --- Determine bracket ---
  const findings = bracketFindings(signals);
  const bracket = findings.reduce<Bracket>((top, finding) => (finding.bracket > top ? finding.bracket : top), 1);

  // --- Target bracket suggestions ---
  let targetSuggestions: SwapSuggestion[] | undefined;
  if (targetBracket !== undefined && targetBracket !== bracket) {
    targetSuggestions = buildSuggestions(signals, findings, deck, bracket, targetBracket, swapCandidates);
  }

  return {
    bracket,
    score: BRACKET_TO_SCORE[bracket],
    label: BRACKET_LABELS[bracket],
    signals,
    explanation: findings.map(finding => finding.text),
    findings,
    targetBracket,
    targetSuggestions,
  };
}

/**
 * The numbers our own estimate goes by. `method.ts` prints them for people,
 * so what the app says about itself cannot drift from what it does.
 */
export const ESTIMATE = {
  /** Game Changers Bracket 3 allows, as published. None of them may be permanent fast mana. */
  gameChangersAllowedAt3: 3,
  /** Game Changers Bracket 4 allows, as published. */
  gameChangersAllowedAt4: 6,
  /** How many of those may be permanent fast mana, as published. */
  fastManaAllowedAt4: 3,
  /**
   * Extra-turn cards from which a deck reads as meaning to take several turns.
   * Wizards' rule of thumb: more than one such card.
   */
  extraTurnsIntended: 2,
  /** Average popularity (0–100) at or above which a list with nothing else to go by counts as well tuned. */
  staplesWellTuned: 40,
  /** The same, for a list whose ramp is mostly fast mana. */
  staplesWithFastMana: 35,
  /**
   * Below this a list is casual. Set on Wizards' own preconstructed decks,
   * which they built as the Bracket 2 baseline of the time (`scripts/eval-brackets.ts`):
   * the decks since 2023 average 20–39 with nine in ten at 24 or more; the
   * decks of 2011–2019 sit around 22 and mostly fall below.
   */
  staplesCasual: 24,
} as const;

/** How many Game Changers a bracket allows, and how many of them may be permanent fast mana, as published. */
export function gameChangersAllowed(bracket: Bracket): { gameChangers: number; fastMana: number } {
  if (bracket === 5) return { gameChangers: Infinity, fastMana: Infinity };
  if (bracket === 4) return { gameChangers: ESTIMATE.gameChangersAllowedAt4, fastMana: ESTIMATE.fastManaAllowedAt4 };
  return { gameChangers: bracket === 3 ? ESTIMATE.gameChangersAllowedAt3 : 0, fastMana: 0 };
}

/**
 * Every reason the deck has for sitting in a bracket. The deck's bracket is
 * the highest one named.
 *
 * Rules first: what the published brackets rule out below a certain bracket
 * (Game Changers, permanent fast mana, mass land denial, two-card combos).
 * Then our own estimate, for what the published brackets leave to the table:
 * how tuned a list is, whether extra turns are meant to pile up, and which
 * lists within the Bracket 4 card counts are still too fast for it. Of the
 * estimates about how tuned the list is, one is reported, the highest that
 * holds.
 */
function bracketFindings(signals: PowerLevelSignals): BracketFinding[] {
  const gc = signals.gameChangers.length;
  const fastMana = signals.permanentFastMana.length;
  const tutors = signals.tutors.length;
  const { avgCmc, fastManaRatio, averagePopularity, twoCardComboCount } = signals;
  const findings: BracketFinding[] = [];
  const names = (cards: string[]) => cards.join(', ');
  const s = (n: number) => (n === 1 ? '' : 's');

  // --- What the published brackets rule out ---
  if (gc > ESTIMATE.gameChangersAllowedAt4) {
    findings.push({
      basis: 'rule',
      bracket: 5,
      text: `${gc} Game Changers (${names(signals.gameChangers)}): Bracket 4 allows ${ESTIMATE.gameChangersAllowedAt4}`,
    });
  } else if (gc > ESTIMATE.gameChangersAllowedAt3) {
    findings.push({
      basis: 'rule',
      bracket: 4,
      text: `${gc} Game Changers (${names(signals.gameChangers)}): Bracket 3 allows ${ESTIMATE.gameChangersAllowedAt3}`,
    });
  } else if (gc >= 1) {
    findings.push({
      basis: 'rule',
      bracket: 3,
      text: `${gc} Game Changer${s(gc)} (${names(signals.gameChangers)}): Brackets 1 and 2 allow none`,
    });
  }
  if (fastMana > 0) {
    const tooMany = fastMana > ESTIMATE.fastManaAllowedAt4;
    findings.push({
      basis: 'rule',
      bracket: tooMany ? 5 : 4,
      text: `${fastMana} permanent fast-mana Game Changer${s(fastMana)} (${names(signals.permanentFastMana)}): ${
        tooMany ? `Bracket 4 allows ${ESTIMATE.fastManaAllowedAt4}` : 'Bracket 3 allows none'}`,
    });
  }
  if (signals.massLandDenial.length > 0) {
    findings.push({
      basis: 'rule',
      bracket: 5,
      text: `Mass land denial (${names(signals.massLandDenial)}): Brackets 1 to 4 rule it out`,
    });
  }
  const ruledOut = signals.combos.filter(combo => comboBracket(combo) === 4);
  const minor = signals.combos.filter(combo => comboBracket(combo) === 2);
  const pieces = (combo: ComboResult) => combo.uses.join(' + ');
  if (ruledOut.length > 0) {
    findings.push({
      basis: 'rule',
      bracket: 4,
      text: `${ruledOut.length} two-card combo${s(ruledOut.length)} (${pieces(ruledOut[0]!)}${ruledOut.length > 1 ? ', …' : ''}): Brackets 1 to 3 rule out combos you mean to play. If it is there by accident, agree with the table not to win with it`,
    });
  }

  // --- Our own estimate ---
  const played = `Its spells average ${averagePopularity} out of 100 for how widely they are played across Commander`;
  const estimate = (bracket: Bracket, text: string) => findings.push({ basis: 'estimate', bracket, text });
  const lowCurve = (below: number) => avgCmc > 0 && avgCmc < below;

  // The brackets go by whether a player means to take several extra turns, which a list cannot say.
  // More than one such card is the sign Wizards gives; a single one is fine anywhere.
  if (signals.extraTurns.length >= ESTIMATE.extraTurnsIntended) {
    estimate(4, `${signals.extraTurns.length} extra-turn cards (${names(signals.extraTurns)}): Brackets 1 to 3 rule out meaning to take several extra turns, and Wizards' rule of thumb is one such card per deck`);
  }
  if (minor.length > 0 && ruledOut.length === 0) {
    estimate(2, `${minor.length} minor two-card combo${s(minor.length)} (${pieces(minor[0]!)}${minor.length > 1 ? ', …' : ''}): it may need a third card to win. If winning with it is your plan, the deck belongs in Bracket 4`);
  }

  if (gc >= 6 && tutors >= 2 && lowCurve(2.0)) {
    estimate(5, `Reads as a Bracket 5 deck: ${gc} Game Changers, ${tutors} cheap tutors that find any card, average mana value ${avgCmc}`);
  } else if (twoCardComboCount >= 2 && tutors >= 2 && lowCurve(2.5)) {
    estimate(5, `${twoCardComboCount} two-card combos with ${tutors} cheap tutors to find them, average mana value ${avgCmc}: reads as a Bracket 5 deck`);
  } else if (gc >= 2 && tutors >= 2) {
    estimate(4, `${gc} Game Changers with ${tutors} cheap tutors (${names(signals.tutors)}) to find them: consistent early power`);
  } else if (lowCurve(2.2) && gc >= 2) {
    estimate(4, `Very low average mana value (${avgCmc}) with ${gc} Game Changers: likely high-power`);
  } else if (tutors >= 2) {
    estimate(3, `${tutors} cheap tutors that find any card (${names(signals.tutors)}): the deck finds its best cards every game`);
  } else if (fastManaRatio > 0.5 && averagePopularity >= ESTIMATE.staplesWithFastMana) {
    estimate(3, `${Math.round(fastManaRatio * 100)}% of its ramp costs one mana or less. ${played}`);
  } else if (averagePopularity >= ESTIMATE.staplesWellTuned) {
    // With no Game Changers, tutors or combos to go by, how widely played the
    // deck's spells are stands in for how tuned it is. Measured on real builds:
    // the best list for a commander averages 41–50, a list from a large
    // collection 33–45, from a starter collection 28–38.
    estimate(3, `${played}: a well-tuned list`);
  } else if (averagePopularity >= ESTIMATE.staplesCasual) {
    estimate(2, played);
  } else {
    estimate(1, `${played}: casual`);
  }

  // Rules first, then the estimate; within each, the reason that decides the bracket leads.
  return findings.sort(
    (a, b) => Number(b.basis === 'rule') - Number(a.basis === 'rule') || b.bracket - a.bracket,
  );
}

function buildSuggestions(
  signals: PowerLevelSignals,
  findings: BracketFinding[],
  deck: DeckList,
  current: Bracket,
  target: Bracket,
  candidates?: SwapCandidate[],
): SwapSuggestion[] {
  const suggestions: SwapSuggestion[] = [];
  const allDeckCards = [deck.commander, ...Object.values(deck.slots).flat()];

  // Build a lookup: card name (lower) → slot name
  const cardSlotMap = new Map(allDeckCards.map(c => [c.name.toLowerCase(), c.slot]));

  // Build candidate index: slot → ranked candidates (not in deck, nothing the target counts against it)
  const candidatesBySlot = buildCandidateIndex((candidates ?? []).filter(c => !countsAgainst(c, target)), cardSlotMap);
  const allowed = gameChangersAllowed(target);

  if (target < current) {
    // ── Power DOWN: what the target rules out first, then cheap tutors ─────
    const suggest = (cardName: string, removeReason: string) => {
      // The deck is built around its commander: what that card rules out cannot be swapped away.
      if (cardName === deck.commander.name || suggestions.some(suggestion => suggestion.remove === cardName)) return;
      const slot = cardSlotMap.get(cardName.toLowerCase()) ?? 'synergy';
      suggestions.push({ remove: cardName, removeReason, removeSlot: slot, alternatives: candidatesBySlot.get(slot)?.slice(0, 3) ?? [] });
    };

    // Permanent fast mana has a tighter limit than the rest of the list, so it goes first.
    const excessFastMana = signals.permanentFastMana.slice(allowed.fastMana);
    for (const name of excessFastMana) {
      suggest(name, target < 4
        ? 'Permanent fast mana on the Game Changers list: Brackets 1 to 3 rule it out'
        : `More permanent fast mana than the ${ESTIMATE.fastManaAllowedAt4} cards Bracket 4 allows`);
    }
    const otherChangers = signals.gameChangers.filter(name => !excessFastMana.includes(name));
    for (const name of otherChangers.slice(allowed.gameChangers)) {
      suggest(name, 'On the Commander Game Changers list: one of the cards that most warp casual play');
    }
    if (target < 5) for (const name of signals.massLandDenial) suggest(name, 'Mass land denial: Brackets 1 to 4 rule it out');
    if (target < 4) {
      for (const name of signals.extraTurns.slice(1)) suggest(name, 'More than one extra-turn card: Brackets 1 to 3 rule out a plan to take several extra turns');
      const combo = signals.combos.find(line => comboBracket(line) > target);
      const piece = combo?.uses.find(name => name !== deck.commander.name);
      if (combo && piece) suggest(piece, `Part of a two-card combo (${combo.uses.join(' + ')})`);
    }

    // Cheap tutors count from the second one on: alone against Brackets 1 and 2, beside Game Changers against
    // Bracket 3, and in the fastest lists against Bracket 4. One is fine anywhere, so one always stays.
    const removed = new Set(suggestions.map(suggestion => suggestion.remove));
    const changersLeft = signals.gameChangers.filter(name => !removed.has(name)).length;
    const tutorsCount =
      target <= 2
      || (target === 3 && changersLeft >= 2)
      || findings.some(finding => finding.basis === 'estimate' && finding.bracket === 5);
    if (tutorsCount) {
      for (const name of signals.tutors.filter(tutor => !removed.has(tutor)).slice(1)) {
        suggest(name, 'More than one cheap tutor that finds any card: they make the deck play out the same way every game');
      }
    }
  } else {
    // ── Power UP: suggest adding Game Changers / tutors from candidate pool ──
    // For power-up we suggest specific cards TO ADD (no forced remove — user decides what to cut)
    if (target >= 3) {
      const blended = (c: SwapCandidate) => c.popularity * 0.5 + (c.synergy ?? 0) * 0.5;

      // No more than the target has room for, or the swaps would take the deck past it.
      // The estimate narrows that: Bracket 3 takes one Game Changer in a very low curve, and a second cheap
      // tutor beside Game Changers (or combos, in a low curve) reads as the bracket above.
      const { avgCmc } = signals;
      const lowCurve = (below: number) => avgCmc > 0 && avgCmc < below;
      const most = target === 3 && lowCurve(2.2) ? 1 : allowed.gameChangers;
      let room = Math.min(target >= 4 ? 4 : 2, most - signals.gameChangers.length);
      let fastManaRoom = allowed.fastMana - signals.permanentFastMana.length;
      let tutorRoom = target === 3 || (target === 4 && lowCurve(2.5)) ? 1 - signals.tutors.length : Infinity;
      let tutors = signals.tutors.length;
      const gcCandidates = (candidates ?? [])
        .filter(c => c.gameChanger && !hasRuledOutTrait(c, target))
        .sort((a, b) => blended(b) - blended(a))
        .filter(c => {
          const fastMana = PERMANENT_FAST_MANA.has(c.name);
          const tutor = c.traits?.includes('tutor') === true;
          if (room <= 0 || (fastMana && fastManaRoom <= 0) || (tutor && tutorRoom <= 0)) return false;
          room--;
          if (tutor) {
            tutorRoom--;
            tutors++;
          }
          if (fastMana) fastManaRoom--;
          return true;
        });

      for (const candidate of gcCandidates) {
        suggestions.push({
          remove: '(flex / lowest-synergy card in same slot)',
          removeReason: 'Cut to make room for this Game Changer',
          removeSlot: candidate.slot,
          alternatives: [{
            name: candidate.name,
            popularity: candidate.popularity,
            synergy: candidate.synergy,
            slot: candidate.slot,
          }],
        });
      }

      if (tutors === 0) {
        const tutorCandidates = (candidates ?? [])
          .filter(c => !c.gameChanger && c.traits?.includes('tutor'))
          .sort((a, b) => blended(b) - blended(a))
          .slice(0, 1);

        for (const candidate of tutorCandidates) {
          suggestions.push({
            remove: '(flex / lowest-synergy card in same slot)',
            removeReason: 'Cut to make room for this tutor',
            removeSlot: candidate.slot,
            alternatives: [{ name: candidate.name, popularity: candidate.popularity, synergy: candidate.synergy, slot: candidate.slot }],
          });
        }
      }
    }
  }

  return suggestions;
}

/** Whether a bracket rules a card out for what it does: land denial below 5, extra turns (from the second on) below 4. */
function hasRuledOutTrait(card: SwapCandidate, target: Bracket): boolean {
  return (target < 5 && card.traits?.includes('mass-land-denial') === true)
    || (target < 4 && card.traits?.includes('extra-turn') === true);
}

/** Whether a card is a poor replacement on the way down to a bracket: it would be the next one to cut. */
function countsAgainst(card: SwapCandidate, target: Bracket): boolean {
  return card.gameChanger === true || hasRuledOutTrait(card, target) || (target < 4 && card.traits?.includes('tutor') === true);
}

/**
 * Builds a slot-indexed map of candidate replacements.
 * Excludes cards already in the deck.
 * Ranks by blended score: 50% popularity (Commander-wide) + 50% synergy (commander fit).
 */
function buildCandidateIndex(
  candidates: SwapCandidate[],
  deckCardNames: Map<string, string>,
): Map<string, SwapAlternative[]> {
  const index = new Map<string, SwapAlternative[]>();

  for (const c of candidates) {
    const lower = c.name.toLowerCase();
    if (deckCardNames.has(lower)) continue;

    const slot = c.slot || 'synergy';
    if (!index.has(slot)) index.set(slot, []);
    index.get(slot)!.push({ name: c.name, popularity: c.popularity, synergy: c.synergy, slot });
  }

  // Rank by blended score: popularity and synergy (both 0-1), weighted 50% each
  const blendedScore = (a: SwapAlternative) =>
    a.popularity * 0.5 + (a.synergy ?? 0) * 0.5;

  for (const [slot, alts] of index) {
    index.set(slot, alts.sort((a, b) => blendedScore(b) - blendedScore(a)));
  }

  return index;
}
