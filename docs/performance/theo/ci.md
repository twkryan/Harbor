# CI Win

Two manual runs on the fork measured a drop in wait from 34m 17s to 13m 46s. All Node and native jobs passed in both runs. Frontend stopped on the same 44 formatting issues. See [measured results](#measured-follow-up-on-the-fork) for runner use and limitations. The following 30-day projections predate the second run and use modeled volume because the fork had no completed runs in the preceding 30 days.

## Ranked changes

1. **Node tests, low risk.** Three jobs took **8m42s** from dispatch and used **22m50s** of runner time. Ten jobs model **2m35s** (70% less waiting, 3.37×) and **22m06s** of runner time. At 299 runs this is **43.4 → 12.9 hours** of aggregate waiting and **113.8 → 110.1 runner-hours**. Standard public GitHub runners save **$0**. The risk is runner contention and repeated setup.
2. **Native checks, medium risk.** Measured **34m17s** from dispatch, modeled **17m33s** (49% less waiting, 1.95×). At 69 native runs this is **39.4 → 20.2 hours** of aggregate waiting and **39.3 → 31.9 runner-hours**, saving **$0** on standard public runners. Check and test can overlap after the same change detector. Each installs Linux packages and restores its own Rust cache. Only the CI test profile disables optimization, including the dependency override inherited from the Android development profile. The development check, debug assertions, fixture root and single test thread remain intact. Extra setup, cold builds of shared build scripts, slower unoptimized test code and higher stack usage are risks.

**Combined 30-day scenario.** Count the slower path once per run. Assuming Node dominates 230 runs and Native dominates 69, aggregate wait falls from **72.8 to 30.1 hours (2.42×)**. Sum both paths for runner use, allowing 18 seconds for detection on non-native runs. That gives **154.2 → 143.2 runner-hours** excluding the unchanged Frontend. The conservative case below gives **41.6 hours** of waiting but **176.8 runner-hours**. Neither estimate demonstrates a 4× gain.

## Evidence and assumptions

The baseline dispatch `52145095305` at `56d50febd` had 2,174 Node files. Local base `439aa935e` had 2,181 and identical CI YAML. All five jobs together used 57m43s (60 minutes rounded per job). Frontend failed its pre-existing formatting gate after 42 runner-seconds, before typecheck and Python. Do not use this run to estimate a successful Frontend or treat it as a green workflow.

All three Node jobs passed. The Test steps took 411, 479 and 376 seconds. Checkout took 13–20 seconds per job, Vite+ setup 9–15 seconds. Total overhead was 104 seconds. The model uses 7 seconds of queue, 25 seconds of setup and cleanup per shallow job, 15% less test time and the same relative skew. The predicted tail is `7 + 25 + 479 × 3/10 × 0.85` seconds, rounded up. Runner time is `10 × 25 + 1266 × 0.85`. Without a cache benefit and with 35 seconds overhead per job, expect 3m06s and **26m56s** of runner time. More parallelism alone can cost more.

Local Windows probes used Node 24.18, one file per process, four uncached and three warm samples per file. Median elapsed time with the job-local compile cache fell from 606 to 440 ms for `test-file-placement.test.ts` and 3,372 to 2,886 ms for `avatar-letters.test.tsx`. Cold cache writes took 633 and 4,756 ms. The two files passed again with the workflow flags. No compile cache crosses job boundaries. The Node 24 partition covered all 2,181 paths once (727 each before, 218–219 after). A real CLI probe ran 21 synthetic modules exactly once in both matrices.

Native passed. It used 80 seconds before Cargo, 523 seconds checking, 1,419 seconds building and running tests, then 29 seconds including cache save. Model two 6-second queues, 18 seconds of detection, 100 seconds of setup and cleanup per child, and a hypothetical 35% reduction of the test step. Wait is `12 + 18 + 100 + max(523, 1419 × 0.65)` seconds, rounded up. Runner use is `18 + 200 + 523 + 1419 × 0.65`. With no test speedup this becomes 25m49s wait and 36m00s runner use. To halve native latency the test step must finish within 898 seconds.

An offline one-test Cargo fixture used the same dev optimization settings, line tables, `memchr` 2.8.0, one build worker and fresh target directories. Three samples per profile gave medians of 2.52 and 1.08 seconds. Repeating with the YAML arguments gave 2.55 and 1.26 seconds. Verbose compiler output confirmed the change for both crates and the test asserted debug assertions were enabled. This measures a tiny dependency on Windows, not the Tauri graph on Linux.

The 30-day volume proxy is one run per first-parent commit on `56d50febd` from 2026-11-27 17:28:07 UTC through dispatch, 299 total and 69 touching the four native paths. Reproduce with `git log --first-parent --since-as-filter=2026-11-27T17:28:07Z --until=2026-12-27T17:28:07Z --format=%h 56d50febd`, then repeat with `-- src-tauri harbor-core src/lib/generated .github/workflows/ci.yml`. Push batching, cancellations, PR updates and warm caches can all change this proxy.

## Runner choice

Keep [standard public GitHub runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). The workflow can use 13 slots at once. Two overlapping native PRs may queue against the [20-job Free limit](https://docs.github.com/en/actions/reference/limits). Reduce the contiguous matrix to eight if queues erase the benefit. Recheck any branch rules that name the old jobs before rollout.

For the projected **6,608 Node runner-minutes** alone, at equal elapsed time on four x64 CPUs and unused monthly allowances, [Blacksmith](https://www.blacksmith.sh/pricing) models about **$41** at $0.004 per two-CPU equivalent minute after [3,000 included](https://docs.blacksmith.sh/blacksmith-runners/overview). [Depot Developer](https://depot.dev/pricing) models **$87** including $20/month and 2,000 equivalent minutes, with [four CPUs counting twice](https://depot.dev/docs/github-actions/runner-types). Neither vendor was run. Neither is a cash saving over public GitHub. Benchmark a representative cold and warm pair before considering a migration.

The [T3 Code CI](https://github.com/pingdotgg/t3code/blob/main/.github/workflows/ci.yml) and [release workflow](https://github.com/pingdotgg/t3code/blob/main/.github/workflows/release.yml) use job counts for sharding and isolate setup by job. Harbor retains all test globs and gates. App build and Harbor Core already fan out by platform. There was no timing baseline for changing them. Releases are unchanged.

## Repeat

Compare fresh `workflow_dispatch` runs on the same tree except for the workflow changes. Use the same cache state and no other active matrices where possible. A PR diff has different formatting and native triggers. Run this read-only command for each ID from a checkout containing the helper.

```sh
gh run view 52145095305 --repo twkryan/Harbor --json createdAt,headSha,attempt,status,jobs | node scripts/benchmark-ci.mjs
```

Wait is dispatch to the last job finish, including queue. Runner seconds sum job durations including setup and post steps. Rounded minutes round each job up separately. A null group has no complete measurement. Inspect unsuccessful jobs and skipped steps before comparing. A faster failure does not count as a win.

## Measured follow-up on the fork

[Baseline](https://github.com/twkryan/Harbor/actions/runs/52145095305) and [candidate](https://github.com/twkryan/Harbor/actions/runs/52575799706) were manual runs on the same application code. All Node and native jobs passed. Both Frontend jobs stopped on 44 formatting issues in the full tree, so these runs do not measure a successful full pipeline.

| Path                                | Baseline wait | Candidate wait | Baseline runner seconds | Candidate runner seconds |
| ----------------------------------- | ------------: | -------------: | ----------------------: | -----------------------: |
| Node                                |         522 s |          221 s |                   1,370 |                    1,585 |
| Native including detection          |       2,057 s |          826 s |                   2,051 |                    1,281 |
| Whole run including failed Frontend |       2,057 s |          826 s |                   3,463 |                    2,900 |

Observed wait fell 60% while total runner time fell 16%. Node alone used 16% more runner time. The sample contains one run per configuration on different days, with no guarantee of identical caches or runner load. Use the 30-day estimates above only as scenarios.
