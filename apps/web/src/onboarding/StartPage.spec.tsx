import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { StartPage } from './StartPage';

const path = (link: HTMLElement) => link.getAttribute('href');

describe('StartPage', () => {
  it('offers the three things a new visitor can do', () => {
    render(<StartPage />);
    expect(screen.getByRole('heading', { level: 2, name: /what do you want to do/i })).toBeInTheDocument();
    for (const name of [/build a commander deck/i, /find an arena deck you can build/i, /check a decklist/i]) {
      expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
    }
  });

  it('opens the commander builder, with an example commander filled in if one is picked', () => {
    render(<StartPage />);
    const card = screen.getByRole('region', { name: /build a commander deck/i });
    expect(path(within(card).getByRole('link', { name: /choose a commander/i }))).toBe('#/commander');
    expect(path(within(card).getByRole('link', { name: 'Krenko, Mob Boss' }))).toBe('#/commander?commander=Krenko%2C+Mob+Boss');
  });

  it('lets an Arena player try a sample collection or bring their own', () => {
    render(<StartPage />);
    const card = screen.getByRole('region', { name: /find an arena deck/i });
    expect(path(within(card).getByRole('link', { name: /try it with a sample collection/i }))).toBe('#/advisor?try=sample');
    expect(path(within(card).getByRole('link', { name: /load my collection/i }))).toBe('#/advisor?focus=import');
    expect(card).toHaveTextContent(/Standard and Pioneer/);
  });

  it('lets anyone check an example list or paste their own', () => {
    render(<StartPage />);
    const card = screen.getByRole('region', { name: /check a decklist/i });
    expect(path(within(card).getByRole('link', { name: /try an example list/i }))).toBe('#/advisor?try=example');
    expect(path(within(card).getByRole('link', { name: /paste my list/i }))).toBe('#/advisor?tab=paste');
  });

  it('says what this server cannot do, once it knows', () => {
    const { rerender } = render(<StartPage />);
    expect(screen.queryByText(/chat/i)).not.toBeInTheDocument();
    rerender(<StartPage chatAvailable={false} />);
    expect(screen.getByText(/chat with the advisor is switched off on this server/i)).toBeInTheDocument();
    rerender(<StartPage chatAvailable />);
    expect(screen.queryByText(/switched off/i)).not.toBeInTheDocument();
  });
});
