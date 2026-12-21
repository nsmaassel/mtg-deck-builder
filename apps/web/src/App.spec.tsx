import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { App } from './App';

vi.mock('./api', () => ({
  api: {
    searchCommanders: vi.fn().mockResolvedValue({ commanders: [] }),
    parseCollection: vi.fn(),
    buildDeck: vi.fn(),
    explainDeck: vi.fn(),
    getThemes: vi.fn(),
  },
}));

vi.mock('./advisor/api', () => ({
  advisorApi: { status: vi.fn().mockResolvedValue({ ready: true, formats: [], meta: [], agent: { available: false }, explain: { available: false } }) },
}));

vi.mock('./advisor/AdvisorPage', () => ({
  AdvisorPage: ({ intent }: { intent?: URLSearchParams }) => <div data-testid="advisor-page">{intent?.toString()}</div>,
}));

describe('App', () => {
  beforeEach(() => {
    window.location.hash = '';
    localStorage.clear();
  });

  it('renders the page title as a way back to the start, and every screen in the navigation', async () => {
    render(<App />);
    expect(screen.getByRole('link', { name: 'MTG Deck Builder' })).toHaveAttribute('href', '#/start');
    for (const name of ['Start', 'Deck Advisor', 'Commander Builder']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }
    await act(async () => {});
  });

  it('opens on the start page for a first visit', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /what do you want to do/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByText(/chat with the advisor is switched off/i)).toBeInTheDocument();
  });

  it('opens on the deck advisor once a tool has been used', async () => {
    localStorage.setItem('mtg:visited:v1', '1');
    render(<App />);
    expect(screen.getByTestId('advisor-page')).toBeInTheDocument();
    await act(async () => {});
  });

  it('opens on the deck advisor when a collection is saved', async () => {
    localStorage.setItem('mtg-advisor:collection:v1', JSON.stringify({ cards: { a: 1 }, label: 'x', totalCards: 1, uniqueCards: 1, sample: false }));
    render(<App />);
    expect(screen.getByTestId('advisor-page')).toBeInTheDocument();
    await act(async () => {});
  });

  it('remembers the visit once a tool is opened', async () => {
    window.location.hash = '#/advisor?try=sample';
    render(<App />);
    expect(screen.getByTestId('advisor-page')).toHaveTextContent('try=sample');
    expect(localStorage.getItem('mtg:visited:v1')).toBe('1');
    await act(async () => {});
  });

  it('renders the Commander build form at #/commander, with a commander from the link', async () => {
    window.location.hash = '#/commander?commander=Krenko%2C+Mob+Boss';
    render(<App />);
    expect(screen.getByLabelText(/Commander Name/i)).toHaveValue('Krenko, Mob Boss');
    expect(screen.queryByTestId('advisor-page')).toBeNull();
    await act(async () => {});
  });
});
