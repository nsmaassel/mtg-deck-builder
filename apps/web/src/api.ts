const BASE_URL = import.meta.env['VITE_API_URL'] ?? '/api';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options?.headers },
    ...options,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new ApiError((data as { error?: string }).error ?? res.statusText, res.status, data);
  }
  return data as T;
}

export type CommanderSearchResult = {
  commanders: Array<{ name: string; slug: string; colorIdentity: string[] }>;
};

export type CollectionParseResult = {
  cards: Array<{ name: string; quantity: number }>;
  commandersFound: string[];
  totalCards: number;
  unrecognizedLines: string[];
};

export type BuildMode = 'prefer-owned' | 'owned-only' | 'budget';
export type Bracket = 1 | 2 | 3 | 4 | 5;
export type BracketLabel = 'Exhibition' | 'Battlecruiser' | 'Clash' | 'High-Power' | 'Unlimited';

export type Reference = { name: string; url: string };

/** How a bracket is worked out and where each signal comes from, as the API sends it. */
export type BracketMethod = {
  official: {
    sources: Reference[];
    brackets: Array<{ bracket: Bracket; label: BracketLabel; allows: string }>;
    note: string;
  };
  signals: Array<{ name: string; how: string; basis: 'rule' | 'estimate'; source: Reference }>;
  estimate: string[];
  checkedAgainst: Array<{ what: string; source: Reference }>;
  cardDataDate?: string;
  gameChangerCount?: number;
};

export type DeckCard = {
  name: string;
  slot: string;
  cmc: number;
  type_line: string;
  score: number;
  usdPrice: number | null;
  ownedInCollection: boolean;
  /** 0..1, from Scryfall's EDHREC rank: how widely played across Commander, not with this commander. */
  popularity: number;
  /** 0..1: how well the card works with this commander. */
  synergy: number;
  /** Why the card is in the deck. */
  reasons: string[];
};

export type MissingCard = {
  name: string;
  popularity: number;
  synergy: number;
  reasons: string[];
  usdPrice: number | null;
  wouldFillSlot: string;
};

export type BuildDeckResult = {
  deck: {
    commander: DeckCard;
    slots: Record<string, DeckCard[]>;
    totalCards: number;
  };
  analysis: {
    commanderName: string;
    manaCurve: Record<number, number>;
    colorDistribution: Record<string, number>;
    averageCmc: number;
    /** Of the cards we would pick with every card available, the share in this deck, 0..100. */
    topPicksCoveragePercent: number;
    /** How widely played the deck's spells are across Commander, on average, 0..100. The power assessment goes by this. */
    averagePopularityPercent: number;
    /** What the deck was built around; `because` completes "a commander that …". */
    themes: Array<{ slug: string; name: string; because: string }>;
  };
  gaps: {
    missingCards: MissingCard[];
    budgetUpgrades: MissingCard[];
    premiumUpgrades: MissingCard[];
  };
  powerLevel: {
    bracket: Bracket;
    score: number;
    label: BracketLabel;
    signals: {
      gameChangers: string[];
      permanentFastMana?: string[];
      tutors: string[];
      massLandDenial: string[];
      extraTurns: string[];
      avgCmc: number;
      interactionCount: number;
      topPicksCoverage: number;
      averagePopularity: number;
      fastManaRatio: number;
      twoCardComboCount: number;
    };
    explanation: string[];
    /** Each reason, marked as a rule of the published brackets or as our own estimate. */
    findings?: Array<{ basis: 'rule' | 'estimate'; bracket: Bracket; text: string }>;
    targetBracket?: Bracket;
    targetSuggestions?: Array<{
      remove: string;
      removeReason: string;
      removeSlot: string;
      alternatives: Array<{ name: string; popularity: number; synergy?: number; slot: string }>;
    }>;
  };
  bracketMethod?: BracketMethod;
  /** What the build did to land on the bracket it was aimed at. Absent when no bracket was chosen. */
  bracketTuning?: {
    target: Bracket;
    reached: Bracket;
    untuned: Bracket;
    leftOut: Array<{ name: string; reason: string }>;
    added: Array<{ name: string; reason: string }>;
    fewerStaples: boolean;
  };
};

export type ExplainResult = {
  explanation: string;
  keyCards: string[];
  suggestedUpgrades: string[];
};

export type Theme = { slug: string; displayName: string; description: string };

export const api = {
  searchCommanders: (q: string) =>
    request<CommanderSearchResult>(`/commanders/search?q=${encodeURIComponent(q)}`),

  parseCollection: (collectionText: string) =>
    request<CollectionParseResult>('/collection/parse', {
      method: 'POST',
      body: JSON.stringify({ collectionText }),
    }),

  /** `savedCards` is the deck advisor's collection (oracle id to count), sent when no collection text is. */
  buildDeck: (
    collectionText: string | undefined,
    commanderName: string,
    mode: BuildMode = 'prefer-owned',
    budgetMaxPrice?: number,
    targetBracket?: Bracket,
    savedCards?: Record<string, number>,
  ) =>
    request<BuildDeckResult>('/decks/build-from-commander', {
      method: 'POST',
      body: JSON.stringify({
        collectionText,
        collection: savedCards ? { cards: savedCards } : undefined,
        commanderName,
        options: { mode, budgetMaxPrice, targetBracket },
      }),
    }),

  explainDeck: (deck: BuildDeckResult['deck'], commanderName: string) =>
    request<ExplainResult>('/ai/explain-deck', {
      method: 'POST',
      body: JSON.stringify({ deck, commanderName }),
    }),

  getThemes: () =>
    request<{ themes: Theme[] }>('/themes'),
};
