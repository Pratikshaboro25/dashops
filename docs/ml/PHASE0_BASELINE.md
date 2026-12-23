# Phase 0 baseline and results

## Starting point

| Item | Value |
| --- | --- |
| Original commit (`main`) | `d15ac258b990268b5e5f69e8fba53b14d917fe56` ("Fix image tag for 90-day execution plan") |
| Branch for this work | `ai-ml-upgrade`, created from that commit |
| Toolchain used | Node 22.23.5, npm, Python 3.13.18 |

## Baseline on the original commit (before any change)

| Check | Result |
| --- | --- |
| `npm run lint` (oxlint) | 0 errors, 2 warnings (`shared.tsx` only-export-components; `Operations.tsx` preserve-manual-memoization) |
| `npm run typecheck` | Pass |
| `npm test` (Vitest) | 3 files, 67 tests, all pass |
| `npm run build` | Pass; main bundle 351.59 kB (113.88 kB gzip) |

## After Phase 0 (local, 2026-12-21)

| Check | Result |
| --- | --- |
| Original test files and app source (`src/lib`, `src/data`, `src/pages`, `src/components`, `src/store`) | Byte-for-byte unchanged (`git diff` empty) |
| `npm run lint` | 0 errors, the same 2 warnings |
| `npm run typecheck` | Pass |
| `npm test` | 5 files, 90 tests, all pass (67 original + 20 guardrail + 3 export/monitor) |
| `npm run build` | Pass; main bundle 351.59 kB, same size as before (no page imports `src/ml`) |
| `ruff check` and `ruff format --check` (ml/) | Pass |
| `pytest` (ml/) | 55 tests, all pass |
| `python -m dashops_ml build-warehouse` | Pass: 540 ops rows, 6 cities, 7 registry rows, 0 public rows (dataset not yet acquired) |
| `actionlint` on the three workflows | Pass |

Remote CI results are recorded separately in the Phase 0 report, because local checks don't prove the GitHub runner passes.
