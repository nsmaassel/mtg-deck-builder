import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TextModel } from '@mtg/deck-advisor';
import type { AdvisorData } from '@mtg/deck-advisor';
import { ComboIndex, CombosBuilder } from '@mtg/combos';
import { COMMANDER_POOL, buildCommanderTestIndex, buildFixtureIndex } from '@mtg/commander-recs/testing';
import type { FixtureCard } from '@mtg/commander-recs/testing';
import { buildApp } from '../app.js';
import { ChatBudget } from '../chat-budget.js';

// ---------------------------------------------------------------------------
// vi.hoisted ensures these vi.fn() instances are available when vi.mock
// factory functions are evaluated (factories are hoisted before other code).
// ---------------------------------------------------------------------------
const mocks = vi.hoisted(() => ({
  getCardByName: vi.fn(),
  assessPowerLevel: vi.fn(),
  explainDeck: vi.fn(),
  explainDeckCallsModel: vi.fn(),
  explainDeckPromptTokensAtMost: vi.fn(),
}));

// Scryfall is only asked to spell a commander name the index does not know.
vi.mock('@mtg/scryfall', () => ({
  getCardByName: mocks.getCardByName,
  ScryfallError: class ScryfallError extends Error {
    constructor(msg?: string, public readonly status?: number) { super(msg ?? 'Scryfall error'); this.name = 'ScryfallError'; }
  },
  ScryfallNotFoundError: class ScryfallNotFoundError extends Error {
    constructor(msg?: string) { super(msg ?? 'Not found'); this.name = 'ScryfallNotFoundError'; }
  },
}));

// The power assessment has its own tests; here it is watched for what the route hands it.
vi.mock('@mtg/power-level', async importOriginal => ({
  ...(await importOriginal<typeof import('@mtg/power-level')>()),
  assessPowerLevel: mocks.assessPowerLevel,
}));

vi.mock('@mtg/ai-advisor', () => ({
  explainDeck: mocks.explainDeck,
  explainDeckCallsModel: mocks.explainDeckCallsModel,
  explainDeckPromptTokensAtMost: mocks.explainDeckPromptTokensAtMost,
  EXPLAIN_DECK_MAX_OUTPUT_TOKENS: 1024,
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const index = buildCommanderTestIndex();
const advisor: AdvisorData = { index, text: new TextModel(index), meta: new Map() };

function makePowerLevelResult(bracket: 1 | 2 | 3 | 4 | 5 = 2, targetSuggestions?: unknown[]) {
  const labels = { 1: 'Exhibition', 2: 'Battlecruiser', 3: 'Clash', 4: 'High-Power', 5: 'Unlimited' } as const;
  return {
    bracket,
    score: bracket * 2,
    label: labels[bracket],
    signals: {
      gameChangers: [],
      permanentFastMana: [],
      tutors: [],
      massLandDenial: [],
      extraTurns: [],
      avgCmc: 2.5,
      interactionCount: 8,
      topPicksCoverage: 40,
      averagePopularity: 35,
      fastManaRatio: 0.05,
      combos: [],
      twoCardComboCount: 0,
    },
    explanation: ['No game changers detected.'],
    findings: [{ basis: 'estimate' as const, bracket, text: 'No game changers detected.' }],
    targetSuggestions: targetSuggestions ?? [],
  };
}

const SAMPLE_COLLECTION = [
  '1 Sol Ring',
  '1 Arcane Signet',
  '1 Command Tower',
  '1 Lightning Bolt',
  '1 Goblin Chieftain',
  '1 Counterspell',
  '1 Hill Ogre 60',
  '4 Plains',
  '4 Island',
  '4 Swamp',
  '4 Forest',
  '4 Mountain',
].join('\n');

const COMMANDER_NAME = 'Krenko, Mob Boss';

interface DeckCardBody {
  name: string;
  ownedInCollection: boolean;
  popularity: number;
  synergy: number;
  reasons: string[];
  type_line: string;
  usdPrice: number | null;
}

interface BuildBody {
  deck: { commander: DeckCardBody; slots: Record<string, DeckCardBody[]>; totalCards: number };
  analysis: { averageCmc: number; topPicksCoveragePercent: number; themes: Array<{ slug: string; name: string }> };
  gaps: { missingCards: Array<{ name: string; popularity: number; reasons: string[]; wouldFillSlot: string }> };
  powerLevel: { targetSuggestions: Array<{ remove: string }> };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('POST /api/decks/build-from-commander', () => {
  let app: ReturnType<typeof buildApp>;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = buildApp({ advisor });
    await app.ready();

    const { ScryfallNotFoundError } = await import('@mtg/scryfall');
    mocks.getCardByName.mockRejectedValue(new ScryfallNotFoundError('not found'));
    // buildDeck (in the deck-builder lib) assesses once; the route assesses again with swap candidates and combos.
    mocks.assessPowerLevel.mockReturnValue(makePowerLevelResult());
  });

  const build = (payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/api/decks/build-from-commander', payload });

  it('returns 200 with a 100-card deck for a valid request', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME });

    expect(res.statusCode).toBe(200);
    const body = res.json<BuildBody>();
    expect(body.deck).toBeDefined();
    expect(body.deck.totalCards).toBe(100);
    expect(body.analysis).toBeDefined();
    expect(body.gaps).toBeDefined();
    expect(body.powerLevel).toBeDefined();
  });

  it('builds from the local card index without asking anyone else', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME });

    expect(res.statusCode).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.getCardByName).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('returns correct deck shape: commander + slots + analysis fields', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME });

    expect(res.statusCode).toBe(200);
    const body = res.json<BuildBody>();
    expect(body.deck.commander.name).toBe(COMMANDER_NAME);
    expect(Object.keys(body.deck.slots).sort()).toEqual(['draw', 'flex', 'interaction', 'lands', 'ramp', 'synergy', 'winConditions']);
    expect(body.analysis.averageCmc).toBeTypeOf('number');
    expect(body.analysis.topPicksCoveragePercent).toBeTypeOf('number');
    expect(body.analysis.themes.map(theme => theme.slug)).toEqual(['typal', 'tokens']);
  });

  it('says for every card how widely it is played, how well it fits and why it is there', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME });
    const body = res.json<BuildBody>();
    const cards = Object.values(body.deck.slots).flat();

    for (const card of cards) {
      expect(card.popularity).toBeGreaterThanOrEqual(0);
      expect(card.popularity).toBeLessThanOrEqual(1);
      expect(card.synergy).toBeGreaterThanOrEqual(0);
      expect(card.reasons.length).toBeGreaterThanOrEqual(1);
      // No per-commander inclusion figure exists any more, so none may be claimed.
      expect(Object.keys(card).filter(key => /inclusion/i.test(key))).toEqual([]);
    }
    const solRing = cards.find(card => card.name === 'Sol Ring')!;
    expect(solRing).toMatchObject({ popularity: 1, synergy: 0, reasons: ['Mana rock'], ownedInCollection: true });
    const matron = cards.find(card => card.name === 'Goblin Matron')!;
    expect(matron.synergy).toBeGreaterThan(0.8);
    expect(matron.ownedInCollection).toBe(false);
    expect(matron.usdPrice).toBe(1);
  });

  it('uses the owned cards that fit and leaves out the ones that cannot go in the deck', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME });
    const names = Object.values(res.json<BuildBody>().deck.slots).flat().map(card => card.name);

    expect(names).toEqual(expect.arrayContaining(['Sol Ring', 'Arcane Signet', 'Lightning Bolt', 'Goblin Chieftain', 'Command Tower']));
    // Blue, so outside Krenko's colour identity however many copies are owned.
    expect(names).not.toContain('Counterspell');
  });

  it('builds only from the collection in owned-only mode, scoring cards no top list reaches', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME, options: { mode: 'owned-only' } });

    expect(res.statusCode).toBe(200);
    const cards = Object.values(res.json<BuildBody>().deck.slots).flat();
    expect(cards.filter(card => !card.ownedInCollection)).toEqual([]);
    expect(cards.map(card => card.name)).toEqual(expect.arrayContaining(['Hill Ogre 60', 'Goblin Chieftain', 'Sol Ring']));
  });

  it('lists the cards to get with a reason each, not an inclusion figure', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME });
    const { gaps } = res.json<BuildBody>();

    expect(gaps.missingCards.length).toBeGreaterThan(0);
    for (const card of gaps.missingCards) {
      expect(card.reasons.length).toBeGreaterThanOrEqual(1);
      expect(card.popularity).toBeTypeOf('number');
      expect(Object.keys(card).filter(key => /inclusion/i.test(key))).toEqual([]);
    }
    expect(gaps.missingCards.map(card => card.name)).not.toContain('Sol Ring');
  });

  it('offers recommendations that are not in the deck as swap candidates', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME, options: { targetBracket: 1 } });
    expect(res.statusCode).toBe(200);

    const [deck, , targetBracket, candidates] = mocks.assessPowerLevel.mock.calls.at(-1) as [
      BuildBody['deck'], unknown, number, Array<{ name: string; popularity: number; synergy: number; slot: string }>,
    ];
    expect(targetBracket).toBe(1);
    const inDeck = new Set(Object.values(deck.slots).flat().map(card => card.name));
    expect(candidates.length).toBeGreaterThan(0);
    for (const candidate of candidates) {
      expect(inDeck.has(candidate.name)).toBe(false);
      expect(candidate.popularity).toBeTypeOf('number');
      expect(candidate.slot).toBeTypeOf('string');
    }
  });

  it('includes powerLevel.targetSuggestions when targetBracket is specified', async () => {
    const suggestions = [
      {
        remove: 'Underworld Breach',
        removeReason: 'Game changer — too strong for Bracket 1',
        removeSlot: 'winConditions',
        alternatives: [{ name: 'Mob Rule 5', popularity: 0.19, synergy: 0, slot: 'winConditions' }],
      },
    ];
    mocks.assessPowerLevel.mockReturnValue(makePowerLevelResult(3, suggestions));

    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME, options: { targetBracket: 1 } });

    expect(res.statusCode).toBe(200);
    const body = res.json<BuildBody>();
    expect(body.powerLevel.targetSuggestions).toHaveLength(1);
    expect(body.powerLevel.targetSuggestions[0]?.remove).toBe('Underworld Breach');
  });

  it('reports what a build aimed at a bracket did, and nothing of the kind without a target', async () => {
    mocks.assessPowerLevel.mockReturnValue(makePowerLevelResult(3));
    const aimed = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME, options: { targetBracket: 1 } });
    expect(aimed.json<{ bracketTuning?: unknown }>().bracketTuning).toMatchObject({ target: 1, reached: 3, untuned: 3 });

    const plain = await build({ collectionText: SAMPLE_COLLECTION, commanderName: COMMANDER_NAME });
    expect(plain.json<{ bracketTuning?: unknown }>().bracketTuning).toBeUndefined();
  });

  it('responds 200 with a 100-card deck when collectionText is omitted (new player path)', async () => {
    const res = await build({ commanderName: COMMANDER_NAME });

    expect(res.statusCode).toBe(200);
    const body = res.json<BuildBody>();
    expect(body.deck).toBeDefined();
    expect(body.deck.totalCards).toBe(100);
    expect(body.analysis).toBeDefined();
    expect(body.gaps).toBeDefined();
    expect(body.powerLevel).toBeDefined();
    // Nothing holds the build back, so it is exactly the deck we would pick.
    expect(body.analysis.topPicksCoveragePercent).toBe(100);
  });

  it('responds 200 with a 100-card deck when collectionText is empty string (new player path)', async () => {
    const res = await build({ collectionText: '', commanderName: COMMANDER_NAME });

    expect(res.statusCode).toBe(200);
    const body = res.json<BuildBody>();
    expect(body.deck.totalCards).toBe(100);
  });

  it('builds a different deck for another commander in the same colours', async () => {
    const synergyOf = async (commanderName: string) =>
      (await build({ commanderName })).json<BuildBody>().deck.slots['synergy']!.map(card => card.name);
    const krenko = await synergyOf(COMMANDER_NAME);
    const zada = await synergyOf('Zada, Hedron Grinder');

    expect(krenko.filter(name => zada.includes(name)).length).toBeLessThanOrEqual(3);
  });

  it('responds 400 when collection text is completely unparseable', async () => {
    const res = await build({ collectionText: 'this is not a valid collection at all!!!', commanderName: COMMANDER_NAME });

    expect(res.statusCode).toBe(400);
  });

  it('responds 400 when collection has no non-basic-land cards', async () => {
    const res = await build({ collectionText: '4 Plains\n4 Island\n4 Forest', commanderName: COMMANDER_NAME });

    expect(res.statusCode).toBe(400);
    const body = res.json<{ error: string }>();
    expect(body.error).toMatch(/Invalid collection/i);
  });

  describe('with a collection saved by the deck advisor (cards keyed by oracle id)', () => {
    const saved = (...names: string[]) => ({
      cards: Object.fromEntries(names.map(name => [index.byName(name)!.oracleId, 1])),
    });

    it('marks the saved cards as owned', async () => {
      const res = await build({ collection: saved('Sol Ring', 'Goblin Chieftain'), commanderName: COMMANDER_NAME });

      expect(res.statusCode).toBe(200);
      const cards = Object.values(res.json<BuildBody>().deck.slots).flat();
      expect(cards.find(card => card.name === 'Sol Ring')?.ownedInCollection).toBe(true);
      expect(cards.find(card => card.name === 'Goblin Chieftain')?.ownedInCollection).toBe(true);
    });

    it('skips ids the card index does not know, and builds owned-only from the rest', async () => {
      const collection = saved('Sol Ring', 'Arcane Signet', 'Goblin Chieftain', 'Lightning Bolt');
      collection.cards['not-an-oracle-id'] = 4;
      const res = await build({ collection, commanderName: COMMANDER_NAME, options: { mode: 'owned-only' } });

      expect(res.statusCode).toBe(200);
      const cards = Object.values(res.json<BuildBody>().deck.slots).flat();
      expect(cards.filter(card => !card.ownedInCollection && card.type_line !== 'Basic Land')).toEqual([]);
    });

    it('accepts a saved collection as large as the deck advisor does (over a megabyte of JSON)', async () => {
      const collection = saved('Sol Ring');
      for (let i = 0; i < 30_000; i++) collection.cards[`00000000-0000-0000-0000-${String(i).padStart(12, '0')}`] = 1;
      const res = await build({ collection, commanderName: COMMANDER_NAME });

      expect(res.statusCode).toBe(200);
    });

    it('refuses owned-only when the saved collection holds nothing it knows', async () => {
      const res = await build({ collection: { cards: { 'not-an-oracle-id': 4 } }, commanderName: COMMANDER_NAME, options: { mode: 'owned-only' } });

      expect(res.statusCode).toBe(400);
    });
  });

  it('returns 404 when the commander is in neither the card index nor Scryfall', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: 'Totally Fake Commander' });

    expect(res.statusCode).toBe(404);
    const body = res.json<{ error: string }>();
    expect(body.error).toMatch(/Commander not found/i);
    expect(mocks.getCardByName).toHaveBeenCalledWith('Totally Fake Commander');
  });

  it('asks Scryfall for the spelling of a commander name the index does not know as typed', async () => {
    mocks.getCardByName.mockResolvedValueOnce({ name: COMMANDER_NAME });

    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: 'krenko mob boss' });

    expect(res.statusCode).toBe(200);
    expect(res.json<BuildBody>().deck.commander.name).toBe(COMMANDER_NAME);
  });

  it('returns 404 when Scryfall knows a commander that the card index does not have yet', async () => {
    mocks.getCardByName.mockResolvedValueOnce({ name: 'Printed Last Week, the Newest' });

    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: 'printed last week' });

    expect(res.statusCode).toBe(404);
  });

  it('returns 422 when commander is not legal in Commander format', async () => {
    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: 'Black Lotus' });

    expect(res.statusCode).toBe(422);
    const body = res.json<{ error: string }>();
    expect(body.error).toMatch(/not legal/i);
  });

  it('returns a friendly 502 when Scryfall is down (5xx) during commander lookup', async () => {
    const { ScryfallError } = await import('@mtg/scryfall');
    mocks.getCardByName.mockRejectedValueOnce(new ScryfallError('Scryfall API error: Service Unavailable', 503));

    const res = await build({ collectionText: SAMPLE_COLLECTION, commanderName: 'krenko mob boss' });

    expect(res.statusCode).toBe(502);
    const body = res.json<{ error: string; message: string }>();
    expect(body.error).toMatch(/temporarily unavailable/i);
    expect(body.message).toBeTruthy();
  });

  it('succeeds with budget mode and budgetMaxPrice', async () => {
    const res = await build({
      collectionText: SAMPLE_COLLECTION,
      commanderName: COMMANDER_NAME,
      options: { mode: 'budget', budgetMaxPrice: 2 },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<BuildBody>();
    expect(body.deck.totalCards).toBe(100);
    const bought = Object.values(body.deck.slots).flat().filter(card => !card.ownedInCollection && card.type_line !== 'Basic Land');
    for (const card of bought) expect(card.usdPrice).toBeLessThanOrEqual(2);
    // Owned, so in the deck whatever it costs.
    expect(Object.values(body.deck.slots).flat().map(card => card.name)).toContain('Goblin Chieftain');
  });

  it('responds 400 when owned-only mode is used without a collection', async () => {
    const res = await build({ collectionText: '', commanderName: COMMANDER_NAME, options: { mode: 'owned-only' } });

    expect(res.statusCode).toBe(400);
    const body = res.json<{ error: string }>();
    expect(body.error).toMatch(/owned only/i);
  });
});

describe('POST /api/ai/explain-deck', () => {
  const deck = { slots: { ramp: [{ name: 'Sol Ring' }], lands: [{ name: 'Mountain' }] } };
  const explain = (app: ReturnType<typeof buildApp>, payload: Record<string, unknown> = { deck, commanderName: 'Krenko, Mob Boss' }) =>
    app.inject({ method: 'POST', url: '/api/ai/explain-deck', payload });

  beforeEach(() => {
    mocks.explainDeck.mockReset().mockResolvedValue({ explanation: 'test', keyCards: [], suggestedUpgrades: [] });
    mocks.explainDeckCallsModel.mockReset().mockReturnValue(true);
    mocks.explainDeckPromptTokensAtMost.mockReset().mockReturnValue(1000);
  });

  it('counts a paid explanation against the chat budget and refuses once the day is spent', async () => {
    const budget = new ChatBudget({ perDay: 50, perMinute: 50, usdPerDay: 0.01, price: { input: 1, output: 10 } });
    const app = buildApp({ advisor, chatBudget: budget });

    expect((await explain(app)).statusCode).toBe(200);
    // 1,024 output tokens at $10 a million is already past a cent.
    expect(budget.spentToday).toBeGreaterThan(0.01);

    const refused = await explain(app);
    expect(refused.statusCode).toBe(429);
    expect(mocks.explainDeck).toHaveBeenCalledTimes(1);
  });

  it('charges a call that failed, frees its place, and keeps the provider\'s words to the log', async () => {
    const budget = new ChatBudget({ perDay: 50, perMinute: 50, usdPerDay: 1, maxConcurrent: 1, price: { input: 1, output: 10 } });
    const app = buildApp({ advisor, chatBudget: budget });
    mocks.explainDeck.mockRejectedValueOnce(new Error('Gemini API error 429: quota for project 1234'));

    const failed = await explain(app);
    expect(failed.statusCode).toBe(502);
    expect(failed.body).not.toContain('1234');
    expect(budget.spentToday).toBeGreaterThan(0);
    expect((await explain(app)).statusCode).toBe(200);
  });

  it('leaves the budget alone when no model is called', async () => {
    mocks.explainDeckCallsModel.mockReturnValue(false);
    const budget = new ChatBudget({ perDay: 1, perMinute: 50, usdPerDay: 0.01, price: { input: 1, output: 10 } });
    const app = buildApp({ advisor, chatBudget: budget });

    expect((await explain(app)).statusCode).toBe(200);
    expect((await explain(app)).statusCode).toBe(200);
    expect(budget.spentToday).toBe(0);
  });

  it('refuses a deck too large to be one, before any model call', async () => {
    const app = buildApp({ advisor });
    const many = { slots: { ramp: Array.from({ length: 151 }, (_, i) => ({ name: `Card ${i}` })) } };
    const longName = { slots: { ramp: [{ name: 'x'.repeat(151) }] } };

    expect((await explain(app, { deck: many, commanderName: 'Krenko, Mob Boss' })).statusCode).toBe(400);
    expect((await explain(app, { deck: longName, commanderName: 'Krenko, Mob Boss' })).statusCode).toBe(400);
    expect((await explain(app, { deck: { slots: { ramp: 'Sol Ring' } }, commanderName: 'Krenko, Mob Boss' })).statusCode).toBe(400);
    expect(mocks.explainDeck).not.toHaveBeenCalled();
  });

  it('refuses slot names that would pad the prompt', async () => {
    const app = buildApp({ advisor });
    const longSlot = { slots: { ['x'.repeat(41)]: [] } };
    const manySlots = { slots: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`slot${i}`, []])) };

    expect((await explain(app, { deck: longSlot, commanderName: 'Krenko, Mob Boss' })).statusCode).toBe(400);
    expect((await explain(app, { deck: manySlots, commanderName: 'Krenko, Mob Boss' })).statusCode).toBe(400);
    expect((await explain(app, { deck: { slots: [[{ name: 'Sol Ring' }]] }, commanderName: 'Krenko, Mob Boss' })).statusCode).toBe(400);
    expect((await explain(app, { deck: { slots: { ramp: [{ name: 'x'.repeat(300_000) }] } }, commanderName: 'K' })).statusCode).toBe(413);
    expect(mocks.explainDeck).not.toHaveBeenCalled();
  });

  it('charges the prompt at its upper bound and the output at its cap', async () => {
    // A dollar a prompt token and a thousand dollars an output token keep the two apart in the sum.
    const budget = new ChatBudget({ perDay: 50, perMinute: 50, usdPerDay: 1e9, price: { input: 1e6, output: 1e9 } });
    const app = buildApp({ advisor, chatBudget: budget });
    mocks.explainDeckPromptTokensAtMost.mockReturnValue(70_610);

    expect((await explain(app)).statusCode).toBe(200);
    expect(mocks.explainDeckPromptTokensAtMost).toHaveBeenCalledWith({ deck, commanderName: 'Krenko, Mob Boss' });
    expect(budget.spentToday).toBeCloseTo(70_610 + 1024 * 1000);
  });
});

describe('Commander Builder without a card index', () => {
  const bare = () => buildApp();

  it('answers 503 and says how to build the data', async () => {
    const app = bare();
    const responses = await Promise.all([
      app.inject({ method: 'POST', url: '/api/decks/build-from-commander', payload: { commanderName: COMMANDER_NAME } }),
      app.inject({ method: 'POST', url: '/api/decks/build-from-theme', payload: { collectionText: '', theme: 'typal' } }),
      app.inject({ method: 'GET', url: '/api/commanders/search?q=krenko' }),
    ]);

    for (const res of responses) {
      expect(res.statusCode).toBe(503);
      const body = res.json<{ error: string; message: string }>();
      expect(body.error).toMatch(/not built/i);
      expect(body.message).toMatch(/pnpm data:cards/);
    }
    expect(mocks.getCardByName).not.toHaveBeenCalled();
  });

  it('leaves the rest of the server working', async () => {
    const app = bare();
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/themes' })).statusCode).toBe(200);
    const parsed = await app.inject({ method: 'POST', url: '/api/collection/parse', payload: { collectionText: SAMPLE_COLLECTION } });
    expect(parsed.statusCode).toBe(200);
  });
});

describe('GET /api/themes', () => {
  it('lists the themes a commander can be profiled with', async () => {
    const res = await buildApp({ advisor }).inject({ method: 'GET', url: '/api/themes' });

    expect(res.statusCode).toBe(200);
    const { themes } = res.json<{ themes: Array<{ slug: string; displayName: string; description: string }> }>();
    expect(themes.map(theme => theme.slug)).toEqual(
      expect.arrayContaining(['typal', 'tokens', 'voltron', 'control', 'combo', 'stompy', 'reanimator', 'aristocrats', 'spellslinger', 'artifacts', 'enchantress']),
    );
    for (const theme of themes) {
      expect(theme.displayName).toBeTruthy();
      expect(theme.description).toBeTruthy();
    }
  });
});

describe('POST /api/decks/build-from-theme', () => {
  const suggest = (theme: string) =>
    buildApp({ advisor }).inject({ method: 'POST', url: '/api/decks/build-from-theme', payload: { collectionText: '', theme } });

  it('suggests commanders whose profile has the theme, most played first', async () => {
    const res = await suggest('typal');

    expect(res.statusCode).toBe(200);
    const body = res.json<{ suggestedCommanders: Array<{ name: string; edhrec_rank: number | null; colorIdentity: string[] }> }>();
    expect(body.suggestedCommanders.map(commander => commander.name)).toEqual([
      'Krenko, Mob Boss',
      'Ezuri, Renegade Leader',
      "Kykar, Wind's Fury",
    ]);
    expect(body.suggestedCommanders[0]).toEqual({ name: 'Krenko, Mob Boss', edhrec_rank: 1090, colorIdentity: ['R'] });
  });

  it('accepts a theme by its display name', async () => {
    const res = await suggest('Spellslinger');

    expect(res.statusCode).toBe(200);
    const body = res.json<{ theme: { slug: string }; suggestedCommanders: Array<{ name: string }> }>();
    expect(body.theme.slug).toBe('spellslinger');
    expect(body.suggestedCommanders.map(commander => commander.name)).toContain('Zada, Hedron Grinder');
  });

  it('returns 404 for a theme that does not exist', async () => {
    const res = await suggest('no-such-theme');

    expect(res.statusCode).toBe(404);
    expect(res.json<{ error: string }>().error).toMatch(/Theme not found/i);
  });
});

describe('GET /api/commanders/search', () => {
  const search = (q: string) =>
    buildApp({ advisor }).inject({ method: 'GET', url: `/api/commanders/search?q=${encodeURIComponent(q)}` });

  it('finds commanders in the card index by part of their name', async () => {
    const res = await search('krenko');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      commanders: [{ name: 'Krenko, Mob Boss', slug: 'krenko-mob-boss', colorIdentity: ['R'] }],
    });
    expect(mocks.getCardByName).not.toHaveBeenCalled();
  });

  it('returns only cards that can be a commander', async () => {
    const res = await search('goblin');

    expect(res.json<{ commanders: Array<{ name: string }> }>().commanders.map(commander => commander.name)).toEqual([
      'Squee, Goblin Nabob',
    ]);
  });

  it('returns an empty list when nothing matches', async () => {
    const res = await search('zzzz');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ commanders: [] });
  });
});

describe('POST /api/decks/build-from-commander: commander checks and combos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assessPowerLevel.mockReturnValue(makePowerLevelResult());
  });

  it('returns 422 for a card that is legal in the format but cannot lead a deck', async () => {
    const app = buildApp({ advisor });
    const res = await app.inject({ method: 'POST', url: '/api/decks/build-from-commander', payload: { commanderName: 'Sol Ring' } });
    expect(res.statusCode).toBe(422);
    expect(res.json<{ error: string; message: string }>()).toMatchObject({ error: 'Not a commander' });
  });

  it('sends how brackets are worked out with every build: sources, and the Game Changers in the card data', async () => {
    const app = buildApp({ advisor });
    const res = await app.inject({ method: 'POST', url: '/api/decks/build-from-commander', payload: { commanderName: 'Krenko, Mob Boss' } });
    const { bracketMethod } = res.json();
    expect(bracketMethod.official.sources[0].url).toContain('magic.wizards.com');
    expect(bracketMethod.signals.map((signal: { name: string }) => signal.name)).toContain('Game Changers');
    expect(bracketMethod.cardDataDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(bracketMethod.gameChangerCount).toBe(index.all().filter(card => card.gameChanger).length);
  });

  it('hands the power assessment the combos in the deck when combo data is loaded, and none when it is not', async () => {
    const id = (name: string) => index.byName(name)!.oracleId;
    const builder = new CombosBuilder(index);
    builder.add({
      id: 'ring-tremors',
      status: 'OK',
      uses: ['Sol Ring', 'Impact Tremors'].map(name => ({ card: { name, oracleId: id(name) }, quantity: 1 })),
      requires: [],
      produces: [{ feature: { name: 'Infinite damage', status: 'S' } }],
      identity: 'R',
      popularity: 10,
    });
    const combos = ComboIndex.fromFile(builder.build({ timestamp: '2026-11-12T00:00:00Z', version: 'test' }));

    const withCombos = buildApp({ advisor: { ...advisor, combos } });
    await withCombos.inject({ method: 'POST', url: '/api/decks/build-from-commander', payload: { commanderName: COMMANDER_NAME } });
    expect(mocks.assessPowerLevel.mock.calls.at(-1)![4]).toEqual([
      { id: 'ring-tremors', uses: ['Sol Ring', 'Impact Tremors'], cardCount: 2, produces: ['Infinite damage'] },
    ]);

    const without = buildApp({ advisor });
    await without.inject({ method: 'POST', url: '/api/decks/build-from-commander', payload: { commanderName: COMMANDER_NAME } });
    expect(mocks.assessPowerLevel.mock.calls.at(-1)![4]).toEqual([]);
  });
});

// The whole way from card data to answer, with the real assessment: what the December 2026 brackets say about a build.
describe('POST /api/decks/build-from-commander: the brackets of December 2026', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const real = await vi.importActual<typeof import('@mtg/power-level')>('@mtg/power-level');
    mocks.assessPowerLevel.mockImplementation(real.assessPowerLevel);
  });

  /** A card every red deck wants: first in Commander, so a build takes it unless the target says no. */
  const wanted = (name: string, parts: Partial<FixtureCard> = {}): FixtureCard =>
    ({ name, cost: '{3}', type: 'Artifact', rank: 1, usd: 1, tags: ['ramp', 'mana-rock'], ...parts });
  const changers = (count: number) =>
    Array.from({ length: count }, (_, i) => wanted(`Changer ${i + 1}`, { gameChanger: true, type: 'Enchantment', tags: [] }));

  async function rate(extra: FixtureCard[], options: { targetBracket?: number; combo?: { cards: string[]; produces: string; tag: string } } = {}) {
    const cards = buildFixtureIndex([...COMMANDER_POOL.filter(card => !card.gameChanger), ...extra]);
    let combos: ComboIndex | undefined;
    if (options.combo) {
      const { combo } = options;
      const builder = new CombosBuilder(cards);
      builder.add({
        id: 'pair', status: 'OK', requires: [], identity: 'R', popularity: 10, bracketTag: combo.tag,
        uses: combo.cards.map(name => ({ card: { name, oracleId: cards.byName(name)!.oracleId }, quantity: 1 })),
        produces: [{ feature: { name: combo.produces, status: 'S' } }],
      });
      combos = ComboIndex.fromFile(builder.build({ timestamp: '2026-12-16T00:00:00Z', version: 'test' }));
    }
    const app = buildApp({ advisor: { index: cards, text: new TextModel(cards), meta: new Map(), ...(combos ? { combos } : {}) } });
    const res = await app.inject({
      method: 'POST',
      url: '/api/decks/build-from-commander',
      payload: { commanderName: COMMANDER_NAME, options: { targetBracket: options.targetBracket } },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    const held = Object.values(body.deck.slots as Record<string, DeckCardBody[]>).flat().map(card => card.name);
    return { power: body.powerLevel, tuning: body.bracketTuning, held };
  }

  it.each([[1, 3, 'Clash'], [3, 3, 'Clash'], [4, 4, 'High-Power'], [6, 4, 'High-Power'], [7, 5, 'Unlimited']])(
    'rates %i Game Changers Bracket %i, %s', async (count, bracket, label) => {
      const { power } = await rate(changers(count));
      expect(power.signals.gameChangers).toHaveLength(count);
      expect(power).toMatchObject({ bracket, label });
      expect(power.findings[0]).toMatchObject({ basis: 'rule', bracket });
    });

  it.each([[1, 4], [3, 4], [4, 5]])('rates %i permanent fast mana Bracket %i', async (count, bracket) => {
    const moxen = ['Mox Opal', 'Mox Amber', 'Chrome Mox', 'Mana Vault'].slice(0, count);
    const { power } = await rate(moxen.map(name => wanted(name, { gameChanger: true })));
    expect([...power.signals.permanentFastMana].sort()).toEqual([...moxen].sort());
    expect(power.bracket).toBe(bracket);
  });

  it('rates a slow two-card combo that wins Bracket 4, and leaves it out of a build for Bracket 3', async () => {
    const extra = [wanted('Slow Half'), wanted('Other Half')];
    const combo = { cards: ['Slow Half', 'Other Half'], produces: 'Infinite mill', tag: 'E' };
    const plain = await rate(extra, { combo });
    expect(plain.power).toMatchObject({ bracket: 4, signals: { twoCardComboCount: 1 } });

    const three = await rate(extra, { combo, targetBracket: 3 });
    // Nothing else in this pool raises a deck, so it lands at 2, within what was asked for.
    expect(three.power).toMatchObject({ bracket: 2, signals: { twoCardComboCount: 0 } });
    expect(three.tuning.leftOut).toHaveLength(1);

    const harmless = await rate(extra, { combo: { ...combo, produces: 'Infinite death triggers' } });
    expect(harmless.power.signals.twoCardComboCount).toBe(0);
  });

  it('rates mass land denial Bracket 5, and leaves it out of a Bracket 4 build', async () => {
    const extra = [wanted('Armageddon', { tags: ['mass-land-denial', 'sweeper'], type: 'Sorcery' })];
    expect((await rate(extra)).power).toMatchObject({ bracket: 5, signals: { massLandDenial: ['Armageddon'] } });
    const four = await rate(extra, { targetBracket: 4 });
    expect(four.held).not.toContain('Armageddon');
    expect(four.power.bracket).toBeLessThanOrEqual(4);
  });

  it('allows one extra-turn card anywhere and reads two as Bracket 4', async () => {
    const turn = (name: string) => wanted(name, { tags: ['extra-turn'], type: 'Sorcery' });
    const one = await rate([turn('Time Warp')]);
    expect(one.power.signals.extraTurns).toEqual(['Time Warp']);
    expect(one.power.bracket).toBeLessThan(4);
    const two = await rate([turn('Time Warp'), turn('Temporal Manipulation')]);
    expect(two.power.bracket).toBe(4);
    expect((await rate([turn('Time Warp'), turn('Temporal Manipulation')], { targetBracket: 3 })).power.signals.extraTurns).toHaveLength(1);
  });
});
