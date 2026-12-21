import React, { useState, useCallback } from 'react';
import { api } from '../api';
import type { BuildDeckResult, BuildMode, Bracket } from '../api';
import { DataCredit } from './DataCredit';

/** The collection the deck advisor saved in this browser, offered to the builder. */
export interface SavedCollection {
  cards: Record<string, number>;
  uniqueCards: number;
  label: string;
}

interface BuildFormProps {
  onResult: (result: BuildDeckResult) => void;
  /** Offered as "Use my saved collection", unticked. */
  savedCollection?: SavedCollection;
  /** Filled in when the page was opened for a commander, from the start page. */
  initialCommander?: string;
  /** Whether the server can write a walkthrough of the deck; the guide only promises one then. */
  explainAvailable?: boolean;
}

/** Commanders a first-time visitor can try with one click: one, three and five colours. */
export const EXAMPLE_COMMANDERS = ['Krenko, Mob Boss', 'Edgar Markov', "Atraxa, Praetors' Voice"];

const MODE_LABELS: Record<BuildMode, string> = {
  'prefer-owned': 'Balanced — top recommendations, use your cards when possible',
  'owned-only': 'Only My Cards — use strictly what you own',
  'budget': 'Budget — fill gaps with cheap picks under a price cap',
};

const BRACKET_OPTIONS: Array<{ value: Bracket; label: string }> = [
  { value: 1, label: '1 — Exhibition (a theme or an idea before power)' },
  { value: 2, label: '2 — Battlecruiser (big plays, no Game Changers or combos)' },
  { value: 3, label: '3 — Clash (up to three Game Changers, no fast mana or combos)' },
  { value: 4, label: '4 — High-Power (up to six Game Changers, three of them fast mana; combos, but no land denial)' },
  { value: 5, label: '5 — Unlimited (anything legal)' },
];

export function BuildForm({ onResult, savedCollection, initialCommander, explainAvailable = false }: BuildFormProps) {
  const [collectionText, setCollectionText] = useState('');
  const [pasting, setPasting] = useState(false);
  const [useSaved, setUseSaved] = useState(false);
  const [commanderName, setCommanderName] = useState(initialCommander ?? '');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [building, setBuilding] = useState(false);
  const [searching, setSearching] = useState(false);
  const [mode, setMode] = useState<BuildMode>('prefer-owned');
  const [budgetMaxPrice, setBudgetMaxPrice] = useState(5);
  const [targetBracket, setTargetBracket] = useState<Bracket | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const usingSaved = useSaved && savedCollection !== undefined;
  const pasted = pasting && !usingSaved ? collectionText.trim() : '';
  const hasCollection = usingSaved || pasted !== '';
  // Owned-only needs cards to draw from; without a collection it falls back to the default.
  const effectiveMode: BuildMode = !hasCollection && mode === 'owned-only' ? 'prefer-owned' : mode;

  const pickCommander = useCallback((name: string) => {
    setCommanderName(name);
    setSuggestions([]);
    setError(null);
  }, []);

  const handleCommanderSearch = useCallback(async (query: string) => {
    setCommanderName(query);
    setError(null);
    if (query.length < 3) { setSuggestions([]); return; }
    setSearching(true);
    try {
      const result = await api.searchCommanders(query);
      setSuggestions(result.commanders.map(c => c.name));
    } catch {
      setSuggestions([]);
    } finally {
      setSearching(false);
    }
  }, []);

  const handleBuild = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commanderName.trim()) {
      setError('Pick a commander first: type a name, or try one of the examples.');
      return;
    }
    setError(null);
    setBuilding(true);
    try {
      const result = await api.buildDeck(
        pasted,
        commanderName,
        effectiveMode,
        effectiveMode === 'budget' ? budgetMaxPrice : undefined,
        targetBracket,
        usingSaved ? savedCollection.cards : undefined,
      );
      setSuggestions([]);
      onResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The deck could not be built just now.');
    } finally {
      setBuilding(false);
    }
  }, [pasted, commanderName, effectiveMode, budgetMaxPrice, targetBracket, usingSaved, savedCollection, onResult]);

  const availableModes = (Object.keys(MODE_LABELS) as BuildMode[])
    .filter(m => hasCollection || m !== 'owned-only');

  return (
    <form className="build-form" onSubmit={handleBuild}>
      <section className="onboarding-guide" aria-label="How it works">
        <h2>How it works</h2>
        <ol className="guide-steps">
          <li><strong>Choose your commander</strong> — any legendary creature. Type a name, or try one of the examples.</li>
          <li><strong>Add your cards, if you like</strong> — optional. With no collection you get the cards that fit your commander best. With one, the cards you own come first.</li>
          <li><strong>Get a full 100-card deck</strong> — rated against the Commander Brackets, with the cards you are missing and their prices{explainAvailable ? ', and a written walkthrough of how it plays' : ''}.</li>
        </ol>
      </section>

      <div className="form-group commander-group">
        <label htmlFor="commander">Commander Name</label>
        <input
          id="commander"
          type="text"
          placeholder="e.g. Atraxa, Praetors' Voice"
          value={commanderName}
          onChange={e => handleCommanderSearch(e.target.value)}
          autoComplete="off"
        />
        {searching && <span className="searching">Searching...</span>}
        {suggestions.length > 0 && (
          <ul className="suggestions" aria-label="Matching commanders">
            {suggestions.map(name => (
              <li key={name}>
                <button type="button" className="suggestion" onClick={() => pickCommander(name)}>{name}</button>
              </li>
            ))}
          </ul>
        )}
        <div className="example-commanders">
          <span className="form-hint">Not sure? Try</span>
          {EXAMPLE_COMMANDERS.map(name => (
            <button key={name} type="button" className="chip-btn" onClick={() => pickCommander(name)}>{name}</button>
          ))}
        </div>
      </div>

      <fieldset className="form-group collection-choice">
        <legend>Your cards <span className="label-hint">(optional)</span></legend>
        {savedCollection && (
          <label className="checkbox-label">
            <input type="checkbox" checked={useSaved} onChange={e => { setUseSaved(e.target.checked); setError(null); }} />
            <span>Use my saved collection ({savedCollection.uniqueCards.toLocaleString()} cards, from the Deck Advisor)</span>
          </label>
        )}
        {!usingSaved && (pasting ? (
          <>
            <label htmlFor="collection" className="field-label">Collection export</label>
            <textarea
              id="collection"
              placeholder={'1 Sol Ring\n1 Goblin Chieftain\n…one card per line, or a tracker export'}
              value={collectionText}
              onChange={e => { setCollectionText(e.target.value); setError(null); }}
              rows={6}
            />
            <small className="form-hint">
              Arena has no collection export of its own. <a href="#/advisor?focus=import">How to get your collection</a> from a tracker.
            </small>
          </>
        ) : (
          <button type="button" className="btn-quiet" onClick={() => setPasting(true)}>
            {savedCollection ? 'Or paste a collection instead' : 'Paste a collection'}
          </button>
        ))}
        {!hasCollection && (
          <small className="form-hint">Without a collection the deck is built from the cards that fit your commander best.</small>
        )}
      </fieldset>

      <div className="form-group">
        <label htmlFor="mode">Build Mode</label>
        <select
          id="mode"
          value={effectiveMode}
          onChange={e => setMode(e.target.value as BuildMode)}
          className="mode-select"
        >
          {availableModes.map(m => (
            <option key={m} value={m}>{MODE_LABELS[m]}</option>
          ))}
        </select>
        {!hasCollection && (
          <small className="form-hint">"Only My Cards" appears once you add a collection.</small>
        )}
      </div>

      {effectiveMode === 'budget' && (
        <div className="form-group budget-group">
          <label htmlFor="budget-price">Max price per unowned card (USD)</label>
          <div className="budget-input">
            <span className="currency">$</span>
            <input
              id="budget-price"
              type="number"
              min={0}
              max={500}
              step={0.5}
              value={budgetMaxPrice}
              onChange={e => setBudgetMaxPrice(parseFloat(e.target.value) || 0)}
            />
          </div>
          <small>Only recommends unowned cards at or below this price.</small>
        </div>
      )}

      <div className="form-group">
        <label htmlFor="target-bracket">Target Power Level <span className="label-hint">(optional)</span></label>
        <select
          id="target-bracket"
          value={targetBracket ?? ''}
          onChange={e => setTargetBracket(e.target.value ? Number(e.target.value) as Bracket : undefined)}
          className="mode-select"
        >
          <option value="">— No target (best cards, score only) —</option>
          {BRACKET_OPTIONS.map(opt => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
        <small className="form-hint">The build aims for this bracket and lists what it left out or put in to get there.</small>
      </div>

      <button type="submit" disabled={building} className="build-btn">
        {building ? 'Building deck...' : 'Build Deck'}
      </button>
      {building && <p className="form-hint" aria-live="polite">Picking 99 cards and rating the deck. This takes a few seconds.</p>}
      {error && <p className="inline-error" role="alert">{error}</p>}

      <DataCredit />
    </form>
  );
}
