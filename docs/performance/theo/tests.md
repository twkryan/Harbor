# Harbor JS test audit

## Baseline and scope

Base `439aa935e` has 2,181 Node entry files (1,677 TS, 275 TSX and 229 MJS). This audit covers the flat globs in `pnpm test`. Python, Rust and application builds are separate. A file is one isolated Node process. Deleting individual checks inside a file saves no process startup.

The 30 days ending 2026-12-27 17:28 UTC contained no PRs or completed runs in the authorized fork. Its historical PR false-failure rate is **unknown**. The subsequent manual Code Quality runs are independent reference points. Read job start and completion times with `gh run view <id> --repo twkryan/Harbor --json jobs,createdAt,updatedAt`.

| Manual run  | Revision  | Dispatch to finish | JS jobs                      | Outcome                                                                        |
| ----------- | --------- | -----------------: | ---------------------------- | ------------------------------------------------------------------------------ |
| 52145095305 | 56d50febd |            34m 17s | 3/3 passed, last at 8m 42s   | Frontend failed on 44 full-tree formatting issues. Native finished last.       |
| 52575799706 | 2a1b53764 |            13m 46s | 10/10 passed, last at 3m 41s | Frontend failed on 44 full-tree formatting issues. Native tests finished last. |

The first CI tree has 2,174 test files. The second changed the job layout. Neither run includes the cuts in this audit. The ten shards split one suite and cannot establish flakiness. Neither workflow failure came from a JS assertion. Changes to JS tests alone would leave the native critical path in both samples.

## Good tests from local agent runs

Reviewed Harbor activity through T3 for the same window, including implementation and review sessions. The accessible history is concentrated on December 25 to 27 and some tool output is truncated. Counted evidence by scenario to avoid counting retries and copied logs as independent defects. These are observed red cases tied to fixes, including tests written to reproduce a problem. They do not establish how often pre-existing tests caught regressions.

| Keep these files in tests/                                                                                                                        | Evidence and fix                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `music-search-lanes.test.ts`, `music-search-suggest.test.ts`                                                                                      | Copied playlist titles fell below the SoundCloud and combined cutoffs. Suggestions lost the original item. See `a7a98ee1b`.                                                         |
| `remote-controls.test.tsx`, `remote-player-nav.test.ts`, `remote-focus-visuals.test.ts`                                                           | Paired pointer ownership, waking the hidden transport and missing focus rings on hero, floating and restored elements. See `076c0385b` and `3e411b240`.                             |
| `music-track-metadata.test.ts`, `music-casting.test.ts`, `music-track-actions.test.ts`, `music-lyrics.test.ts`, `music-recording-profile.test.ts` | Account switches reusing a slot and stale credits in casting, radio, lyrics and recording lookups. Keep the separation between edited credits and provider identity in `1b8efc0b6`. |
| `remote-hold-navigation.test.tsx`                                                                                                                 | Held keyboard input and older remotes without a repeat flag exposed scroll and preview errors. See `794fdc648` and `439aa935e`.                                                     |
| `remote-dpad-hold.test.tsx`                                                                                                                       | Deliberately breaking click suppression failed two tap and hold tests. This is mutation evidence, separate from accidental regressions. See `f7c8c393c`.                            |

Mock drift (a missing event target in the music search harness) and a source string changing in `music-now-lyrics.test.ts` both produced failures that required test maintenance. Neither is evidence of intermittent behavior on identical inputs.

## Focused timing protocol

Windows, Node 24.18.0, serial fresh processes, three runs per file. Measure elapsed time around the complete process with a monotonic clock. Run `node --import ./scripts/node-test-environment.mjs --experimental-loader ./scripts/node-test-loader.mjs --test tests/<file>`. All 90 cases passed on each baseline pass. Baseline median milliseconds were 10,074.1 for `cw-remote-completion.test.ts`, 1,664.3 for `keybind-stats-overlay.test.ts` and 2,032.7 for `discovery-controls.test.tsx`. These focused samples include startup and are unsuitable for estimating CI wall time.
