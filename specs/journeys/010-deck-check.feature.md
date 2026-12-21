# Feature: Check a Deck Against My Collection

**Journey ID:** J-010  
**Business Value:** Deck sites tell an Arena player which cards they are missing and stop there. This journey answers the next question: what do I play instead?  
**Test Files:** `libs/deck-advisor/src/lib/{gap,substitutes,plan}.spec.ts`, `apps/api/src/routes/advisor.integration.spec.ts`, `apps/web/src/advisor/DeckCheckView.spec.tsx`  
**Tags:** `@smoke @regression`

---

```gherkin
Feature: Deck check with stand-ins for missing cards

  Background:
    Given the card index has been built
    And I have loaded a collection

  Scenario: See what I own and what the rest costs
    Given I paste a Standard decklist copied from a deck site
    When I check the deck
    Then each card shows whether I own every copy, some copies, or none
    And I see the wildcards needed to build the deck exactly, by rarity
    And basic lands never count as missing

  Scenario: Stand-ins come with their reasons
    Given the deck plays 4 copies of a rare I do not own
    When I open the stand-ins for that card
    Then I see cards from my collection that do the same job, best match first
    And each one says why it matches (shared role, mana value, card type)
    And each one says what it fails to do when it misses the point of the original
    And every stand-in is legal in the format and castable in the deck's colours

  Scenario: A cheaper craft is offered alongside owned cards
    Given a missing rare has an uncommon that does the same job
    When I open the stand-ins
    Then the uncommon is listed as a craft with the wildcard it costs

  Scenario: A version I can build today
    Given I am missing several cards and hold a few wildcards
    When the deck is checked
    Then wildcards go to the cards that are hardest to replace
    And every other missing card is swapped for the closest card I own
    And the resulting list has the same number of cards as the original
    And I can copy it in MTG Arena import format

  Scenario: Keep my wildcards
    Given the plan spends wildcards
    When I choose "Keep them, swaps only"
    Then the plan uses no wildcards and fills every gap from my collection

  Scenario: Lands are replaced by lands
    Given the deck plays a dual land I do not own
    Then its stand-ins are lands that make the same colours
    And lands that enter tapped or restrict their mana are marked down
    And basic lands are the fallback

  Scenario: Commander and Brawl decks
    Given I paste a Brawl deck with a Commander section
    Then stand-ins respect the commander's colour identity and the singleton rule
    And a missing commander is never swapped, only crafted

  Scenario: Cards that cannot be played
    Given the list contains a card that is not legal in the format, or not on Arena
    Then the card is flagged with the reason and counts as missing
    And it is replaced like any other missing card

  Scenario: A list that is not a legal deck
    Given the list is short, over a copy limit, or holds banned or off-colour cards
    Then I am told each problem in a sentence, with the cards it is about
    And a line that matches no card is shown with the nearest real name

  Scenario: How my list differs from the tournament lists
    Given the format has a meta and my pasted list resembles one of its archetypes
    Then I see which archetype it resembles and how closely
    And the cards most of that archetype's lists play that mine lacks, with what I own of them
    And the spells mine plays that few of those lists do
    And the sideboard cards most of them bring that I have nowhere

  Scenario: What the deck is built around
    Given most of the list's payoff cards point the same way (spells, sacrifice, a creature type), or it has a commander
    Then I am told what it is built around and what in the list says so
    And a stand-in for a card that serves that theme says whether it serves it too
    And one that does not is marked down for it

  Scenario: A missing card is part of a combo
    Given the list holds a combo that needs nothing but its named cards, and I lack one of them
    Then wildcards go to that card before any other of the same weight, however close its stand-in
    And if it is swapped or left open, I am told which combo the list loses
    And a stand-in that finishes a combo with cards I already hold says so

  Scenario: Checked with no collection loaded
    Given I have not loaded a collection
    When a deck is checked
    Then I am told every card counts as missing, and that the rule checks and combos do not need a collection
    And no swap plan is shown, since every step of it would be an open slot
    And for an Arena format I can load a sample collection from that notice, and the deck is checked again

  Scenario: Try an example list
    Given I have no list to hand
    When I choose "Try an example list"
    Then a legal Krenko goblins Commander list is put in the paste box and checked
    And its combos are listed

  Scenario: A list picked from the meta
    Given I picked a list from the meta
    Then it is compared with all the lists of its own archetype in the same way
```

---

## How a stand-in is scored

Code decides; nothing here is generated by a language model.

| Signal | Weight (spell) | Source |
|--------|----------------|--------|
| Role: overlap of functional tags, specific tags and primary roles weighted up | 42% | Scryfall Tagger oracle tags |
| Rules text similarity (TF-IDF) | 13% | Scryfall oracle text |
| Card type | 12% | Scryfall |
| Mana value closeness (dearer hurts more than cheaper) | 17% | Scryfall |
| Colour fit against the original | 4% | Scryfall |
| Archetype evidence: share of the archetype's lists that play it | 12% | Meta snapshot, when the deck came from the meta |

When the missing card serves one of the deck's themes, a seventh signal joins these at a weight of 18 against the 100 above: how much of the original's part in the theme the stand-in keeps. The themes are the 27 Commander themes of `libs/commander-recs`, switched on by the commander where there is one and otherwise by the list's own cards: a theme is on when 18% or more of the spells, by copies, point at it, and the strongest three are kept. Where the original serves no theme, the six signals above are the whole score.

Combos (Commander Spellbook's, read locally) do not change a score. They change what is crafted first, and they are stated: a swap that gives up a combo says which, and a stand-in that finishes one with cards already held says so.

Lands are scored on the mana they make (40%, marked down when the mana is restricted or costs mana to filter), role (30%), entering untapped (15%), archetype evidence (10% when known) and rules text (5%).

A stand-in scoring 0.65 or more is a **close match**, 0.45 or more a **partial match** (0.35 when it does one of the original's primary jobs), anything lower a **stopgap**. A card that shares none of the original's primary roles is a stopgap whatever its score.

## How a list is compared with tournament lists

A pasted list is matched to the archetype whose usual spells it shares most: for every non-land card, the copies in the list against the copies the archetype's lists run on average, as shared copies over the union. Lands are left out, since mana bases differ more than plans do, and an archetype in colours the list does not play is not considered. Below 0.4 nothing is close enough and no comparison is shown. Archetypes with fewer than 10 lists are not compared against.

| Shown | Rule |
|-------|------|
| Most lists play these, this one does not | In the main deck of 60% or more of the lists, and absent here or at least 1.5 copies short of the usual number. A land counts only when absent. |
| This one plays these, few lists do | A main-deck spell in fewer than 10% of the lists. |
| Sideboard cards most lists bring | In the sideboard of 60% or more of the lists, and nowhere in this list. |

It reports what other players settled on. It is not a verdict on a card.

## Acceptance Criteria

| Criterion | How Tested |
|-----------|-----------|
| Owned copies go to the main deck before the sideboard | `gap.spec.ts` |
| A companion listed twice by Arena is counted once | `gap.spec.ts` |
| Deck colours ignore the off-colour half of an adventure card and stray sideboard cards | `gap.spec.ts` |
| The same spare copy is never handed to two missing cards | `plan.spec.ts` |
| Wildcards spent never exceed the inventory | `plan.spec.ts` |
| The response carries display fields only, not full card records | `advisor.integration.spec.ts` |
| Rule problems: size, sideboard, copy limits (and cards that set their own), legality, Arena, commander rules | `issues.spec.ts` |
| A mono-coloured list is not read as the two-colour archetype with the same spells; lands do not change the match | `tune.spec.ts` |
| A staple land counts as missing only when absent; basic lands never | `tune.spec.ts` |
| Archetypes with fewer than 10 lists are not compared against | `tune.spec.ts` |
| A pasted list's stand-ins use the resembled archetype's card usage | `service.spec.ts` |
