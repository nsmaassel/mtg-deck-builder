# Feature: Owned Cards Only Mode

**Journey ID:** J-003  
**Business Value:** Users who only want to play what they physically own need the app to respect hard collection constraints.  
**Test File:** `apps/web-e2e/src/journeys/owned-only.spec.ts`  
**Tags:** `@regression`

---

```gherkin
Feature: Owned-only deck build mode

  Scenario: All non-basic cards come from collection
    Given I have a collection of 80 non-basic cards
    And I select "🔒 Owned Only — use strictly what you own" build mode
    When I build a deck for "Krenko, Mob Boss"
    Then every non-land card in the deck should appear in my collection export
    And basic lands (Plains, Island, Swamp, Mountain, Forest) are always allowed
    And every owned card that can go in the deck is scored for this commander, not only cards on a top list
    # The card index knows every card, so the result is the best deck the collection allows
    # The deck may be under 100 cards if collection is too small — that is acceptable

Scenario: Unowned indicator not shown in owned-only mode
    Given I build in owned-only mode with a 80-card collection
    When the deck is displayed
    Then cards should NOT show the unowned dot (	) indicator
    # All cards in the result are owned by definition

  Scenario: Owned-only mode requires a collection
    Given I select "?? Only My Cards" build mode
    And I have NOT pasted a collection
    When I attempt to build a deck
    Then the request should be rejected with a clear error
    And no broken partial deck should be produced
    # The UI hides this mode for new players who skip their collection; the API
    # also guards against it, returning 400 instead of a malformed under-100 deck

  Scenario: Prefer-owned mode fills gaps with recommendations
    Given I have a 15-card collection
    And I select "Balanced — top recommendations, use your cards when possible" mode
    When I build a deck
    Then owned cards should appear in the deck
    And the remaining slots should be filled with the recommendations for the commander
    And unowned fill cards should show the ○ unowned indicator
```

---

## Mode Behaviors

| Mode | Collection cards used | Unowned cards | Notes |
|------|----------------------|---------------|-------|
| `prefer-owned` (default) | Boosted in scoring | Added from the top recommendations | Deck always reaches 100 |
| `owned-only` | Only source | Never used | Deck may be <100 if collection too small |
| `budget` | Boosted in scoring | Added if price ≤ budgetMaxPrice | Deck targets 100 |

---

## Acceptance Criteria

| Criterion | How Tested |
|-----------|-----------|
| owned-only mode produces no unowned non-basic cards | Count `.card-item.card-unowned` — should be 0 or only basics |
| prefer-owned mode shows unowned indicator on fill cards | `.card-item.card-unowned` visible with ○ dot |
| mode selector is visible and functional | `#mode` select exists, changing value works |
