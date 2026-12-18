# Forge benchmark: do upgraded precons win more?

`scripts/evals/forge_benchmark.py` plays Wizards' three Lost Caverns of Ixalan Commander precons against each other in [Forge](https://github.com/Card-Forge/forge)'s headless simulator, with Forge's AI playing every seat. In every game one deck is upgraded and the other two are as sold. The upgrades are the published MTGGoldfish guide for that deck ("guide") and our own swaps (`upgradeSwaps`, "ours"), with as many swaps as the guide, from the card pool of the guide's release week (see [precon-upgrades.md](precon-upgrades.md)). The swap counts are 22 for Ahoy Mateys, 18 for Blood Rites and 26 for Explorers of the Deep.

## Result (December 17, 2026)

630 games: 30 seeds × 3 seatings × 7 decks to play (the stock pod plus each deck in both upgraded versions). All 630 finished with a winner. "Pairs" are games played with the same seed and seating as a stock game, so the only difference is the upgraded deck. The interval resamples whole seeds.

| Deck | Version | Pairs | Win rate, stock → upgraded | Change (95% interval) | Turn of a win | Turn commander cast | Missed early land drops | New cards cast a game |
| --- | --- | ---: | --- | --- | --- | --- | --- | ---: |
| Ahoy Mateys | guide | 90 | 31% → 19% | −12% (−23% to −1%) | 10.3 → 9.6 | 6.2 → 6.4 | 0.86 → 1.01 | 2.7 |
| Ahoy Mateys | ours | 90 | 31% → 24% | −7% (−20% to +7%) | 10.3 → 9.9 | 6.2 → 5.5 | 0.86 → 0.71 | 2.1 |
| Blood Rites | guide | 90 | 32% → 37% | +4% (−8% to +17%) | 11.0 → 11.2 | 3.9 → 3.8 | 0.94 → 0.71 | 2.8 |
| Blood Rites | ours | 90 | 32% → 33% | +1% (−10% to +12%) | 11.0 → 11.1 | 3.9 → 3.9 | 0.94 → 0.99 | 2.0 |
| Explorers of the Deep | guide | 90 | 37% → 40% | +3% (−9% to +16%) | 10.1 → 10.4 | 5.5 → 5.6 | 1.02 → 0.98 | 4.0 |
| Explorers of the Deep | ours | 90 | 37% → 39% | +2% (−13% to +17%) | 10.1 → 9.8 | 5.5 → 5.1 | 1.02 → 0.66 | 3.8 |

Turns are the deck's own turns. Missed early land drops count the deck's first six turns.

**What it says.** In Forge's hands, neither set of upgrades makes a deck measurably better at winning. Five of the six changes are within the noise. The one clear result is a loss: the Ahoy Mateys guide drops the deck from 31% to 19%. Our swaps make no deck measurably worse. They do bring the commander out earlier and miss fewer early land drops for Ahoy and Explorers, which is what their mana fixes are for, and that does not turn into wins at this sample size. The stock pod is close to even (Explorers 33 wins, Blood Rites 29, Ahoy 28), and the third seat won most often (38 of 90).

**What the AI never played.** Several new cards were never cast in 90 games. For our swaps these are mostly lands Forge's log does not report as cast (Cavern of Souls, City of Brass, Exotic Orchard, Mana Confluence, Reflecting Pool, Godless Shrine, Evolving Wilds), so the column undercounts lands for both versions. Forge marks two of our adds as cards its AI cannot play: Toxic Deluge (Blood Rites) and Swan Song (Explorers, cast sometimes all the same). The guides' adds have none. The guide's Kitesail Larcenist and Crafty Cutpurse were never cast for Ahoy.

## Limits

- **AI skill.** Forge's AI is not a human player. It misplays combat, holds cards a person would cast and cannot play some cards at all. A deck that is better for people can lose here and the other way round. Read this as "what changes when a fixed, mediocre pilot plays the list", not as human win rates.
- **One pod.** Three decks from one release, always together. Upgrades that beat these two opponents may not beat others, and the guide's interaction choices depend on what it expects to face.
- **Sample size.** 90 pairs a version detect a change of about ±12 points. Smaller real effects are invisible.
- **AI decision timeouts.** Forge gives its AI five seconds a decision. On a busy machine it runs out and passes. The simulator ignores Forge's own setting for this (`MATCH_AI_TIMEOUT` is read only by the desktop match screen), so the benchmark counts it instead of preventing it. 24 of 630 games had at least one such pass, spread across the versions (0 to 6 each). Leaving out every pair with one changes no conclusion: Ahoy guide −11% (−22% to −1%), every other change within ±5 points and inside its interval. The run shared the host with other work at low priority, so a quieter machine would have fewer.
- **Data.** Decks were written with the card index of December 16, 2026 (`b5867741…`). The upgrades are the same with any index that has the same cards, since `upgradeSwaps` draws on the frozen release pool.

## Running it

The downloads stay outside git, under `.cache` (ignored):

- [Forge 2.0.16 desktop archive](https://github.com/Card-Forge/forge/releases/tag/forge-2.0.16), extracted to `.cache/forge`. Its `.tar.bz2` SHA-256 is `feb1338c2f4a8c62e9289b6270caa7fcc38f2441d5ec4d7cff237c2c1a3b15d0`. The JAR the run used has SHA-256 `16b954c64eeb8444e99b109d91ec9c57ca394a0a07041b01b83b268e92d81a75`.
- Temurin Linux x64 JRE 21.0.13.1+2, extracted to `.cache/jre`. Its `.tar.gz` SHA-256 is `18f44fab9065217f3ba61d0eef8a7b5f3c3713aa7293001b0d4ac10ede3850f0`.

```sh
npx tsx --tsconfig tsconfig.json scripts/evals/forge-decks.ts .cache/bench-decks.json
python3 scripts/evals/forge_benchmark.py run --forge .cache/forge --java .cache/jre/bin/java \
  --decks .cache/bench-decks.json --out .cache/bench-v1 --seeds 30 --jobs 3
python3 scripts/evals/forge_benchmark.py report --out .cache/bench-v1
python3 -m unittest scripts/evals/forge_benchmark_test.py
```

`forge-decks.ts` checks every list is 99 cards and `run` checks each stock list against the precon Forge ships. Every game gets its own temporary home directory, two processors and a 1,800 MB heap, with a 400-second game limit. A game that ends in a draw, a timeout or any Forge error is kept as invalid, with its log, and left out of the pairs. The run goes seed by seed and skips games already played, so a stopped run resumes where it left off and an early stop still has every version at the same seeds; `run` refuses an output directory made with other decks or another Forge. The full run took about nine and a half hours with three jobs at low priority on the OptiPlex. Run it detached (for example `systemd-run --user --nice=15`), not from an agent's shell.
