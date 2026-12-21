import { test, expect } from '@playwright/test';
import { DeckBuilderPage } from '../pages/deck-builder.page';
import { readFileSync } from 'fs';
import { join } from 'path';

const sampleCollection = readFileSync(join(__dirname, '../fixtures/sample-collection.txt'), 'utf-8');

test.describe('Journey 8: Error States', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/commander');
  });

  test('shows error when submitting without commander', async ({ page }) => {
    const builder = new DeckBuilderPage(page);
    await builder.pasteCollection(sampleCollection);
    await builder.submitBuild();
    await expect(builder.deckHeader()).not.toBeVisible();
    // The message sits next to the button, and goes once a commander is typed.
    await expect(builder.formError()).toContainText(/commander/i);
    await builder.enterCommander('K');
    await expect(builder.formError()).toHaveCount(0);
  });

  test('shows error for completely invalid input', async ({ page }) => {
    const builder = new DeckBuilderPage(page);
    await builder.pasteCollection('this is not a valid collection at all');
    await builder.enterCommander("Atraxa, Praetors' Voice");
    await builder.submitBuild();
    // API returns 400; the form says so next to the button
    await expect(builder.formError()).toContainText(/collection/i, { timeout: 15000 });
  });
});
