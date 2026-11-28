# How should the advisor judge an upgrade to a whole Commander deck?

Use a deckbuilding rubric in the engine to evaluate the list before and after a swap. Give the agent that evidence and the player's goal. Its job is to explain a tradeoff, ask about an ambiguous goal when the answer changes the pick, and recognize when the evidence is thin. This extends the collection-first design in the [original advisor draft](https://github.com/nsmaassel/pkm-vault/blob/main/specs/002-mtg-hybrid-search-advisor/spec.md) and the [owned-upgrade issue](https://github.com/nsmaassel/mtg-deck-builder/issues/13).

## What deckbuilders look for

The designer of the Turtle Power! Commander precon considered a ninjutsu plan. It needed cheap evasive attackers early, creatures that could use those openings, and payoffs. Counting Ninjas would miss a deck full of expensive payoffs with no way to connect on turn two. This gives us a question we can apply across decks. What has to happen first, and which cards in this list make that happen in time? The article supplies an example, not a universal density threshold. [Wizards’ design account](https://magic.wizards.com/en/news/feature/designing-the-turtle-power-commander-deck)

Wizards describes Commander brackets in terms of intended play experience, including the speed, consistency and disruptability of a win. A better mana base can make the same plan run smoothly. Adding a compact win and ways to find it can change what the rest of the table needs to prepare for. The advisor already distinguishes published rules from its own estimates. Preserve that distinction when a swap changes the assessment. [Commander Format Panel guidance](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025) · [Advisor bracket method](../../libs/power-level/src/lib/method.ts)

## Proposed rubric

| Question about the resulting list | Evidence the engine could give the agent |
| --- | --- |
| What is the player trying to do? | Record the stated plan and constraints. If inferred, name the commander and cards that suggest it. The same commander can support multiple plans. |
| Can the deck set up its payoff? | Identify the required game state, the cards that establish it, when they can do so, and whether the commander must stay in play. Show narrow dependencies and overlapping roles. |
| What does the cut cost? | Compare mana, draw, interaction, recovery and the path to winning across the whole list. Track losing the last board wipe or sacrifice outlet even when the incoming card shares its broad slot. |
| Does the change fit the table? | Recheck completed combos and the target bracket after the swap. Show any specific rule or estimated change in speed or consistency, with the evidence for it. Leave game-ending turn unknown without a way to substantiate it. |

The [current swap scorer](../../libs/commander-recs/src/lib/upgrade-swaps.ts) ranks additions and cuts independently by commander and slot. Reuse it to shortlist owned, legal candidates. Evaluate each finalist in the resulting list and re-evaluate after each accepted swap, since two individually attractive cuts can remove the same scarce resource. The [theme profiler](../../libs/commander-recs/src/lib/deck-themes.ts) and [combo checks](../../libs/deck-advisor/src/lib/combos.ts) provide starting evidence. The profiler's existing density thresholds were calibrated on Standard and Pioneer lists. Commander needs its own calibration.

## First experiment

Use two versions of the Hakbal list with the same commander, owned cards and target bracket. In the stock list, ask what would make Thassa’s Oracle win. In a second fixture, include an independently verified way to empty the library, such as a supported Commander Spellbook line. The agent should distinguish an unsupported finisher from a real route to victory, then separately explain whether the player wants that route. For the Pirate deck, evaluate replacing the last board wipe with a counterspell against a version that has another wipe. Include keeping the deck as-is among the choices. Both failures come from the [precon benchmark](../evals/precon-upgrades.md).

Compare the existing agent, an agent prompted with the rubric, and that same prompted agent with access to computed before-and-after evidence. Hold the model, decklists, card pool, collection and requested goal fixed. Have a Magic player review answers blind for three things: whether the claimed line works, whether the lost role is identified, and whether the advice respects the target experience. Also record whether the recommended swap actually changes between paired lists. Exact agreement with a guide stays a secondary measure. Test on an unseen commander before generalizing. These are proposed experiments; the existing benchmark measures the starting scorer.

## Draw consistency benchmark

The paired fixtures above now have a [runnable draw evaluator](../../scripts/evals/strategy-draws.py). Run `python3 scripts/evals/strategy-draws.py` from the repo root. It uses the same sampled library positions for each version, so a swap only affects trials that see a changed slot. Each run also computes the exact probability by counting hands without replacement. The defaults are 10,000 trials, seed 13, a seven-card keep and one natural draw per turn in multiplayer Commander. The commander starts outside the library. Set `--turn 0` for opening hands. Mulligans, mana, extra draws, tutors, spells and opponents are outside this model.

| Question by the turn-six draw (13 cards seen) | Before, exact | After, exact |
| --- | ---: | ---: |
| Hakbal with Oracle already added. Does replacing Coralhelm Commander with Leveler put both combo pieces among the cards seen? | 0% | 1.61% |
| Stock Ahoy Mateys. Does replacing Blood Money with Counterspell leave access to at least one of Blood Money, Evacuation or Blasphemous Act? | 34.75% | 24.65% |
| Same swap after replacing Evacuation and Blasphemous Act. Can the deck still draw one of those resets? | 13.13% | 0% |

The Oracle pair needs both cards in hand and seven mana, including two blue, for the documented sequence. Its draw rate measures one prerequisite. For Pirates, the measured loss changes with the other 98 cards even though the proposed exchange stays the same. An agent evaluation should ask the model to explain that difference and how a counterspell would play differently against an established board. The model comparison and blind player review above remain open. [Spellbook sequence](https://commanderspellbook.com/combo/1068-1295/)

To evaluate a different exchange, supply a text file with the 99 main-deck cards, one quantity and exact card name per line. Each `--need` lists alternatives; repeating it requires at least one card from every group. The caller defines roles and supplies a legal deck and swaps.

```bash
python3 scripts/evals/strategy-draws.py --deck pirates.txt \
  --swap 'Blood Money' Counterspell \
  --need 'Blood Money' Evacuation 'Blasphemous Act' --turn 6
```

## Full matches

Forge documents command-line AI self-play with several Commander decks. Its maintainers describe the pilot as stronger with aggressive and midrange decks and weaker with combos. A useful pilot experiment would run stock and upgraded lists against the same three opponents, rotate seats, record the Forge version and decklists, and inspect game logs for whether the AI attempted the intended line when it could. Report completed games and timeouts separately. Treat match outcomes as evidence about those decks, opponents and pilots. Player review still matters for politics and the desired table experience. Only the draw benchmark has been run here. [Forge AI simulation documentation](https://github.com/Card-Forge/forge/wiki/AI/37a81017a9a355dc5e5d57a9b0b9d5896c065186)
