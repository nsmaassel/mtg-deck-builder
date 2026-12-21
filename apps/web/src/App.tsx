import React, { useState, useCallback, useEffect } from 'react';
import { AdvisorPage } from './advisor/AdvisorPage';
import { advisorApi } from './advisor/api';
import type { AdvisorStatus } from './advisor/api';
import { loadCollection } from './advisor/storage';
import { BuildForm } from './components/BuildForm';
import { DeckView } from './components/DeckView';
import { api, ApiError } from './api';
import type { BuildDeckResult } from './api';
import { StartPage } from './onboarding/StartPage';
import { hasVisited, markVisited, parseRoute } from './onboarding/route';
import type { Route, View } from './onboarding/route';

const NAV: Array<{ id: View; hash: string; label: string }> = [
  { id: 'start', hash: '#/start', label: 'Start' },
  { id: 'advisor', hash: '#/advisor', label: 'Deck Advisor' },
  { id: 'commander', hash: '#/commander', label: 'Commander Builder' },
];

/** A first visit is one with no saved collection and no tool opened before. */
function currentRoute(): Route {
  return parseRoute(window.location.hash, { firstVisit: !hasVisited() && loadCollection() === null });
}

interface CommanderProps {
  initialCommander?: string;
  explainAvailable: boolean;
}

function CommanderBuilder({ initialCommander, explainAvailable }: CommanderProps) {
  const [result, setResult] = useState<BuildDeckResult | null>(null);
  const [saved] = useState(() => loadCollection());
  const [explanation, setExplanation] = useState<string | undefined>();
  const [explaining, setExplaining] = useState(false);

  const handleResult = useCallback((r: BuildDeckResult) => {
    setResult(r);
    setExplanation(undefined);
  }, []);

  const handleExplain = useCallback(async () => {
    if (!result) return;
    setExplaining(true);
    try {
      const exp = await api.explainDeck(result.deck, result.deck.commander.name);
      setExplanation(exp.explanation);
    } catch (err) {
      const message = err instanceof ApiError ? (err.body as { message?: string } | undefined)?.message : undefined;
      setExplanation(message ?? 'The explanation is not available just now.');
    } finally {
      setExplaining(false);
    }
  }, [result]);

  return (
    <>
      <p className="view-lede">A full Commander deck around any commander, with or without a collection</p>
      {!result ? (
        <BuildForm
          onResult={handleResult}
          initialCommander={initialCommander}
          explainAvailable={explainAvailable}
          savedCollection={saved && saved.uniqueCards > 0 && !saved.sample
            ? { cards: saved.cards, uniqueCards: saved.uniqueCards, label: saved.label }
            : undefined}
        />
      ) : (
        <div>
          <button className="back-btn" onClick={() => setResult(null)}>
            ← Build Another Deck
          </button>
          <DeckView
            result={result}
            onExplain={explainAvailable ? handleExplain : undefined}
            explaining={explaining}
            explanation={explanation}
          />
        </div>
      )}
    </>
  );
}

export function App() {
  const [route, setRoute] = useState<Route>(currentRoute);
  const [status, setStatus] = useState<AdvisorStatus | null>(null);

  useEffect(() => {
    const onHashChange = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Once a tool has been opened, a bare address goes straight back to the tools.
  useEffect(() => {
    if (route.view !== 'start') markVisited();
    window.scrollTo?.(0, 0);
  }, [route]);

  // What this server can do (chat, explanations), for the start page and the Commander Builder.
  useEffect(() => {
    advisorApi.status().then(setStatus).catch(() => setStatus(null));
  }, []);

  const routeKey = `${route.view}?${route.params.toString()}`;

  return (
    <div className="app">
      <header className="app-header">
        <h1><a href="#/start" className="app-title">MTG Deck Builder</a></h1>
        <nav className="app-nav" aria-label="Tools">
          {NAV.map(v => (
            <a key={v.id} href={v.hash} className={v.id === route.view ? 'is-active' : ''} aria-current={v.id === route.view ? 'page' : undefined}>
              {v.label}
            </a>
          ))}
        </nav>
      </header>

      <main className="app-main">
        {route.view === 'start' && <StartPage chatAvailable={status?.agent?.available} />}
        {route.view === 'advisor' && <AdvisorPage key={routeKey} intent={route.params} />}
        {route.view === 'commander' && (
          <CommanderBuilder
            key={routeKey}
            initialCommander={route.params.get('commander') ?? undefined}
            explainAvailable={status?.explain?.available === true}
          />
        )}
      </main>
    </div>
  );
}
