# Precon upgrade baseline

Run `pnpm eval:precons` after `pnpm data:cards`. It runs locally, prints every cut, add and reason, and exits on an invalid recommendation. It exercises the Commander scorer directly. The chat and deck-check UI do not yet offer these swaps.

## What the three guides test

All three MTGGoldfish guides upgrade a stock Lost Caverns of Ixalan Commander deck for $50. Each case uses the published adds and cuts for its stock commander. The runner compares the same number of swaps the author made, or fewer when no candidate outscores another card in its role. Adds and cuts are scored independently because the guides don't pair them. The fixtures link back to each article and the corresponding MTGJSON stock list.

| Guide | Release-pool adds | Release-pool cuts | Owned adds found / guide adds owned |
| --- | ---: | ---: | ---: |
| [Ahoy Mateys](https://www.mtggoldfish.com/articles/ahoy-mateys-precon-upgrade-guide-pirate-reanimatyarr-lost-caverns-of-ixalan-commander) | 2/22 | 10/22 | 5/8 |
| [Blood Rites](https://www.mtggoldfish.com/articles/blood-rites-precon-upgrade-guide-vampire-aristocrats-lost-caverns-of-ixalan-commander) | 2/18 | 7/18 | 4/4 |
| [Explorers of the Deep](https://www.mtggoldfish.com/articles/explorers-of-the-deep-precon-upgrade-guide-merfolk-1-1-counters-lost-caverns-of-ixalan-commander) | 2/26 | 16/26 | 5/6 |

The release pool contains 26,113 distinct card names with a paper printing by November 17, 2023. This includes the revealed LCI/LCC cards for the two prerelease articles. Eligibility also requires Commander legality in the reference card index and excludes cards unbanned since the guides. This intersection omits cards banned later. The full-pool run has no purchase budget because we lack release-week prices. The owned run gives the player one of each eligible LCI main-set card outside the deck. Exact matches measure agreement with one author. Neither agreement nor a higher engine score measures wins.

## Reading the swaps

- **Pirates.** Victimize supports the commander's reanimation plan and appears in the guide. With Murders at Karlov Manor (MKM) added, Demand Answers becomes available in the binder and replaces Azure Fleet Admiral. Its discard cost can put a Pirate in the graveyard for Admiral Brass. The engine also replaces Blood Money with Counterspell in the broad pool. Both interact, but a counterspell can't clear an established board.
- **Vampires.** The scorer and guide both cut Bloodtracker and add Skullclamp. Tokens give that deck creatures it can turn into cards. The scorer also cuts Carmen for Fellwar Stone. Putting both in the ramp slot misses Carmen's recursion and sacrifice payoff. Adding MKM changes none of the broad-pool adds. In the binder, Vein Ripper enters the recommendations.
- **Merfolk.** The binder finds Deeproot Pilgrimage, a guide pick that rewards tapping Merfolk. With the full pool, the scorer replaces Simic Ascendancy with Thassa's Oracle without showing how this deck empties its library. The next scoring change should check whether the other 98 cards support a proposed finisher and whether a cut removes a role the deck still needs.

## Replaying a release

The checked-in compressed fixture freezes names, the synthetic collection, and the extra expansion. The expanded run adds 269 MKM cards absent at the Ixalan cutoff. It holds the commander, deck, swap limit and scoring inputs constant. A previously recommended card can drop out of the total swaps even when a card in another slot takes its place in the ranking. The report prints entrants and displaced adds as sets and shows each actual deck swap separately.

The reference run used the November 10, 2026 card index with SHA-256 `bc444d6cf6760a49659520da1fef4725a1dcead5e6ac436dbfa81aaf8d020dff`. Text, tags and popularity come from that index. This is a reconstruction of availability with hindsight in the scoring inputs. Set `CARD_INDEX_PATH` to a saved index for repeat runs. The runner prints its hash so a data refresh is visible.

To compare another expansion, pass the cached Scryfall default printings JSON Lines file from the card-data build and an index containing that expansion. Keep the original pool file for replay. The generator checks individual paper printing dates, including earlier printings of reprinted cards. The synthetic player owns the newly available cards in the selected expansion in the expanded run.

```sh
python3 scripts/evals/precons/build-pools.py "$printings" "$index" --set blb --output /tmp/ixalan-blb.json.gz
CARD_INDEX_PATH="$index" pnpm eval:precons /tmp/ixalan-blb.json.gz
```

The committed pool used Scryfall's November 26, 2026 default printings. The historical legality exclusions follow Wizards' [April 2025](https://magic.wizards.com/en/news/announcements/commander-bans-and-restrictions-april-22-2025) and [February 2026](https://magic.wizards.com/en/news/announcements/commander-banned-and-restricted-february-9-2026) announcements.
