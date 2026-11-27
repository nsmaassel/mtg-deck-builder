"""Freeze the Ixalan release pool and a later expansion from Scryfall default_cards JSONL."""
import argparse
import gzip
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("printings", type=Path, help="Scryfall default_cards .jsonl.gz")
parser.add_argument("index", type=Path, help="the advisor's card-index.json.gz")
parser.add_argument("--set", default="mkm", help="later expansion code")
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()

with gzip.open(args.index) as stream:
    index = json.load(stream)
commander = 1 << index["formats"].index("commander")
# Cards unbanned since the Ixalan release (April 2025 and February 2026).
unbanned = {"Braids, Cabal Minion", "Coalition Victory", "Gifts Ungiven", "Panoptic Mirror",
            "Sway of the Stars", "Biorhythm", "Lutri, the Spellchaser"}
names = {card["o"]: card["n"] for card in index["cards"]
         if card["l"] & commander and card["n"] not in unbanned}
release, expansion, binder = set(), set(), set()
with gzip.open(args.printings) as stream:
    for line in stream:
        card = json.loads(line)
        name = names.get(card.get("oracle_id"))
        if name is None or "paper" not in card["games"] or card.get("oversized"):
            continue
        if card["released_at"] <= "2023-11-17":
            release.add(name)
            if card["set"] == "lci":
                binder.add(name)
        if card["set"] == args.set:
            expansion.add(name)

later = expansion - release
assert later, "No new cards from that set exist in this card index"
pools = {"expansion": args.set.upper(), "release": sorted(release),
         "later": sorted(later), "binder": sorted(binder | later)}
args.output.write_bytes(gzip.compress(json.dumps(pools, ensure_ascii=False).encode(), mtime=0))
