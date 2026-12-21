# Feature: First Run

**Journey ID:** J-015
**Business Value:** A first-time visitor sees what the app does and gets a useful result without setting anything up. The hardest step, getting a collection out of Arena, is never the first thing in the way.
**Test Files:** `apps/web/src/onboarding/*.spec.ts(x)`, `apps/web/src/App.spec.tsx`, `apps/web-e2e/src/journeys/first-run.spec.ts`
**Tags:** `@smoke @regression @onboarding`

---

```gherkin
Feature: First run

  Scenario: A first visit opens on the three paths
    Given this browser has no saved collection and has not opened a tool before
    When I open the app with no address
    Then I see "What do you want to do?" with three paths:
      | Build a Commander deck            | needs nothing; a collection is optional |
      | Find an Arena deck you can build  | Standard and Pioneer; a tracker export or Player.log, or a sample |
      | Check a decklist                  | any format; a list from any deck site |
    And each path has a way to try it with nothing set up
    And the page says what this server cannot do (chat switched off; tournament data only for Standard and Pioneer)

  Scenario: A returning visit goes straight to the tools
    Given this browser has opened a tool before, or has a saved collection
    When I open the app with no address
    Then the Deck Advisor opens
    And the title "MTG Deck Builder" and "Start" in the navigation lead back to the start page
    And #/advisor and #/commander links work as before

  Scenario: Commander with no setup
    When I pick an example commander on the start page
    Then the Commander Builder opens with that commander filled in
    And "Build Deck" builds a 100-card deck with no collection

  Scenario: Arena with no setup
    When I choose "Try it with a sample collection"
    Then the "Newcomer" sample collection is loaded and marked as made-up data
    And the meta decks are ranked by what it owns
    But a collection I had already loaded is kept, not replaced

  Scenario: Bring my own Arena collection
    When I choose "Load my collection"
    Then the Deck Advisor opens with the guide to getting a collection out of Arena already open

  Scenario: Check a list with no setup
    When I choose "Try an example list"
    Then the example Commander list is put in the paste box and checked
    When I choose "Paste my list" instead
    Then the paste box is open and empty

  Scenario: Switched-off features
    Given the server has no model key
    Then the Deck Advisor shows no chat panel, and its footer says chat is switched off
    And the Commander Builder offers no AI explanation and promises none

  Scenario: On a phone
    Given a 390px-wide screen
    Then the start page has no sideways scrolling and the first path's button is on screen
```

---

## Notes

- "Visited" is a flag in this browser's storage (`mtg:visited:v1`), set when a tool is opened. Clearing site data shows the start page again, which is harmless.
- The start page passes what the visitor wants to do in the address: `#/commander?commander=…`, `#/advisor?try=sample`, `#/advisor?try=example`, `#/advisor?tab=paste`, `#/advisor?focus=import`. These links can be shared.
- A "try" link (`try=sample`, `try=example`) is replaced by `#/advisor` once acted on, so reloading the page does not run it again.
- A Commander bracket for a pasted list is not offered yet: only the Commander Builder rates brackets. Nick chose to keep that out of the onboarding work (2026-12-21); it has no issue yet.
