import React from 'react';
import { EXAMPLE_COMMANDERS } from '../components/BuildForm';
import './onboarding.css';

interface Props {
  /** From the server's status; left out until it is known. */
  chatAvailable?: boolean;
}

const commanderLink = (name: string) => `#/commander?${new URLSearchParams({ commander: name }).toString()}`;

/**
 * The first screen for a new visitor: the three things the app does, what each needs,
 * and a way to try each one with nothing to set up.
 */
export function StartPage({ chatAvailable }: Props) {
  return (
    <div className="start">
      <section className="start-intro">
        <h2>What do you want to do?</h2>
        <p className="lede">No account and nothing to install. Each option has an example you can try right away.</p>
      </section>

      <div className="start-paths">
        <section className="panel start-path" aria-labelledby="path-commander">
          <p className="start-kicker">Commander · paper</p>
          <h3 id="path-commander">Build a Commander deck</h3>
          <p>Pick a commander and get a full 100-card deck, rated against the Commander Brackets as updated December 14, 2026.</p>
          <p className="start-needs">You need: nothing. Adding your collection is optional.</p>
          <div className="start-chips" aria-label="Example commanders">
            {EXAMPLE_COMMANDERS.map(name => (
              <a key={name} className="chip-btn" href={commanderLink(name)}>{name}</a>
            ))}
          </div>
          <div className="start-actions">
            <a className="btn" href="#/commander">Choose a commander</a>
          </div>
        </section>

        <section className="panel start-path" aria-labelledby="path-arena">
          <p className="start-kicker">MTG Arena · Standard and Pioneer</p>
          <h3 id="path-arena">Find an Arena deck you can build</h3>
          <p>
            See this season's tournament decks ranked by the wildcards you would still need, with cards you own to stand
            in for the rest and a list ready for Arena's import.
          </p>
          <p className="start-needs">You need: a tracker export or your Player.log. Or try a sample collection first.</p>
          <div className="start-actions">
            <a className="btn" href="#/advisor?try=sample">Try it with a sample collection</a>
            <a className="btn btn-secondary" href="#/advisor?focus=import">Load my collection</a>
          </div>
        </section>

        <section className="panel start-path" aria-labelledby="path-check">
          <p className="start-kicker">Any format</p>
          <h3 id="path-check">Check a decklist</h3>
          <p>Paste a list to see its rule problems, the combos in it, and how it compares with tournament lists of the same deck.</p>
          <p className="start-needs">You need: a list copied from any deck site or from Arena.</p>
          <div className="start-actions">
            <a className="btn" href="#/advisor?try=example">Try an example list</a>
            <a className="btn btn-secondary" href="#/advisor?tab=paste">Paste my list</a>
          </div>
        </section>
      </div>

      <p className="start-limits">
        Tournament data covers Standard and Pioneer only; Historic, Timeless, Alchemy and Brawl lists can still be checked.
        {chatAvailable === false && ' Chat with the advisor is switched off on this server; everything else works.'}
      </p>
    </div>
  );
}
