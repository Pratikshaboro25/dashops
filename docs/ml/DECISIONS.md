# Technical decisions

Short records of each important choice: what was decided, why, and what was rejected. Newest last.

## D1. Separate branch; `main` untouched (Phase 0)
All work is on `ai-ml-upgrade`, starting from `main` at `d15ac258b990268b5e5f69e8fba53b14d917fe56`. Each phase merges only after its acceptance criteria pass. The live site keeps deploying from `main`.

## D2. Models feed the rule engine; they never replace it (Phase 0)
`applyMlSignals` in `src/ml/guardrails.ts` takes the engine's decision and a list of model signals. A failed model check can turn Launch or Scale into Hold. A passing check changes nothing. Original checks are copied unchanged, so a failed rule can't be hidden. Hold and Fix never change. Invalid signals (NaN, infinity, out-of-range) are rejected and listed, and the engine's decision stands.
*Why:* the evidence gate is the project's core idea; a model that could approve a launch would undo it.
*Rejected:* blending model scores into the opportunity score (hides where a number came from); letting a confident model override a failed rule.
*Note:* an invalid signal falls back to the rule-engine result rather than forcing a Hold. A broken model file should not silently change decisions in either direction; it is surfaced through monitoring instead.

## D3. Extension off by default (Phase 0)
`ML_EXTENSION_ENABLED = false`. While false, `applyMlSignals` returns the same decision object. No page imports `src/ml/` yet, so nothing unfinished appears in the product.

## D4. DuckDB for the SQL layer (Phase 0)
*Why:* embedded (no server), one file, reads CSV and Parquet directly, fast on millions of rows (Online Retail II has about 1.07 million lines), same SQL in tests and CI.
*Rejected:* SQLite (weaker analytical functions, slower aggregations); Postgres (needs a server, unnecessary infrastructure); dbt (useful at scale, overhead for about ten models).
The warehouse is rebuilt from scratch on every run, so it can't drift. `v_city_kpis_30d` is reconciled against values computed by the app's own TypeScript functions to 12 significant digits.

## D5. TypeScript generator stays the single source of synthetic data (Phase 0)
`npm run export:synthetic` writes `data/synthetic/`. A Vitest test fails if the committed files differ from what the generator produces, and the checksum lock pins them for Python.
*Rejected:* re-implementing the generator in Python (two copies would drift).

## D6. Dataset registry with original-source licence checks (Phase 0)
A dataset can be downloaded only when the registry marks it `approved`, the licence was read on the original publisher's page, and downloads are enabled. Raw files are never committed. Checksums are recorded once on a trusted machine (`--record`) and verified on every later download; a mismatch deletes the file. Downloads are HTTPS-only.

## D7. Model artifacts: one JSON contract, semantic versions, safe fallback (Phase 0)
Schema: `ml/schemas/model_artifact.schema.json`, enforced in Python (`jsonschema`) and TypeScript (`src/ml/artifact.ts`, kept in sync by a test). Path: `public/models/<model_id>/<MAJOR.MINOR.PATCH>/artifact.json`; existing versions are never overwritten.
MAJOR = features or output meaning change; MINOR = retrained; PATCH = metadata only.
Missing, unreadable, invalid, stale, future-dated or unpromoted artifacts return a labelled fallback ("Model unavailable: using typed inputs") instead of throwing.

## D8. Two separate gates (Phase 0)
`ci.yml` checks application quality (lint, types, tests, build, Python tests, warehouse build) on every push. `model-promotion.yml` runs only on request and applies the pre-registered promotion criteria to an evaluation report. A candidate that fails promotion stays `candidate`, the app falls back, and CI stays green.

## D9. Monitoring scope (Phase 0)
`src/ml/monitoring.ts` checks each inference request for missing, invalid and out-of-training-range inputs, and counts inferences, failures and fallbacks per model version in memory. This is input monitoring, not drift monitoring: there is no production traffic to monitor.

## D10. Live inference architecture: proposed, decided in Phase 4
Requirement: at least one trained model must score inputs a user types in, not only show precomputed predictions.
| Option | Pros | Cons |
| --- | --- | --- |
| Export a logistic regression or small tree ensemble to JSON and evaluate it in TypeScript | No server, no API key, tiny, works offline, fits the static site | Custom evaluator must match Python exactly |
| ONNX Runtime Web | Standard format, supports most model types | Several MB of WebAssembly for one small model |
| Python inference API (serverless) | Same code as training | Cold starts, hosting, another thing to secure and pay for |
Proposed: the first option, with a parity test requiring TypeScript and Python predictions to match within 1e-9 on the whole test set. Switch to ONNX Runtime Web only if the chosen model can't be expressed simply.

## D11. Copilot architecture: required, final phase
One serverless function holds the API key (environment variable, never in the client). It exposes read-only tools over the model (city decision, checks, scenario run, forecast). It can't change inputs or decisions. Built only after the analytical and ML features work, and evaluated against a question set written in advance.

## D12. Order-risk model: fit dataset only if its licence is confirmed
The RentTheRunway/ModCloth licence hasn't been confirmed at the source, and its label is fit feedback written after delivery. If it stays blocked, the supervised model becomes line-level cancellation risk on Online Retail II (licence verified, real labels, all features known at order time). See PREREGISTRATION.md §4.

## D13. Monte Carlo reuses the production formulas (Phase 1)
Each draw changes inputs and calls `perOrder`, `monthly` and `launchProjection`. No second implementation of the financial model exists in the app. Zero spread reproduces the deterministic result exactly (tested with `toBe`, not a tolerance).

## D14. Distributions and dependence (Phase 1)
Log-normal multipliers for positive quantities, logit-normal for the return rate, all with median = base case. Dependence through a Gaussian copula with an editable correlation matrix, validated by Cholesky. *Rejected:* triangular distributions (hard edges with no basis); Beta for the return rate (needs a numerical inverse CDF for the copula; logit-normal is equally bounded and simpler); independent sampling (demand, ramp, CAC and delivery cost plausibly move together).

## D15. Common random numbers across cities (Phase 1)
All cities use the same correlated normals, so differences between cities reflect their inputs, not sampling noise.

## D16. Global sensitivity: rank regression and correlation ratios, not Sobol (Phase 1)
Sobol indices assume independent inputs; these are correlated. SRRC (with R²) and the first-order correlation ratio are computed from the existing 10,000 draws at no extra simulation cost. Both are labelled as model associations, not causes.

## D17. Web Worker for the risk page (Phase 1)
The benchmark showed about 420 ms for six cities and about 680 ms with sensitivity: too slow for the main thread. The report runs in a module worker with a 200 ms debounce; stale replies are dropped.

## D18. Financial-risk gate reuses the Phase 0 guardrail (Phase 1)
The gate turns a simulation result into one signal (`method_type: statistical-simulation`) and passes it through `applyMlSignals`. It is off by default, can only add a Hold, never reads or writes evidence confidence, and leaves the day-15 go/no-go gate unchanged. The page shows the rule-engine decision and the risk-adjusted decision side by side.

## D19. Independent Python reference, for validation only (Phase 1)
`ml/dashops_ml/reference_mc.py` re-implements the generator and formulas from their definitions so the TypeScript engine can be checked independently. The app never reads it. Tolerances are in MONTE_CARLO.md.

## D20. Existing e2e expectation updated (Phase 1)
`e2e/production_check.py` expected 10 navigation links; it now expects 11 because of the new Financial risk page. Risk settings live in page state, not localStorage, so the "one localStorage key" check still holds.

## D21. Phase 1.1 corrections (no redesign)
Added P(any profitable month within 36) as a separate output (the engine already tracked first profitable month); every profitability figure now states its horizon. Labelled η² as overlapping associations. Documented the post-36 extrapolation assumptions on the page and in MONTE_CARLO.md. On phones the assumption controls sit above the results behind a toggle, and wide tables scroll inside their own box with the city column pinned. No formula changed; the Monte Carlo reference file is unchanged.

## D22. Manual dataset intake
When the network blocks the official host, a user-downloaded copy can be registered with `--from-file`. It is copied, checksummed, and recorded as manually supplied with the official URL and time. `validate-online-retail` must pass (checksum, sheets, columns, 1,067,371 rows, date range) before EDA or training. No mirror is ever used.

## D23. Phase 2 pre-registered before data access
PREREGISTRATION.md Amendment 1 fixes the demand definition, model set, folds, metrics, peak-day rule, promotion rule, quantile-crossing handling and rider-capacity simulation before the file has been opened.

## D24. Phase 2 scope (accelerated)
Seasonal naive, moving average, ETS and LightGBM, as pre-registered. No copilot, no fit-mismatch model, no extra datasets, no anomaly detection, and the financial-risk module frozen.

## D25. Native LightGBM API, trees exported for the browser
`lgb.train` (no scikit-learn dependency). Trees are flattened to arrays and evaluated in TypeScript (`src/forecast/gbm.ts`). This needs no server and no API key, and works offline. A parity test requires agreement with LightGBM within 1e-9 on the test inputs, and feature construction in TypeScript is checked against Python. ONNX Runtime Web and a Python API were not needed.

## D26. Non-negative, non-crossing quantiles
Demand can't be negative: quantile forecasts are clipped at 0, then sorted. Both steps are counted and reported (test: 2 clipped, 5 sorted), and the same post-processing runs in the browser.

## D27. Respecting a negative promotion result
LightGBM beat the baseline on accuracy but missed the pre-registered P90 coverage, so it was not promoted, and no setting was changed after the test. The app's decision paths reject the unpromoted artifact. A clearly labelled demonstration panel still runs it, so the trained model is shown working without being used.

## D28. Rider simulation uses the existing formula
Hourly load = daily forecast × pre-test hour-of-day share × (city's typed peak ÷ busiest pre-test hour). Riders per hour come from `deliveryFeasibility`, with no new staffing formula. Plans compared: fixed typed peak, seasonal naive, LightGBM P50/P90, ETS P90. Labelled as a simulation on proxy demand.
