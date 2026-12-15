# Verified card refresh

Run from the repository root on Node 22 with the locked pnpm dependencies. The worker reads a complete candidate and the existing local index. It does not fetch announcements, run models, open issues, restart services or deploy an image.

```sh
pnpm data:cards --out .cache/candidate.json.gz
pnpm data:refresh --candidate .cache/candidate.json.gz
pnpm data:refresh --candidate .cache/candidate.json.gz --publish
```

Keep the Scryfall cache across runs. Never run a raw build against the active index while refreshing. Use one writer and a local filesystem with atomic rename. Set `CARD_INDEX_PATH` or pass `--out path/to/card-index.json.gz` to select a different target. A preview writes only the staging snapshot and temporary lock. The active file changes only with `--publish`. A stopped worker can leave a lock directory beside the target. Check for a running writer and compare checksums before clearing a stale lock.

The worker checks timestamps, format masks, continuity of existing Oracle IDs, legality drift and the [reviewed list](../libs/card-index/src/lib/refresh.ts). Only the December 14, 2026 10:06:26.010 UTC Scryfall file qualifies for the two reviewed Commander unbans and fourteen Game Changer corrections. Later disagreement needs review. New format bans, restrictions, rotations, disappearing cards and changes to the official list can therefore hold publication. A first run has no previous snapshot for comparison. Seed from a verified index when possible. Card data cannot update bracket scoring rules.

The last JSON line reports preview, published, unchanged, verified or held. A failed check exits nonzero. Record the previous and new SHA-256 values. Snapshots accumulate beside the target in `<target>.snapshots/`. Preview and publication exercise an isolated API instance with Griselbrand, Sylvan Primordial and Iona. This proves that a fresh instance can load the candidate.

## Confirm the running API

The API reads data at startup. After restarting or rolling out the intended instance, compare the loaded bytes against the selected file.

```sh
pnpm data:refresh --verify http://127.0.0.1:3000
```

A stale or missing API fails verification. Check each replica separately. A local file change cannot update the baked-in copy of another container. For recovery use the previous known-good digest from the publication receipt, test it, publish it and verify again after reloading the consumer.

```sh
pnpm data:refresh --rollback "$PREVIOUS_SHA256"
pnpm data:refresh --rollback "$PREVIOUS_SHA256" --publish
```

Rollback bypasses the ordinary age comparison, checks the digest and current Commander controls and runs the same API probes. Only select a previously verified snapshot. A held update stays unresolved after rollback.
