import { test, expect } from '@playwright/test';

/**
 * Journey 15: a first visit. Each path on the start page shows something useful
 * with nothing set up. Needs the card index and the meta snapshots on the server.
 */
test.describe('Journey 15: First Run', () => {
  test('@smoke @onboarding a first visit opens on the three paths, and a returning one on the tools', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /what do you want to do/i })).toBeVisible();
    for (const name of [/build a commander deck/i, /find an arena deck you can build/i, /check a decklist/i]) {
      await expect(page.getByRole('heading', { level: 3, name })).toBeVisible();
    }

    await page.getByRole('link', { name: 'Deck Advisor' }).click();
    await expect(page.getByRole('heading', { name: /play the top decks/i })).toBeVisible();

    // Back with no address: straight to the tools. The title still leads to the start page.
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /play the top decks/i })).toBeVisible();
    await page.getByRole('link', { name: 'MTG Deck Builder' }).click();
    await expect(page.getByRole('heading', { name: /what do you want to do/i })).toBeVisible();
  });

  test('@smoke @onboarding Commander: an example commander builds a deck with no collection', async ({ page }) => {
    await page.goto('/#/start');
    await page.getByRole('region', { name: /build a commander deck/i }).getByRole('link', { name: 'Krenko, Mob Boss' }).click();
    await expect(page.locator('#commander')).toHaveValue('Krenko, Mob Boss');
    await page.locator('.build-btn').click();
    await expect(page.locator('.deck-header h2')).toContainText('Krenko', { timeout: 30_000 });
    await expect(page.locator('.deck-stats')).toContainText('100 cards');
  });

  test('@smoke @onboarding Arena: a sample collection ranks the meta by what it owns', async ({ page }) => {
    await page.goto('/#/start');
    await page.getByRole('link', { name: /try it with a sample collection/i }).click();
    await expect(page.getByText(/Sample collection: Newcomer/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('made-up data')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'You own' })).toBeVisible({ timeout: 15_000 });

    await page.locator('.meta-browser button').first().click();
    await expect(page.getByRole('complementary', { name: 'A version you can build' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Copy for Arena import' })).toBeVisible();
  });

  test('@regression @onboarding Arena: a deck checked with no collection offers a sample instead of a wall of gaps', async ({ page }) => {
    await page.goto('/#/advisor');
    await page.locator('.meta-browser button').first().click();
    await expect(page.getByText(/No collection loaded/)).toBeVisible({ timeout: 30_000 });
    const plan = page.getByRole('complementary', { name: 'A version you can build' });
    await expect(plan.locator('.steps')).toHaveCount(0);
    await expect(plan.getByRole('button', { name: 'Copy for Arena import' })).toBeVisible();
    await page.getByRole('button', { name: /try a sample collection/i }).click();
    await expect(plan.locator('.steps')).toBeVisible({ timeout: 30_000 });
  });

  test('@smoke @onboarding Check a list: the example list is checked straight away', async ({ page }) => {
    await page.goto('/#/start');
    await page.getByRole('link', { name: /try an example list/i }).click();
    await expect(page.getByRole('textbox', { name: /Decklist/ })).toHaveValue(/Krenko, Mob Boss/);
    await expect(page.getByRole('heading', { level: 2, name: /Example: Krenko goblins/ })).toBeVisible({ timeout: 30_000 });
    // A legal list: no problems box, and the combos it holds are listed.
    await expect(page.getByRole('note', { name: 'Problems with this list' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Combos in this list' })).toBeVisible();
  });

  test('@regression @onboarding Load my collection: the guide is open, for Windows and Mac, and reopens on a bad file', async ({ page }) => {
    await page.goto('/#/start');
    await page.getByRole('link', { name: /load my collection/i }).click();
    const guide = page.locator('details.howto');
    await expect(guide).toHaveAttribute('open', '');
    await expect(guide).toContainText('~/Library/Logs/Wizards Of The Coast/MTGA/Player.log');

    await guide.locator('summary').click();
    await expect(guide).not.toHaveAttribute('open', '');
    await page.locator('#collection-paste').fill('this is not a collection');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.locator('.collection-panel [role="alert"]')).toBeVisible();
    await expect(guide).toHaveAttribute('open', '');
  });

  test('@regression @onboarding switched-off chat is a footnote, not a panel', async ({ page, request }) => {
    const status = await (await request.get('/api/advisor/status')).json() as { agent?: { available: boolean } };
    test.skip(status.agent?.available === true, 'this server has chat');
    await page.goto('/#/advisor');
    await expect(page.getByRole('heading', { name: /play the top decks/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ask the advisor' })).toHaveCount(0);
    await expect(page.getByText(/Chat with the advisor is switched off/)).toBeVisible();
  });

  test('@regression @onboarding the start page fits a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/start');
    await expect(page.getByRole('link', { name: /choose a commander/i })).toBeInViewport();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
});
