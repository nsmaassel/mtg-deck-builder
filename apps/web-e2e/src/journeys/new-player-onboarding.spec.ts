import { test, expect } from '@playwright/test';
import { DeckBuilderPage } from '../pages/deck-builder.page';

test.describe('Journey 9: New Player Onboarding — Build Without a Collection', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/commander');
  });

  test('@smoke @onboarding builds a 100-card deck with no collection', async ({ page }) => {
    const builder = new DeckBuilderPage(page);

    // The guide says a collection is optional, and no collection box is in the way.
    await expect(page.locator('.onboarding-guide')).toContainText(/optional/i);
    expect(await builder.collectionHidden()).toBe(true);

    // Owned-only mode is not offered without a collection
    const modeOptions = await builder.modeSelect.locator('option').allTextContents();
    expect(modeOptions.some(t => /only my cards/i.test(t))).toBe(false);

    // An example commander fills the field.
    await page.getByRole('button', { name: 'Krenko, Mob Boss' }).click();
    await expect(builder.commanderInput).toHaveValue('Krenko, Mob Boss');
    await builder.submitBuild();
    await builder.waitForDeck();

    await expect(builder.deckHeader()).toContainText('Krenko');
    await expect(builder.deckStats()).toContainText('100 cards');
    // The deck says what it was built around and where its data comes from.
    await expect(page.locator('.deck-themes')).toContainText('Goblin');
    await expect(page.locator('.data-credit').first()).toContainText('Scryfall');

    // Nothing is owned since no collection was provided, apart from the basic lands everyone has
    const ownedNames = await page.locator('.card-item:not(.card-unowned) .card-name').allTextContents();
    expect(ownedNames.every(name => name.trim() === 'Mountain')).toBe(true);
    expect(await builder.unownedCards().count()).toBeGreaterThan(60);
  });

  test('@regression @onboarding validates commander is required', async ({ page }) => {
    const builder = new DeckBuilderPage(page);
    await builder.submitBuild();
    await expect(builder.formError()).toContainText(/commander/i);
  });

  test('@regression @onboarding a pasted collection is optional and offers owned-only', async ({ page }) => {
    const builder = new DeckBuilderPage(page);
    await builder.pasteCollection('1 Sol Ring\n1 Goblin Chieftain');
    await expect(builder.collectionInput).toBeVisible();
    const modeOptions = await builder.modeSelect.locator('option').allTextContents();
    expect(modeOptions.some(t => /only my cards/i.test(t))).toBe(true);
  });

  test('@regression @onboarding no AI explanation is offered when the server cannot write one', async ({ page, request }) => {
    const status = await (await request.get('/api/advisor/status')).json() as { explain?: { available: boolean } };
    test.skip(status.explain?.available === true, 'this server can explain decks');
    const builder = new DeckBuilderPage(page);
    await builder.enterCommander('Krenko, Mob Boss');
    await builder.submitBuild();
    await builder.waitForDeck();
    await expect(builder.explainButton()).toHaveCount(0);
  });
});
