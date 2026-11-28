"""Compare natural draws from the precon benchmark's paired 99-card libraries."""
import argparse
import json
import math
import random
from itertools import combinations
from pathlib import Path

FIXTURES = Path(__file__).parent / "precons"


def library(fixture):
    deck = json.loads((FIXTURES / f"{fixture}.json").read_text())
    cards = [name for name, count in deck["main"].items() for _ in range(count)]
    assert len(cards) == 99 and deck["commander"] not in cards
    return cards


def replace(cards, cut, add):
    assert cards.count(cut) == 1 and add not in cards
    changed = cards.copy()
    changed[changed.index(cut)] = add
    return changed


def exact_chance(cards, groups, seen):
    """Inclusion-exclusion: subtract hands missing each group, correcting overlaps."""
    total = math.comb(len(cards), seen)
    favorable = total
    for size in range(1, len(groups) + 1):
        for subset in combinations(groups, size):
            excluded = set.union(*subset)
            remaining = sum(card not in excluded for card in cards)
            favorable += (-1) ** size * math.comb(remaining, seen)
    return favorable / total


def compare(label, before, after, groups, args, seen):
    results = []
    for cards in (before, after):
        roles = [{i for i, card in enumerate(cards) if card in group} for group in groups]
        rng = random.Random(args.seed)
        hands = (set(rng.sample(range(99), seen)) for _ in range(args.trials))
        hits = sum(all(hand & role for role in roles) for hand in hands)
        results.append((hits / args.trials, exact_chance(cards, groups, seen)))
    print(label)
    for name, (sampled, exact) in zip(("before", "after"), results):
        print(f"  {name:6} sampled {sampled:7.3%}   exact {exact:7.3%}")
    return [exact for _, exact in results]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--turn", type=int, default=6, help="0 = opening seven")
    parser.add_argument("--trials", type=int, default=10000)
    parser.add_argument("--seed", type=int, default=13)
    parser.add_argument("--deck", type=Path, help="99-card main deck, one quantity and exact name per line")
    parser.add_argument("--swap", nargs=2, metavar=("CUT", "ADD"), action="append")
    parser.add_argument("--need", nargs="+", metavar="CARD", action="append",
                        help="see any card from this group; repeat for groups required together")
    args = parser.parse_args()
    if not 0 <= args.turn <= 92 or args.trials < 1:
        parser.error("turn must be 0..92 and trials must be positive")

    seen = 7 + args.turn
    print(f"{args.trials} paired trials, seed {args.seed}, {seen} natural cards seen")

    if args.deck or args.swap or args.need:
        if not (args.deck and args.swap and args.need):
            parser.error("custom cases require --deck, --swap and --need")
        cards = []
        for line in args.deck.read_text().splitlines():
            if not line.strip():
                continue
            fields = line.strip().split(maxsplit=1)
            if len(fields) != 2 or not fields[0].isdigit() or not 1 <= int(fields[0]) <= 99:
                parser.error(f"expected a quantity and a name: {line!r}")
            cards.extend([fields[1]] * int(fields[0]))
        if len(cards) != 99:
            parser.error("supply the 99-card library, excluding the commander")
        changed = cards.copy()
        for cut, add in args.swap:
            if cut not in changed or cut == add:
                parser.error(f"expected a card in the library and a different addition: {cut} -> {add}")
            changed[changed.index(cut)] = add
        if len(args.need) > 12:
            parser.error("exact evaluation supports up to 12 required groups")
        if any(card not in cards and card not in changed for group in args.need for card in group):
            parser.error("a named target is missing from both versions; check the spelling")
        compare(args.deck.name, cards, changed, [set(group) for group in args.need], args, seen)
        return

    merfolk = replace(library("explorers"), "Simic Ascendancy", "Thassa's Oracle")
    supported = replace(merfolk, "Coralhelm Commander", "Leveler")
    before, after = compare("Hakbal: see Oracle AND Leveler", merfolk, supported,
                            [{"Thassa's Oracle"}, {"Leveler"}], args, seen)
    assert before == 0 and math.isclose(after, seen * (seen - 1) / (99 * 98))

    pirates = library("ahoy")
    wipes = [{"Blood Money", "Blasphemous Act", "Evacuation"}]
    before, after = compare("Pirates: see any of three named creature-board resets",
                            pirates, replace(pirates, "Blood Money", "Counterspell"),
                            wipes, args, seen)
    assert before >= after > 0
    last = replace(replace(pirates, "Blasphemous Act", "Negate"), "Evacuation", "Opt")
    before, after = compare("Pirates: same swap with Blood Money the last named reset",
                            last, replace(last, "Blood Money", "Counterspell"),
                            wipes, args, seen)
    assert math.isclose(before, seen / 99) and after == 0


if __name__ == "__main__":
    main()
