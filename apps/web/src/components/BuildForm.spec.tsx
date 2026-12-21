import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BuildForm } from './BuildForm';

// ---------------------------------------------------------------------------
// Mock the api module
// ---------------------------------------------------------------------------
const mockBuildDeck = vi.fn();
const mockSearchCommanders = vi.fn();

vi.mock('../api', () => ({
  api: {
    buildDeck: (...args: unknown[]) => mockBuildDeck(...args),
    searchCommanders: (...args: unknown[]) => mockSearchCommanders(...args),
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SAMPLE_COLLECTION = `1 Sol Ring
1 Arcane Signet
1 Command Tower
4 Plains
4 Island`;

const SAVED = { cards: { 'oracle-sol-ring': 1, 'oracle-goblin-chieftain': 2 }, uniqueCards: 2, label: 'Your collection (tracker export)' };

const BUILT = {
  deck: { commander: { name: 'Krenko, Mob Boss' }, slots: {}, totalCards: 100 },
  analysis: { averageCmc: 2.5, topPicksCoveragePercent: 40, themes: [], colorDistribution: {}, commanderName: 'Krenko', manaCurve: {} },
  gaps: { missingCards: [], budgetUpgrades: [], premiumUpgrades: [] },
  powerLevel: { bracket: 2, score: 4, label: 'Battlecruiser', signals: { gameChangers: [], tutors: [], massLandDenial: [], extraTurns: [], avgCmc: 2.5, interactionCount: 8, topPicksCoverage: 40, fastManaRatio: 0.05, twoCardComboCount: 0 }, explanation: [], targetSuggestions: [] },
};

function renderForm(props: Partial<React.ComponentProps<typeof BuildForm>> = {}) {
  const onResult = props.onResult ?? vi.fn();
  render(<BuildForm onResult={onResult} {...props} />);
  return { onResult };
}

const modeOptions = () =>
  Array.from((screen.getByRole('combobox', { name: /build mode/i }) as HTMLSelectElement).options).map(o => o.value);

describe('BuildForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchCommanders.mockResolvedValue({ commanders: [] });
  });

  it('renders commander input, mode select, bracket select and submit button', () => {
    renderForm();
    expect(screen.getByRole('textbox', { name: /commander/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /build mode/i })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /target power level/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /build deck/i })).toBeInTheDocument();
  });

  it('offers the five brackets by the names Wizards gave them in December 2026', () => {
    renderForm();
    const select = screen.getByRole('combobox', { name: /target power level/i }) as HTMLSelectElement;
    const named = [...select.options].filter(option => /^[1-5]$/.test(option.value)).map(option => option.text);
    expect(named.map(text => text.replace(/ \(.*/, ''))).toEqual(['1 — Exhibition', '2 — Battlecruiser', '3 — Clash', '4 — High-Power', '5 — Unlimited']);
    expect(named[3]).toContain('no land denial');
  });

  it('renders the "How it works" guide, which says a collection is optional', () => {
    renderForm();
    expect(screen.getByRole('heading', { name: /how it works/i })).toBeInTheDocument();
    expect(screen.getByText(/choose your commander/i)).toBeInTheDocument();
    expect(screen.getByText(/full 100-card deck/i)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /how it works/i })).toHaveTextContent(/optional/i);
  });

  it('promises a written walkthrough only when the server can write one', () => {
    const { unmount } = render(<BuildForm onResult={vi.fn()} />);
    expect(screen.getByRole('region', { name: /how it works/i })).not.toHaveTextContent(/AI|walkthrough/);
    unmount();
    render(<BuildForm onResult={vi.fn()} explainAvailable />);
    expect(screen.getByRole('region', { name: /how it works/i })).toHaveTextContent(/walkthrough/);
  });

  it('credits Scryfall for the card data and says the recommendations are its own', () => {
    renderForm();
    const credit = document.querySelector('.data-credit')!;
    expect(credit).toHaveTextContent('Card data and tags: Scryfall');
    expect(credit).toHaveTextContent('they are not play statistics for your commander');
  });

  describe('with no collection (the default)', () => {
    it('needs only a commander: no collection box, and owned-only is not offered', () => {
      renderForm();
      expect(screen.queryByRole('textbox', { name: /collection/i })).not.toBeInTheDocument();
      expect(modeOptions()).not.toContain('owned-only');
    });

    it('builds with no collection', async () => {
      mockBuildDeck.mockResolvedValue(BUILT);
      const { onResult } = renderForm();
      await userEvent.type(screen.getByRole('textbox', { name: /commander/i }), 'Krenko, Mob Boss');
      await userEvent.click(screen.getByRole('button', { name: /build deck/i }));
      await waitFor(() => expect(mockBuildDeck).toHaveBeenCalledWith('', 'Krenko, Mob Boss', 'prefer-owned', undefined, undefined, undefined));
      expect(onResult).toHaveBeenCalled();
    });

    it('asks for a commander next to the button, and clears the message once one is typed', async () => {
      renderForm();
      await userEvent.click(screen.getByRole('button', { name: /build deck/i }));
      expect(screen.getByRole('alert')).toHaveTextContent(/commander/i);
      expect(mockBuildDeck).not.toHaveBeenCalled();
      await userEvent.type(screen.getByRole('textbox', { name: /commander/i }), 'K');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows a failed build next to the button', async () => {
      mockBuildDeck.mockRejectedValue(new Error('Commander not found'));
      renderForm();
      await userEvent.type(screen.getByRole('textbox', { name: /commander/i }), 'Nobody');
      await userEvent.click(screen.getByRole('button', { name: /build deck/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Commander not found');
    });
  });

  describe('example commanders and suggestions', () => {
    it('fills the commander from an example', async () => {
      renderForm();
      await userEvent.click(screen.getByRole('button', { name: 'Krenko, Mob Boss' }));
      expect(screen.getByRole('textbox', { name: /commander/i })).toHaveValue('Krenko, Mob Boss');
    });

    it('starts with the commander it was opened with', () => {
      renderForm({ initialCommander: 'Atraxa, Praetors\' Voice' });
      expect(screen.getByRole('textbox', { name: /commander/i })).toHaveValue('Atraxa, Praetors\' Voice');
    });

    it('offers suggestions as buttons, so they can be picked from the keyboard', async () => {
      mockSearchCommanders.mockResolvedValue({ commanders: [{ name: 'Krenko, Tin Street Kingpin' }] });
      renderForm();
      await userEvent.type(screen.getByRole('textbox', { name: /commander/i }), 'Kren');
      const suggestion = await screen.findByRole('button', { name: 'Krenko, Tin Street Kingpin' });
      suggestion.focus();
      await userEvent.keyboard('{Enter}');
      expect(screen.getByRole('textbox', { name: /commander/i })).toHaveValue('Krenko, Tin Street Kingpin');
    });
  });

  describe('adding a collection', () => {
    it('reveals a collection box on request and sends what is pasted; owned-only is then offered', async () => {
      mockBuildDeck.mockResolvedValue(BUILT);
      renderForm();
      await userEvent.click(screen.getByRole('button', { name: /paste a collection/i }));
      await userEvent.type(screen.getByRole('textbox', { name: /collection/i }), SAMPLE_COLLECTION);
      expect(modeOptions()).toContain('owned-only');
      await userEvent.type(screen.getByRole('textbox', { name: /commander/i }), 'Krenko, Mob Boss');
      await userEvent.click(screen.getByRole('button', { name: /build deck/i }));
      await waitFor(() => expect(mockBuildDeck).toHaveBeenCalledWith(expect.stringContaining('Sol Ring'), 'Krenko, Mob Boss', 'prefer-owned', undefined, undefined, undefined));
    });

    it('offers the collection saved by the deck advisor, unticked, and sends its cards when ticked', async () => {
      mockBuildDeck.mockResolvedValue(BUILT);
      renderForm({ savedCollection: SAVED });
      const use = screen.getByRole('checkbox', { name: /use my saved collection/i });
      expect(use).not.toBeChecked();
      expect(modeOptions()).not.toContain('owned-only');

      await userEvent.click(use);
      expect(modeOptions()).toContain('owned-only');
      await userEvent.type(screen.getByRole('textbox', { name: /commander/i }), 'Krenko, Mob Boss');
      await userEvent.click(screen.getByRole('button', { name: /build deck/i }));
      await waitFor(() => expect(mockBuildDeck).toHaveBeenCalledWith('', 'Krenko, Mob Boss', 'prefer-owned', undefined, undefined, SAVED.cards));
    });

    it('falls back to a usable mode when the collection is taken away', async () => {
      renderForm({ savedCollection: SAVED });
      await userEvent.click(screen.getByRole('checkbox', { name: /use my saved collection/i }));
      await userEvent.selectOptions(screen.getByRole('combobox', { name: /build mode/i }), 'owned-only');
      await userEvent.click(screen.getByRole('checkbox', { name: /use my saved collection/i }));
      expect((screen.getByRole('combobox', { name: /build mode/i }) as HTMLSelectElement).value).toBe('prefer-owned');
    });
  });

  // 6. Budget input shown when mode = 'budget'
  it('reveals budget input when mode is changed to budget', async () => {
    renderForm();
    expect(screen.queryByLabelText(/max price/i)).not.toBeInTheDocument();

    const modeSelect = screen.getByRole('combobox', { name: /build mode/i });
    await userEvent.selectOptions(modeSelect, 'budget');

    expect(screen.getByLabelText(/max price/i)).toBeInTheDocument();
  });

  // 7. Budget input hidden when mode changes away from 'budget'
  it('hides budget input when mode changes away from budget', async () => {
    renderForm();
    const modeSelect = screen.getByRole('combobox', { name: /build mode/i });

    await userEvent.selectOptions(modeSelect, 'budget');
    expect(screen.getByLabelText(/max price/i)).toBeInTheDocument();

    await userEvent.selectOptions(modeSelect, 'prefer-owned');
    expect(screen.queryByLabelText(/max price/i)).not.toBeInTheDocument();
  });

  // 10. Loading state
  it('shows "Building deck..." on submit button while building', async () => {
    let resolvePromise!: (v: unknown) => void;
    mockBuildDeck.mockReturnValue(new Promise(res => { resolvePromise = res; }));

    renderForm();
    await userEvent.type(screen.getByRole('textbox', { name: /commander/i }), 'Krenko, Mob Boss');

    const submitBtn = screen.getByRole('button', { name: /build deck/i });
    await userEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /building deck/i })).toBeDisabled();
    });

    // Clean up — resolve the hanging promise
    resolvePromise(null);
  });
});
