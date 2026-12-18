#!/usr/bin/env python3
"""Play the reference Commander precons against each other in Forge, as sold and upgraded.

Every game seats the same three decks. One of them is swapped for an upgraded version, the other two
stay as sold, and the same seeds and seat rotations are played for every version. See
docs/evals/forge-benchmark.md for how to set it up and how to read the result.

  forge_benchmark.py run --forge DIR --java BIN --decks decks.json --out DIR --seeds 30 --jobs 5
  forge_benchmark.py report --out DIR
"""
import argparse
import collections
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import json
import os
from pathlib import Path
import random
import re
import subprocess
import tempfile
import zipfile

VERSIONS = ('guide', 'ours')
BROKEN = re.compile(r'Exception|StackOverflowError|OutOfMemoryError|Could not load deck|[Uu]nsupported card|No deck found|Unknown card')
# The AI ran out of its five seconds for one decision and passed (the simulator ignores Forge's setting for it).
# The game goes on, so it is counted, not thrown out.
AI_TIMEOUT = 'java.util.concurrent.TimeoutException'
EARLY = 6


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def forge_cards(forge):
    """Name of every card Forge knows, and whether it marks the card as one its AI cannot play."""
    cards = {}
    with zipfile.ZipFile(forge / 'res/cardsfolder/cardsfolder.zip') as archive:
        for entry in archive.namelist():
            if not entry.endswith('.txt'):
                continue
            text = archive.read(entry).decode('utf8')
            names = re.findall(r'^Name:(.+)$', text, re.M)
            if names:
                # Forge names a split card by both halves and every other two-faced card by its front.
                name = ' // '.join(n.strip() for n in names[:2]) if re.search(r'^AlternateMode:\s*Split', text, re.M) else names[0].strip()
                cards[name] = bool(re.search(r'RemoveDeck:\s*All', text))
    return cards


def forge_name(name, cards):
    for candidate in (name, name.split(' // ')[0]):
        if candidate in cards:
            return candidate
    raise ValueError('Forge does not know ' + name)


def write_decks(source, forge, out):
    """One .dck per deck and version. Returns what went into them, for the report."""
    cards = forge_cards(forge)
    info = {}
    for deck in source['decks']:
        commander = forge_name(deck['commander'], cards)
        info[deck['id']] = {'name': deck['name'], 'commander': commander, 'versions': {}}
        for version, content in deck['versions'].items():
            main = collections.Counter()
            for name, count in content['main'].items():
                main[forge_name(name, cards)] += count
            if sum(main.values()) != 99 or commander in main:
                raise ValueError(f"{deck['id']} {version}: not a 99-card library")
            if version == 'stock':
                check_bundled(forge, deck['name'], commander, main)
            # The seat name is the deck, whatever its version, so nothing in a game depends on the label.
            lines = ['[metadata]', 'Name=' + deck['id'], '[Commander]', '1 ' + commander, '[Main]']
            lines += [f'{count} {name}' for name, count in sorted(main.items())]
            folder = out / 'decks' / version
            folder.mkdir(parents=True, exist_ok=True)
            (folder / (deck['id'] + '.dck')).write_text('\n'.join(lines) + '\n', encoding='utf8')
            info[deck['id']]['versions'][version] = {
                'added': [forge_name(swap['add'], cards) for swap in content['swaps']],
                'aiCannotPlay': sorted(name for name in main if cards[name]),
            }
    return info


def check_bundled(forge, name, commander, main):
    path = next((forge / 'res/adventure').glob(f'*/decks/starter/commanderprecon/LCC - {name}.dck'))
    sections, section = collections.defaultdict(collections.Counter), ''
    for line in path.read_text(encoding='utf8').splitlines():
        if line.startswith('['):
            section = line.lower()
        elif line and line[0].isdigit():
            count, card = line.split('|')[0].split(' ', 1)
            sections[section][card] += int(count)
    if sections['[commander]'] != {commander: 1} or sections['[main]'] != main:
        raise ValueError(name + ': differs from the precon Forge ships')


def parse(log, seats, seed, commanders, added=()):
    """What happened in one game. Raises ValueError for anything but one finished game with a winner."""
    if 'Stopping slow match as draw' in log:
        raise ValueError('timed out')
    if BROKEN.search(log.replace(AI_TIMEOUT, '')):
        raise ValueError('simulation or import error')
    lines = log.splitlines()
    players = {f'Ai({i})-{deck}': deck for i, deck in enumerate(seats, 1)}
    if lines.count(f"{' vs '.join(players)} - one game of Commander seed {seed}") != 1:
        raise ValueError('not the game that was asked for')
    results = [line for line in lines if line.startswith('Game Result:')]
    won = re.fullmatch(r'Game Result: Game 1 ended in (\d+) ms\. (.+) has won!', results[0]) if len(results) == 1 else None
    if not won or won[2] not in players:
        raise ValueError('no single winner')

    stats = {deck: {'turns': 0, 'landTurns': 0, 'mulligans': 0, 'commanderTurn': None, 'addedCast': []} for deck in seats}
    turn = active = None
    played_land = False
    for line in lines:
        if match := re.fullmatch(r'Turn: Turn (\d+) \((.+)\)', line):
            turn, active, played_land = int(match[1]), players[match[2]], False
            stats[active]['turns'] += 1
        elif match := re.match(r'Land: (Ai\(\d+\)-\S+) played ', line):
            own = stats[players[match[1]]]
            if players[match[1]] == active and not played_land and own['turns'] <= EARLY:
                own['landTurns'] += 1
                played_land = True
        elif match := re.match(r'Mulligan: (Ai\(\d+\)-\S+) has (?!kept)', line):
            stats[players[match[1]]]['mulligans'] += 1
        elif match := re.match(r'Add To Stack: (Ai\(\d+\)-\S+) cast (.+)$', line):
            deck = players[match[1]]
            own = stats[deck]
            if own['commanderTurn'] is None and match[2].startswith(commanders[deck]):
                own['commanderTurn'] = own['turns']
            if deck == seats_focus(seats, added):
                own['addedCast'] += [card for card in added[1] if match[2].startswith(card) and card not in own['addedCast']]
    for own in stats.values():
        own['missedEarlyLands'] = min(own['turns'], EARLY) - own.pop('landTurns')
    return {'winner': players[won[2]], 'finalTurn': turn, 'elapsedMs': int(won[1]), 'aiTimeouts': log.count(AI_TIMEOUT), 'stats': stats}


def seats_focus(seats, added):
    return added[0] if added and added[0] in seats else None


def play(job, options, info):
    arm, focus, version, seed, rotation = job
    folder = options.out / 'games' / arm
    target = folder / f'{seed}-{rotation}.json'
    if target.exists():
        return
    folder.mkdir(parents=True, exist_ok=True)
    order = list(info)
    seats = order[rotation:] + order[:rotation]
    result = {'arm': arm, 'seed': seed, 'rotation': rotation, 'seats': seats}
    with tempfile.TemporaryDirectory() as home:
        decks = Path(home) / 'decks'
        decks.mkdir()
        for deck in order:
            chosen = version if deck == focus else 'stock'
            (decks / (deck + '.dck')).write_bytes((options.out / 'decks' / chosen / (deck + '.dck')).read_bytes())
        command = [str(options.java), '-Duser.home=' + home, '-Djava.awt.headless=true', '-XX:ActiveProcessorCount=2',
                   '-Xmx1800m', '-jar', str(options.jar), 'sim', '-D', str(decks), '-d', *(d + '.dck' for d in seats),
                   '-f', 'commander', '-s', str(seed), '-c', str(options.seconds)]
        try:
            done = subprocess.run(command, cwd=options.forge, env={'PATH': '/usr/bin:/bin', 'LANG': 'C.UTF-8', 'HOME': home},
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=options.seconds + 120)
            log = done.stdout.decode('utf8', 'replace')
            if done.returncode:
                raise ValueError(f'Forge exited with {done.returncode}')
            added = (focus, info[focus]['versions'][version]['added']) if focus else ()
            result |= parse(log, seats, seed, {deck: info[deck]['commander'] for deck in info}, added)
        except subprocess.TimeoutExpired as error:
            log = (error.stdout or b'').decode('utf8', 'replace')
            result['invalid'] = 'timed out'
        except ValueError as error:
            result['invalid'] = str(error)
    with gzip.open(folder / f'{seed}-{rotation}.log.gz', 'wt', encoding='utf8') as file:
        file.write(log)
    partial = target.with_suffix('.tmp')
    partial.write_text(json.dumps(result) + '\n')
    partial.rename(target)
    print(arm, seed, rotation, result.get('winner') or result['invalid'], flush=True)


def run(options):
    options.jar = next(options.forge.glob('forge-gui-desktop-*-jar-with-dependencies.jar'))
    source = json.loads(options.decks.read_text())
    options.out.mkdir(parents=True, exist_ok=True)
    info = write_decks(source, options.forge, options.out)
    manifest = {'forgeJar': options.jar.name, 'forgeJarSha256': sha256(options.jar), 'cardIndexSha256': source['cardIndexSha256'],
                'secondsPerGame': options.seconds, 'decks': info}
    path = options.out / 'manifest.json'
    if path.exists() and json.loads(path.read_text()) != manifest:
        raise SystemExit(f'{path} is from another setup. Use a new --out.')
    path.write_text(json.dumps(manifest, indent=2) + '\n')
    arms = [('stock', None, 'stock')] + [(f'{deck}-{version}', deck, version) for deck in info for version in VERSIONS]
    # Seed by seed, so a run that is stopped early still has every version at the same seeds.
    jobs = [(*arm, seed, rotation) for seed in range(options.first_seed, options.first_seed + options.seeds)
            for rotation in range(3) for arm in arms]
    with ThreadPoolExecutor(options.jobs) as pool:
        list(pool.map(lambda job: play(job, options, info), jobs))


def interval(pairs, draws=4000):
    """95% interval of the mean difference. Whole seeds are resampled: the three seatings of a seed are not independent."""
    by_seed = collections.defaultdict(list)
    for seed, difference in pairs:
        by_seed[seed].append(difference)
    groups = list(by_seed.values())
    rng = random.Random(13)
    means = []
    for _ in range(draws):
        sample = [value for group in rng.choices(groups, k=len(groups)) for value in group]
        means.append(sum(sample) / len(sample))
    means.sort()
    return means[int(draws * 0.025)], means[int(draws * 0.975) - 1]


def summarize(out):
    manifest = json.loads((out / 'manifest.json').read_text())
    games = collections.defaultdict(dict)
    for path in sorted((out / 'games').glob('*/*.json')):
        game = json.loads(path.read_text())
        games[game['arm']][game['seed'], game['rotation']] = game
    valid = {arm: {key: game for key, game in played.items() if 'invalid' not in game} for arm, played in games.items()}
    average = lambda values: round(sum(values) / len(values), 2) if values else None
    rows = []
    for deck, info in manifest['decks'].items():
        for version in VERSIONS:
            after = valid.get(f'{deck}-{version}', {})
            shared = sorted(valid.get('stock', {}).keys() & after.keys())
            if not shared:
                continue
            row = {'deck': deck, 'version': version, 'pairedGames': len(shared), 'seeds': len({seed for seed, _ in shared})}
            for label, played in (('stock', valid['stock']), ('upgraded', after)):
                own = [played[key]['stats'][deck] for key in shared]
                wins = [played[key] for key in shared if played[key]['winner'] == deck]
                row[label] = {
                    'winRate': round(len(wins) / len(shared), 3),
                    'winningTurn': average([game['stats'][deck]['turns'] for game in wins]),
                    'commanderTurn': average([s['commanderTurn'] for s in own if s['commanderTurn']]),
                    'commanderNeverCast': sum(s['commanderTurn'] is None for s in own),
                    'missedEarlyLands': average([s['missedEarlyLands'] for s in own]),
                    'mulligans': average([s['mulligans'] for s in own]),
                }
            pairs = [(key[0], (after[key]['winner'] == deck) - (valid['stock'][key]['winner'] == deck)) for key in shared]
            row['winRateChange'] = round(sum(d for _, d in pairs) / len(pairs), 3)
            row['interval95'] = [round(x, 3) for x in interval(pairs)]
            added = info['versions'][version]['added']
            cast = collections.Counter(card for key in shared for card in after[key]['stats'][deck]['addedCast'])
            row['addedCastPerGame'] = round(sum(cast.values()) / len(shared), 2)
            row['addedNeverCast'] = [card for card in added if not cast[card]]
            row['addedTheAiCannotPlay'] = [card for card in added if card in info['versions'][version]['aiCannotPlay']]
            rows.append(row)
    counts = {arm: {'played': len(played), 'invalid': dict(collections.Counter(g['invalid'] for g in played.values() if 'invalid' in g))}
              for arm, played in sorted(games.items())}
    timeouts = sum(g.get('aiTimeouts', 0) > 0 for played in valid.values() for g in played.values())
    return {'games': counts, 'gamesWithAiTimeouts': timeouts, 'rows': rows, **{k: manifest[k] for k in ('forgeJar', 'forgeJarSha256', 'cardIndexSha256')}}


def report(options):
    summary = summarize(options.out)
    (options.out / 'summary.json').write_text(json.dumps(summary, indent=2) + '\n')
    total = sum(c['played'] for c in summary['games'].values())
    invalid = sum(sum(c['invalid'].values()) for c in summary['games'].values())
    print(f'{total} games, {invalid} without a usable result, {summary["gamesWithAiTimeouts"]} where the AI ran out of time on a decision\n')
    print('| Deck | Version | Pairs | Win rate, stock | Win rate, upgraded | Change (95% interval) | Winning turn | Commander cast | Missed early lands | New cards cast |')
    print('| --- | --- | ---: | ---: | ---: | --- | --- | --- | --- | ---: |')
    for r in summary['rows']:
        s, u = r['stock'], r['upgraded']
        low, high = r['interval95']
        both = lambda key: f'{s[key]} → {u[key]}'
        print(f"| {r['deck']} | {r['version']} | {r['pairedGames']} | {s['winRate']:.0%} | {u['winRate']:.0%} | {r['winRateChange']:+.0%} ({low:+.0%} to {high:+.0%}) "
              f"| {both('winningTurn')} | {both('commanderTurn')} | {both('missedEarlyLands')} | {r['addedCastPerGame']} |")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    runs = commands.add_parser('run')
    runs.add_argument('--forge', type=lambda p: Path(p).resolve(), required=True)
    runs.add_argument('--java', type=lambda p: Path(os.path.abspath(p)), required=True)
    runs.add_argument('--decks', type=Path, required=True)
    runs.add_argument('--seeds', type=int, default=30)
    runs.add_argument('--first-seed', type=int, default=1)
    runs.add_argument('--jobs', type=int, default=4)
    runs.add_argument('--seconds', type=int, default=400)
    reports = commands.add_parser('report')
    for command in (runs, reports):
        command.add_argument('--out', type=lambda p: Path(p).resolve(), required=True)
    options = parser.parse_args()
    run(options) if options.command == 'run' else report(options)


if __name__ == '__main__':
    main()
