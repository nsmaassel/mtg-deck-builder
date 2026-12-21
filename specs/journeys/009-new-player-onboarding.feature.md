# Journey: New Player Onboarding — Build a Commander Deck Without a Collection

**Tags:** `@smoke @regression @onboarding`

## Background

A new or returning MTG player wants to get into Commander but doesn't have an MTG Arena collection export — they might have no digital collection, or just want to explore deck ideas before committing. The app should let them pick a commander and immediately build a full 100-card deck from the cards that fit that commander best, with optional budget constraints. The recommendations are computed from Scryfall's card data and Tagger tags; they are not play statistics for the commander, and the page says so.

---

## Scenario: Build a deck with no collection — happy path

**Given** I am on the Commander Builder (from the start page, or `#/commander`)
**Then** no collection is asked for: "Your cards" is marked optional and its box is hidden
**When** I click the example commander "Krenko, Mob Boss" (or type a name and pick a suggestion, by mouse or keyboard)
**And** I click "Build Deck"
**Then** I should see a complete 100-card Commander deck
**And** The deck should be built from the top recommendations for Krenko, and say it is built around Goblins
**And** All cards except basic lands should be marked as unowned (since I provided no collection)
**And** The page should credit Scryfall for the card data and tags
**And** No error should be shown

---

## Scenario: Build a budget deck with no collection

**Given** I am on the Commander Builder with no collection
**And** I enter "Atraxa, Praetors' Voice" as the commander
**And** I select "Budget" build mode
**And** I set max price per card to $3.00
**When** I click "Build Deck"
**Then** I should see a complete 100-card Commander deck
**And** Unowned cards above $3 should be excluded from the deck
**And** Gaps analysis should show the cards to get with their prices

---

## Scenario: A commander is still required

**Given** I am on the Commander Builder
**And** I leave the commander field empty
**When** I click "Build Deck"
**Then** I am asked to pick a commander, next to the button
**And** the message goes as soon as I type a name

---

## Scenario: Add a collection, if I like

**Given** I am on the Commander Builder
**When** I click "Paste a collection" and paste a card list
**Then** the cards I own come first in the build
**And** "Only My Cards" becomes available as a build mode
**And** the box links to the Deck Advisor's guide for getting a collection out of Arena

---

## Scenario: Reuse the collection the Deck Advisor saved

**Given** I loaded my own collection in the Deck Advisor (not a sample)
**When** I open the Commander Builder
**Then** I am offered "Use my saved collection (N cards, from the Deck Advisor)", unticked
**When** I tick it and build
**Then** the saved cards (oracle id to count) are sent with the build and count as owned
**And** ids the card index does not know are skipped

---

## Scenario: Invalid collection text is still rejected when provided

**Given** I pasted "this is not a valid collection!!!" as my collection
**And** I enter "Krenko, Mob Boss" as the commander
**When** I click "Build Deck"
**Then** I see an error about the collection format, next to the button
**And** No deck should be built

---

## Scenario: Owned-only mode needs a collection

**Given** I have not added a collection
**Then** The "Only My Cards" build mode is not offered, and the hint says it appears once I add one
**And** If I had selected it and then removed the collection, the mode falls back to "Balanced"

---

## Scenario: No AI promises when the server has no model

**Given** the server has no model key (`/api/advisor/status` reports `explain.available: false`)
**Then** the "How it works" guide does not promise a written walkthrough
**And** a built deck has no "Explain this deck (AI)" button

---

## Scenario: Onboarding guide is visible

**Given** I am on the Commander Builder
**Then** I should see a "How it works" guide explaining the three steps
**And** The guide should say a collection is optional
