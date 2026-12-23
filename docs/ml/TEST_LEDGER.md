# Test ledger

Exact test counts by file and phase. "Unchanged" means `git diff` against the earlier commit shows no change to the file.

## TypeScript (Vitest)

| File | Added in | Tests | Status since |
| --- | --- | --- | --- |
| `engines.test.ts` | original | 32 | unchanged |
| `corrections.test.ts` | original | 21 | unchanged |
| `reconciliation.test.ts` | original | 14 | unchanged |
| `guardrails.test.ts` | Phase 0 | 20 | unchanged |
| `syntheticExport.test.ts` | Phase 0 | 3 | unchanged |
| `risk.test.ts` | Phase 1 | 35 | unchanged |
| `riskReference.test.ts` | Phase 1 | 1 | unchanged |
| `riskPhase11.test.ts` | Phase 1.1 | 7 | unchanged |
| `forecast.test.ts` | Phase 2 | 11 | new |

Running totals: original 67 → Phase 0 90 (+23) → Phase 1 126 (+36: 35 + 1) → Phase 1.1 133 (+7) → Phase 2 144 (+11).

The Phase 1 report's "36 new" counted `risk.test.ts` (35) and the reference drift test (1).

## Python (pytest)

| File | Added in | Tests |
| --- | --- | --- |
| `test_registry_and_acquire.py` | Phase 0 (8), Phase 1.1 (+2) | 10 |
| `test_sql.py` | Phase 0 | 12 |
| `test_validation_and_leakage.py` | Phase 0 | 15 |
| `test_artifacts_and_promotion.py` | Phase 0 | 20 |
| `test_reference_mc.py` | Phase 1 | 27 |
| `test_intake.py` | Phase 1.1 | 4 |
| `test_forecast.py` | Phase 2 | 8 |

Running totals: Phase 0 55 → Phase 1 82 (+27) → Phase 1.1 88 (+6) → Phase 2 102 (+14: 8 forecast, plus 6 SQL query tests generated automatically for the new saved queries q06–q11). The two Phase 1.1 tests in `test_registry_and_acquire.py` were appended; the existing eight are unchanged.

## Browser checks (Playwright, not part of CI)

| Script | Checks |
| --- | --- |
| `e2e/production_check.py` (original) | 18. Expects 12 nav links since Phase 2 (11 in Phase 1), and accepts an optional Chrome path |
| `e2e/demand_e2e.py` | Phase 2: 12 |
| `e2e/risk_e2e.py` | Phase 1: 15; Phase 1.1: 24 (+9: profitability outputs, uncertainty wording, η² wording, default-60% gate ×2, mobile controls ×3, mobile tables) |
