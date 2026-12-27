# 10WH (10x Win Hunt)

## Library title sorting

**Rank 1, high gain, low risk.** The render paths now create one default-locale
`Intl.Collator` per title sort. They retain base sensitivity, stable ties, direction
and existing missing-title handling. The other sort modes skip construction.
No data or comparator survives the sort.

Windows, Node 24.18.0, 192 MiB old-space limit. Median milliseconds for seven
samples after two warmups, using the actual sort functions and synthetic titles.
Each result was checked against the original order by object identity outside
the timed section. These timings exclude React layout, paint and network waits.

| Path                     | 40 before → after (ms) | 5,000 before → after (ms) | Speedup at 5,000 | 5,000 with V8 optimizations disabled (ms) |
| ------------------------ | ---------------------: | ------------------------: | ---------------: | ----------------------------------------: |
| Shared A–Z               |          1.621 → 0.059 |           519.441 → 8.691 |            59.8× |                          491.300 → 12.650 |
| Big Picture owned titles |          1.256 → 0.046 |           492.416 → 9.663 |            51.0× |                          526.976 → 11.984 |
| Local groups             |          1.210 → 0.056 |          477.885 → 12.538 |            38.1× |                          490.993 → 14.850 |

Run on `dc5015e57` (harness on base `439aa935e`) and `00df643a9` (change).

```sh
node --max-old-space-size=192 scripts/benchmark-library-sorting.mjs
node --no-opt --no-maglev --no-sparkplug --max-old-space-size=192 scripts/benchmark-library-sorting.mjs
node --import ./scripts/node-test-environment.mjs --experimental-loader ./scripts/node-test-loader.mjs --test tests/library-sorting.test.mjs
```

All five tests passed on both versions. Switching to numeric, variant-sensitive
comparison broke all five. The restricted V8 run is a CPU stress check. Device
latency, WebView memory and physical TV behavior remain unmeasured.

## Other runtime probes on the original base

These are isolated observations. Any gain from changing them remains unverified.

- **Startup and background saves.** With 5,000 in-memory storage keys, 5% durable,
  an existing marker and mocked native I/O, `loadDurableStore` took 16.30 ms and
  an unchanged `flushDurableStore` took 16.89 ms. The storage work is tracked separately.
- **Memory and timers.** In one synchronous burst, insert the same one-byte Blob
  under 2,000 distinct keys in `createObjectUrlCache()`. Counting `setTimeout`
  calls gave 2,000 scheduled prunes. The cache held 2,000 entries before timers
  ran and 512 after draining. Check whether one pending prune can cover the burst
  while preserving leases acquired by promise consumers and revocation on release.
- **IndexedDB.** Seed 2,000 `season-poster:v1:` keys and one music key. With
  transaction completion queued as a microtask and the native clear stubbed,
  `clearThumbCache()` opened one read and 2,000 concurrent write transactions
  through `idb-cache.ts`. Only the music key remained. Check bounded batches
  against real IndexedDB, aborted writes and concurrent cache clears. Actual
  disk latency and prevalence of legacy posters are unknown.
- **Slow and dropped requests.** Gate 120 calls to `createRequestScheduler`
  with 60 keys and concurrency six. Six tasks started, 54 queued. Rejecting
  every tenth unique task failed 12 callers. All 60 tasks drained, with zero
  in flight and a successful retry of the first key. No live provider was used.
