"""python3 -m unittest scripts/evals/forge_benchmark_test.py"""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).parent))
import forge_benchmark as bench

SEATS = ['ahoy', 'blood', 'explorers']
COMMANDERS = {'ahoy': 'Admiral Brass, Unsinkable', 'blood': 'Clavileño, First of the Blessed', 'explorers': 'Hakbal of the Surging Soul'}
GAME = """Simulation mode
Ai(1)-ahoy vs Ai(2)-blood vs Ai(3)-explorers - one game of Commander seed 7
Mulligan: Ai(1)-ahoy has kept a hand of 7 cards
Mulligan: Ai(2)-blood has mulliganed down to 6 cards.
Turn: Turn 1 (Ai(1)-ahoy)
Land: Ai(1)-ahoy played Swamp (1)
Turn: Turn 2 (Ai(2)-blood)
Turn: Turn 3 (Ai(3)-explorers)
Land: Ai(3)-explorers played Island (2)
Land: Ai(3)-explorers played Forest (3)
Turn: Turn 4 (Ai(1)-ahoy)
Land: Ai(1)-ahoy played Island (4)
Add To Stack: Ai(1)-ahoy cast Admiral Brass, Unsinkable
Add To Stack: Ai(1)-ahoy cast Blood Money
Add To Stack: Ai(2)-blood cast Blood Money
Game Result: Game 1 ended in 1234 ms. Ai(1)-ahoy has won!
"""


class Parse(unittest.TestCase):
    def parse(self, log=GAME, added=('ahoy', ['Blood Money', 'Never Seen'])):
        return bench.parse(log, SEATS, 7, COMMANDERS, added)

    def test_reads_one_finished_game(self):
        game = self.parse()
        self.assertEqual((game['winner'], game['finalTurn'], game['elapsedMs'], game['aiTimeouts']), ('ahoy', 4, 1234, 0))
        self.assertEqual(game['stats']['ahoy'], {'turns': 2, 'mulligans': 0, 'commanderTurn': 2, 'addedCast': ['Blood Money'], 'missedEarlyLands': 0})
        # Only the upgraded deck is credited with its new cards, and a second land in a turn is not a land drop.
        self.assertEqual(game['stats']['blood'], {'turns': 1, 'mulligans': 1, 'commanderTurn': None, 'addedCast': [], 'missedEarlyLands': 1})
        self.assertEqual(game['stats']['explorers']['missedEarlyLands'], 0)

    def test_counts_a_slow_decision_and_keeps_the_game(self):
        game = self.parse(GAME.replace('Turn: Turn 4', 'java.util.concurrent.TimeoutException\n\tat forge.ai.AiController\nTurn: Turn 4'))
        self.assertEqual((game['winner'], game['aiTimeouts']), ('ahoy', 1))

    def test_refuses_anything_but_one_finished_game(self):
        for name, log in {
            'another error beside a timeout': 'java.util.concurrent.TimeoutException\njava.lang.NullPointerException\n' + GAME,
            'a missing card': 'An unsupported card was requested\n' + GAME,
            'a draw on time': GAME + 'Stopping slow match as draw\n',
            'no result': GAME.split('Game Result')[0],
            'two results': GAME + GAME.splitlines()[-1] + '\n',
            'an unknown winner': GAME.replace('Ai(1)-ahoy has won', 'Ai(4)-nobody has won'),
            'another seed': GAME.replace('seed 7', 'seed 8'),
        }.items():
            with self.subTest(name), self.assertRaises(ValueError):
                self.parse(log)


class Summary(unittest.TestCase):
    def test_pairs_games_by_seed_and_seating_and_leaves_invalid_ones_out(self):
        def game(arm, seed, rotation, winner, **more):
            stats = {deck: {'turns': 9, 'mulligans': 0, 'commanderTurn': 4, 'addedCast': [], 'missedEarlyLands': 0} for deck in SEATS}
            return {'arm': arm, 'seed': seed, 'rotation': rotation, 'winner': winner, 'aiTimeouts': 0, 'stats': stats, **more}
        games = [game('stock', 1, 0, 'blood'), game('stock', 1, 1, 'ahoy'), game('stock', 2, 0, 'blood'),
                 game('ahoy-ours', 1, 0, 'ahoy', aiTimeouts=2), game('ahoy-ours', 1, 1, 'ahoy'),
                 {'arm': 'ahoy-ours', 'seed': 2, 'rotation': 0, 'invalid': 'timed out'}]
        versions = {v: {'added': ['Blood Money'] if v == 'ours' else [], 'aiCannotPlay': ['Blood Money']} for v in ('stock', 'guide', 'ours')}
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            (out / 'manifest.json').write_text(json.dumps({'forgeJar': '', 'forgeJarSha256': '', 'cardIndexSha256': '', 'decks': {'ahoy': {'versions': versions}}}))
            for g in games:
                (out / 'games' / g['arm']).mkdir(parents=True, exist_ok=True)
                (out / 'games' / g['arm'] / f"{g['seed']}-{g['rotation']}.json").write_text(json.dumps(g))
            summary = bench.summarize(out)
        [row] = summary['rows']
        self.assertEqual((row['pairedGames'], row['seeds'], row['winRateChange']), (2, 1, 0.5))
        self.assertEqual((row['stock']['winRate'], row['upgraded']['winRate']), (0.5, 1.0))
        self.assertEqual((row['addedNeverCast'], row['addedTheAiCannotPlay']), (['Blood Money'], ['Blood Money']))
        self.assertEqual(summary['games']['ahoy-ours'], {'played': 3, 'invalid': {'timed out': 1}})
        self.assertEqual(summary['gamesWithAiTimeouts'], 1)


if __name__ == '__main__':
    unittest.main()
