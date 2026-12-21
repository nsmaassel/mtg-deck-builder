import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdvisorPage } from './AdvisorPage';
import type { AdvisorStatus } from './api';
import { archetypeCheck, completeCheck, metaView } from './fixtures';

const mockStatus = vi.fn();
const mockMeta = vi.fn();
const mockCheckArchetype = vi.fn();
const mockCheckDeck = vi.fn();
const mockSample = vi.fn();

vi.mock('./api', () => ({
  advisorApi: {
    status: () => mockStatus(),
    meta: (...args: unknown[]) => mockMeta(...args),
    checkArchetype: (...args: unknown[]) => mockCheckArchetype(...args),
    checkDeck: (...args: unknown[]) => mockCheckDeck(...args),
    sample: (...args: unknown[]) => mockSample(...args),
    importCollection: vi.fn(),
  },
  describeError: (err: unknown) => (err instanceof Error ? err.message : 'failed'),
}));

const status: AdvisorStatus = {
  ready: true,
  agent: { available: true, model: 'gemini-test' },
  cards: { count: 33000, builtAt: '2026-11-09T00:00:00Z', sourceUpdatedAt: '2026-11-09T22:06:00Z' },
  formats: [
    { key: 'standard', label: 'Standard', onArena: true },
    { key: 'brawl', label: 'Brawl', onArena: true },
    { key: 'commander', label: 'Commander', onArena: false },
  ],
  meta: [
    { format: 'standard', from: '2026-10-01', to: '2026-11-08', totalDecks: 250, eventCount: 40, generatedAt: '', sources: metaView.sources },
    { format: 'pioneer', from: '2026-10-01', to: '2026-11-08', totalDecks: 90, eventCount: 12, generatedAt: '', sources: [] },
  ],
};

describe('AdvisorPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockStatus.mockResolvedValue(status);
    mockMeta.mockResolvedValue(metaView);
    mockCheckArchetype.mockResolvedValue(archetypeCheck);
    mockCheckDeck.mockResolvedValue(completeCheck);
  });

  it('opens on the Standard meta and credits its sources', async () => {
    render(<AdvisorPage recheckDelayMs={0} />);
    expect(await screen.findByText('Izzet Prowess')).toBeInTheDocument();
    expect(mockMeta).toHaveBeenCalledWith('standard', null);
    expect(screen.getByRole('link', { name: 'Scryfall' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'MTGODecklistCache' })).toHaveAttribute('href', 'https://example.test/cache');
    expect(screen.getByText(/Your collection stays in this browser/)).toBeInTheDocument();
  });

  it('offers the chat when the server has a model, and says so when it does not', async () => {
    const { unmount } = render(<AdvisorPage recheckDelayMs={0} />);
    await screen.findByText('Izzet Prowess');
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeInTheDocument();
    unmount();

    mockStatus.mockResolvedValue({ ...status, agent: { available: false } });
    render(<AdvisorPage recheckDelayMs={0} />);
    await screen.findByText('Izzet Prowess');
    // No dead panel above the decks: one line at the foot of the page instead.
    expect(screen.queryByRole('heading', { name: 'Ask the advisor' })).not.toBeInTheDocument();
    expect(screen.getByText(/Chat with the advisor is switched off on this server/)).toBeInTheDocument();
  });

  it('checks a meta deck when it is picked', async () => {
    const user = userEvent.setup();
    render(<AdvisorPage recheckDelayMs={0} />);
    await user.click(await screen.findByRole('button', { name: /Izzet Prowess/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Izzet Prowess' })).toBeInTheDocument();
    expect(mockCheckArchetype).toHaveBeenCalledWith('standard', 'izzet-prowess', 0, null, 'inventory');
    expect(screen.getByText(/No collection loaded/)).toBeInTheDocument();
  });

  it('re-checks with the other list, and without wildcards, on request', async () => {
    const user = userEvent.setup();
    localStorage.setItem('mtg-advisor:collection:v1', JSON.stringify({
      cards: { a: 4 }, wildcards: { common: 10, uncommon: 5, rare: 2, mythic: 1 },
      label: 'Your collection (card list)', totalCards: 4, uniqueCards: 1, sample: false,
    }));
    const held = expect.objectContaining({ cards: { a: 4 } });
    render(<AdvisorPage recheckDelayMs={0} />);
    await user.click(await screen.findByRole('button', { name: /Izzet Prowess/ }));
    await screen.findByRole('heading', { level: 2, name: 'Izzet Prowess' });

    await user.click(within(screen.getByRole('navigation', { name: 'Other lists of this deck' })).getByRole('button', { name: /bob/ }));
    await waitFor(() => expect(mockCheckArchetype).toHaveBeenLastCalledWith('standard', 'izzet-prowess', 1, held, 'inventory'));

    await user.click(await screen.findByRole('radio', { name: 'Keep them, swaps only' }));
    await waitFor(() => expect(mockCheckArchetype).toHaveBeenLastCalledWith('standard', 'izzet-prowess', 1, held, 'none'));
  });

  it('switches format', async () => {
    const user = userEvent.setup();
    render(<AdvisorPage recheckDelayMs={0} />);
    await screen.findByText('Izzet Prowess');
    await user.click(screen.getByRole('button', { name: 'Pioneer' }));
    await waitFor(() => expect(mockMeta).toHaveBeenLastCalledWith('pioneer', null));
  });

  it('checks a pasted list in the chosen format', async () => {
    const user = userEvent.setup();
    render(<AdvisorPage recheckDelayMs={0} />);
    await screen.findByText('Izzet Prowess');
    await user.click(screen.getByRole('tab', { name: /Paste a list/ }));
    await user.type(screen.getByLabelText(/Decklist/), '4 Shock');
    await user.selectOptions(screen.getByLabelText('Format'), 'brawl');
    await user.click(screen.getByRole('button', { name: 'Check this deck' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'Mono-Red Burn' })).toBeInTheDocument();
    expect(mockCheckDeck).toHaveBeenCalledWith('4 Shock', 'brawl', null, 'inventory');
    expect(screen.getByRole('option', { name: 'Commander (paper)' })).toBeInTheDocument();
  });

  it('sends the loaded collection with every request and keeps it for the next visit', async () => {
    const user = userEvent.setup();
    mockSample.mockResolvedValue({
      profile: 'regular', label: 'Regular', description: '', totalCards: 100, uniqueCards: 40,
      collection: { cards: { a: 4 }, wildcards: { common: 60, uncommon: 35, rare: 8, mythic: 3 } },
    });
    render(<AdvisorPage recheckDelayMs={0} />);
    await screen.findByText('Izzet Prowess');
    await user.click(screen.getByRole('button', { name: /Regular/ }));

    await waitFor(() => expect(mockMeta).toHaveBeenLastCalledWith('standard', expect.objectContaining({ cards: { a: 4 }, sample: true })));
    expect(JSON.parse(localStorage.getItem('mtg-advisor:collection:v1') ?? '{}')).toMatchObject({ cards: { a: 4 } });
    expect(await screen.findByRole('columnheader', { name: 'You own' })).toBeInTheDocument();
  });

  it('restores a stored collection on load', async () => {
    localStorage.setItem('mtg-advisor:collection:v1', JSON.stringify({
      cards: { a: 4 }, label: 'Your collection (card list)', totalCards: 4, uniqueCards: 1, sample: false,
    }));
    render(<AdvisorPage recheckDelayMs={0} />);
    expect(await screen.findByText('Your collection (card list)')).toBeInTheDocument();
    await waitFor(() => expect(mockMeta).toHaveBeenCalledWith('standard', expect.objectContaining({ cards: { a: 4 } })));
  });

  it('goes straight to pasting a list when no meta data is built', async () => {
    mockStatus.mockResolvedValue({ ...status, meta: [] });
    render(<AdvisorPage recheckDelayMs={0} />);
    expect(await screen.findByLabelText(/Decklist/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Meta decks' })).toBeDisabled();
    expect(mockMeta).not.toHaveBeenCalled();
  });

  it('explains itself when the server has no card data', async () => {
    mockStatus.mockResolvedValue({ ready: false, formats: [], meta: [] });
    render(<AdvisorPage recheckDelayMs={0} />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('card data is not loaded');
    expect(alert).not.toHaveTextContent('pnpm');
  });

  describe('opened from the start page', () => {
    const sample = {
      profile: 'newcomer', label: 'Newcomer', description: '', totalCards: 100, uniqueCards: 40,
      collection: { cards: { a: 4 }, wildcards: { common: 25, uncommon: 15, rare: 4, mythic: 1 } },
    };

    it('loads a sample collection for "try it with a sample"', async () => {
      mockSample.mockResolvedValue(sample);
      render(<AdvisorPage recheckDelayMs={0} intent={new URLSearchParams('try=sample')} />);
      expect(await screen.findByText(/Sample collection: Newcomer/)).toBeInTheDocument();
      expect(mockSample).toHaveBeenCalledWith('newcomer');
    });

    it('drops a sample that arrives after the visitor loaded their own collection', async () => {
      let answer!: (value: unknown) => void;
      mockSample.mockReturnValue(new Promise(resolve => { answer = resolve; }));
      render(<AdvisorPage recheckDelayMs={0} intent={new URLSearchParams('try=sample')} />);
      await waitFor(() => expect(mockSample).toHaveBeenCalled());
      localStorage.setItem('mtg-advisor:collection:v1', JSON.stringify({
        cards: { b: 1 }, label: 'Your collection (card list)', totalCards: 1, uniqueCards: 1, sample: false,
      }));
      answer(sample);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(screen.queryByText(/Sample collection: Newcomer/)).not.toBeInTheDocument();
    });

    it('keeps a collection already loaded rather than replacing it with a sample', async () => {
      localStorage.setItem('mtg-advisor:collection:v1', JSON.stringify({
        cards: { a: 4 }, label: 'Your collection (card list)', totalCards: 4, uniqueCards: 1, sample: false,
      }));
      render(<AdvisorPage recheckDelayMs={0} intent={new URLSearchParams('try=sample')} />);
      expect(await screen.findByText('Your collection (card list)')).toBeInTheDocument();
      expect(mockSample).not.toHaveBeenCalled();
    });

    it('checks the example list for "try an example list", and shows it in the paste box', async () => {
      render(<AdvisorPage recheckDelayMs={0} intent={new URLSearchParams('try=example')} />);
      await waitFor(() => expect(mockCheckDeck).toHaveBeenCalledWith(expect.stringContaining('Krenko, Mob Boss'), 'commander', null, 'inventory'));
      expect((screen.getByRole('textbox', { name: /Decklist/ }) as HTMLTextAreaElement).value).toContain('Krenko, Mob Boss');
      expect(screen.getByLabelText('Format')).toHaveValue('commander');
    });

    it('opens on the paste tab for "paste my list"', async () => {
      render(<AdvisorPage recheckDelayMs={0} intent={new URLSearchParams('tab=paste')} />);
      expect(await screen.findByRole('textbox', { name: /Decklist/ })).toBeInTheDocument();
    });

    it('opens the import guide for "load my collection"', async () => {
      render(<AdvisorPage recheckDelayMs={0} intent={new URLSearchParams('focus=import')} />);
      const guide = await screen.findByRole('group', { name: /how do i get my collection/i });
      expect(guide).toHaveAttribute('open');
    });
  });

  it('does not offer an Arena sample collection for a paper format', async () => {
    mockCheckDeck.mockResolvedValue({ ...completeCheck, format: 'commander', summary: { ...completeCheck.summary, ownedCards: 0 } });
    render(<AdvisorPage recheckDelayMs={0} intent={new URLSearchParams('try=example')} />);
    expect(await screen.findByText(/No collection loaded/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try a sample collection/i })).not.toBeInTheDocument();
  });

  it('offers a sample collection right where a check says nothing is loaded', async () => {
    const user = userEvent.setup();
    mockSample.mockResolvedValue({
      profile: 'newcomer', label: 'Newcomer', description: '', totalCards: 100, uniqueCards: 40,
      collection: { cards: { a: 4 } },
    });
    render(<AdvisorPage recheckDelayMs={0} />);
    await user.click(await screen.findByRole('button', { name: /Izzet Prowess/ }));
    await screen.findByText(/No collection loaded/);
    await user.click(screen.getByRole('button', { name: /try a sample collection/i }));
    expect(await screen.findByText(/Sample collection: Newcomer/)).toBeInTheDocument();
    await waitFor(() => expect(mockCheckArchetype).toHaveBeenLastCalledWith('standard', 'izzet-prowess', 0, expect.objectContaining({ sample: true }), 'inventory'));
  });

  it('shows the error when a check fails', async () => {
    const user = userEvent.setup();
    mockCheckArchetype.mockRejectedValue(new Error('Archetype not found'));
    render(<AdvisorPage recheckDelayMs={0} />);
    await user.click(await screen.findByRole('button', { name: /Izzet Prowess/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Archetype not found');
  });
});
