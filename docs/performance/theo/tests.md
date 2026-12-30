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

## Decision ledger

The unit of review is a test declaration in the original tree. **Keep** every declaration outside the exceptions below, including generated cases, helper tests and negative assertions about live behavior. This is a conservative default after screening, not a claim that every remaining test has caught a bug. At file level the decisions are 2,160 unchanged, 16 trimmed, 4 strengthened and 1 deleted. Use the original line numbers below with `git show 439aa935e:tests/<file>`. A trimmed case is replaced or moved into a hook. Deletions retain distinct production assertions in their file unless the entire file only tested its own imitation.

| Original test file                     | Case lines                                 | Decision    | Evidence                                                                                                                                                                                              |
| -------------------------------------- | ------------------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cw-remote-completion.test.ts           | 529, 558, 580, 606, 625, 645               | Delete      | Lines 529–657 repeat 400–528 byte for byte in the same harness. The first copies still check cancellation, coalescing, stale commits and timeouts.                                                    |
| plugin-search-merge.test.ts            | 184                                        | Delete      | Same body, name, helper, records and cap as line 171.                                                                                                                                                 |
| episode-panel-queue-mode.test.ts       | 16                                         | Delete      | Same three Boolean inputs and same result as line 5. No populated queue is passed.                                                                                                                    |
| nuvio-big-picture-sync.test.ts         | 32, 88, 112, 125                           | Delete file | Only project import is a type. Local copies implement the filter, label, pill and anime pool. Production changes cannot affect the assertions.                                                        |
| nuvio-profile-naming-isolation.test.ts | 5, 52, 83, 136                             | Delete      | Local rename, alias, swap and sort implementations. Retain the production identity guards and transfer tests.                                                                                         |
| keybind-stats-overlay.test.ts          | 96, 140, 233, 251, 305, 314, 401, 457, 491 | Delete      | Inline constants, regexes and recreated state machines, including a 50 ms fake poll. Keep actual tokenization, script, shader, HDR math and input checks. Trim the hardcoded page-name lookup at 186. |
| anime-season-episode-loss.test.ts      | 39, 47                                     | Delete      | Both exercise local copies of the slot builder. The production claim guard remains and anime-corrupt-mapping exercises the real matcher.                                                              |
| hero-carousel-blank-slide.test.ts      | 21, 32, 60                                 | Delete      | Copied background selection and clamp calculations. The checks against the actual slide and carousel remain.                                                                                          |
| local-review-banner-dismiss.test.ts    | 17, 22, 27                                 | Delete      | Repeated a local greater-than expression. Retain persistence, threshold and button wiring checks.                                                                                                     |
| series-season-default.test.ts          | 36, 50, 61                                 | Delete      | A test-local Trakt filter either runs alone or supplies the empty set already covered at 32.                                                                                                          |
| series-season-default.test.ts          | 43                                         | Trim        | Pass the same partial watch key directly to the real season selector.                                                                                                                                 |
| detail-content-advisory.test.ts        | 204                                        | Delete      | Writes and reads the storage stub without rendering the advisory.                                                                                                                                     |
| nuvio-and-stremio-avatar-sync.test.ts  | 154                                        | Delete      | JSON round trip through mock storage. Real avatar updates and clearing remain covered.                                                                                                                |
| manga-library-grid.test.ts             | 13, 33                                     | Delete      | Pins the removed spotlight and a text-only export declaration. The real poster row omits the optional ring at its typed call site. Keep virtual grid and scroll checks.                               |
| big-picture-polish.test.ts             | 9                                          | Delete      | Bans two spellings of a rail removed from Home in `a7dc44c27`. Keep poster override and title behavior.                                                                                               |
| discovery-controls.test.tsx            | 128                                        | Trim        | Replace three absent English labels with rendering the default and saved custom palettes and checking the editor.                                                                                     |
| nuvio-profile-transfer.test.ts         | 49, 77, 85                                 | Trim        | Replace signature regexes with 28 actual keys across seven helpers, two accounts and two slots. Check stability and collisions.                                                                       |
| ebook-local-details.test.ts            | 143                                        | Trim        | Restore the storage descriptor in an after hook even if the last case is filtered out.                                                                                                                |

Screening included a search for identical multiline test bodies. Eight pairs shared a file and were verified directly. Eight further pairs in `cw-pr-advance` and `cw-remote-completion` use different harnesses and stay. No test was deleted on elapsed time, a low failure count or lack of agent history alone. The removed feature checks no longer flag reintroduction of the old spellings. Code coverage percentages were not measured.

## Focused results

After review, the diff removes 49 top-level declarations and adds nine, including renamed cases, a net reduction of 40. Cleanup moved into an after hook. The suite now has 2,180 entry files. All three replacements failed under isolated mutations (constant watch-progress cache key, always choosing the first season, and disabled custom editor) and passed with the actual modules.

| File                          | Cases before / after | Baseline median ms | Patched median ms | Difference ms |
| ----------------------------- | -------------------: | -----------------: | ----------------: | ------------: |
| cw-remote-completion.test.ts  |              62 / 56 |           10,074.1 |           8,860.2 |      −1,213.9 |
| keybind-stats-overlay.test.ts |              22 / 13 |            1,664.3 |           1,880.3 |         −55.7 |
| discovery-controls.test.tsx   |                6 / 6 |            2,032.7 |           2,047.3 |         +14.6 |

All 75 retained cases in this sample passed in each patched run. The statistics file now runs the actual overview formatter instead of reproducing its selection logic. Its median rose to 2,698.1 ms with the DOM harness. Separating module evaluation from JSDOM reduced that to 1,880.3 ms, still above the original baseline. No workflow, loader or product code changed here.

## Review follow-up

- Trim the copied video-output selection at original line 61 of `keybind-stats-overlay.test.ts`. Feed mpv input, filtered output and target properties into the actual overview. Check that an SDR target suppresses the HDR peak and a PQ target displays it.
- Exercise the actual manga poster button with and without a ring. Keep the deleted checks for removed preview wording, the Home add-on rail and the manga spotlight out of the suite.
- In `nuvio-profile-transfer.test.ts`, exercise the current coordinate-keyed pending record alongside the legacy array wrapper and verify that a third profile survives a swap. In `ebook-local-details.test.ts`, check JPEG data URLs at 750,000 and 750,001 characters separately from PNG rejection.
- Strengthen four previously unchanged files. Check saved advisory expansion across remounts in `detail-content-advisory-interaction.test.tsx`, profile names and outgoing alias writes in `public-page-of-each-person.test.tsx`, native and tracker pills with millisecond offsets in `title-logo-places.test.tsx`, and OLED changes, repeated settings and macOS reset in `windows-hdr.test.ts`. The bridge uses a simulated platform.
- Eleven focused review cases passed, including the existing TV logo case. No product code changed. Some source checks remain. In particular, the removed test-local copies never exercised the actual cross-show Trakt filter, Nuvio anime pool selection, Windows native flip setting or stats polling races. This work does not establish coverage of those paths.

## Full-suite comparison on December 30

One baseline and one patched run were authorized in place of ten complete passes. Both ran on the same two-vCPU Colab CPU runtime with Node 24.24.0, one frozen pnpm 11.9.0 installation, default process isolation, and two concurrent test files. A reporter captured file completions, case results and the Node summary. The exact file sets were checked against both Git trees. The test-only patch applied after the baseline finished. Neither installation nor transfer time is included.

| Tree      | Files |  Tests |   Pass | Fail | Skip | Process wall time |
| --------- | ----: | -----: | -----: | ---: | ---: | ----------------: |
| 439aa935e | 2,181 | 16,892 | 16,883 |    0 |    9 |        5,909.92 s |
| 5715e8731 | 2,180 | 16,852 | 16,842 |    1 |    9 |        5,885.99 s |

The measured difference was 23.93 s (0.40%). A single pair with the patched tree second cannot distinguish this from run-to-run variation or warm caches. This is not a measured CI speedup. Both runs spent the longest in `nuvio-primary-stopped.test.ts` (593.7 and 592.7 s) and `account-sync-devices.test.ts` (490.3 and 487.9 s). Those files exercise real history and multi-device sync behavior and were retained. File times overlap.

**Keep and investigate** the long-strip language and button direction case in `manga-reader-button-sides.test.tsx`. The unchanged file passed on the baseline and produced the patched run's sole assertion failure. Ten subsequent isolated executions of the entire file on the patched tree passed all 42 cases each (420 passes, 11.03 to 14.15 s per file). The full-run reporter recorded the case and error code, without the actual and expected values. The specific failing assertion and cause remain unresolved. Isolated repeats do not reproduce full-run contention. No other case had a mixed pass/fail result.

The fork's updated 30-day window ending December 30 at 08:53 UTC contained 12 PR workflow runs, eight successful and four cancelled, with no failed PR runs. Excluding cancellations gives 0 failures in 8 completed PR runs. The two failed manual runs above were separate. These samples do not establish a stable false-failure rate or an effect of these cuts on CI.
