# Interview knowledge log

One entry per component: what it does, why it was chosen, what else was considered, and its limits. Updated each phase.

## Phase 0

**Guardrail layer (`src/ml/guardrails.ts`)**
- Does: applies model checks to a rule-engine decision. A failed check can only make the decision more cautious (Launch or Scale to Hold).
- Why: keeps one source of truth for decisions and protects the evidence gate.
- Alternatives: blending model scores into the opportunity score; letting models vote. Both hide where a decision came from.
- Limits: an invalid signal is ignored, not treated as a Hold. That is a deliberate choice: a broken file shouldn't move decisions either way.

**Property-based testing (fast-check)**
- Does: generates hundreds of random inputs (including NaN, infinity and junk objects) and checks a rule holds for all of them, e.g. "no signal turns Hold into Launch".
- Why: guardrails are claims about *all* inputs; a few hand-written examples can't show that.
- Alternatives: example tests only. Kept for readable, specific cases.
- Limits: random search, not proof. A fixed seed (2026) makes failures reproducible.

**DuckDB SQL layer**
- Does: an embedded analytical database built from versioned SQL files; views for 30-day KPIs, weekly trends, and cleaned public data.
- Why: no server, fast on a million rows, same SQL locally and in CI.
- Alternatives: SQLite, Postgres, dbt (see DECISIONS.md D4).
- Limits: single-user file; not a production warehouse.

**Reconciliation test**
- Does: checks the SQL 30-day KPIs equal the numbers the app's TypeScript computes, to 12 significant digits.
- Why: two implementations of one metric drift unless something forces them to agree.

**Dataset registry and checksums**
- Does: lists each dataset's source, licence, permitted use and limits; downloads only approved datasets over HTTPS and verifies a SHA-256 checksum.
- Why: "publicly accessible" doesn't mean "licensed for reuse", and reproducibility needs the exact same bytes.
- Know the licences: CC BY 4.0 = any use with credit; CC BY-NC-SA 4.0 = non-commercial, derivatives under the same licence; Apache-2.0 = permissive with a notice.

**Leakage prevention (`ml/dashops_ml/leakage.py`)**
- Temporal split with a gap: no future data in training, and lag features can't straddle the boundary.
- Group-disjoint split: one customer never appears in both train and test.
- Prediction-time check: every feature's source timestamp must be earlier than the prediction time.
- Forbidden columns: anything recorded after the outcome (review text for a fit label).

**Pre-registration**
- Does: fixes dataset, target, periods, baselines, metrics and the promotion bar before training.
- Why: prevents choosing the metric or test period after seeing results.

**Two gates: app CI vs model promotion**
- App CI must always pass for the site to ship. The promotion gate decides whether a model is used; failing it means the baseline ships and CI stays green.

**Model artifacts and semantic versioning**
- One JSON contract checked in Python and TypeScript. MAJOR = features or meaning change; MINOR = retrained; PATCH = metadata. Versions are never overwritten.
- Safe fallback: a missing, unreadable, invalid, stale or unpromoted file returns a labelled fallback and the app uses typed inputs.

**Input monitoring vs drift monitoring**
- Input monitoring: per request, are features missing, invalid or outside the training range?
- Drift monitoring: does the live input distribution change over time? Needs real traffic, which this project doesn't have, so it isn't claimed.

**Why not report accuracy on DashOps' synthetic data**
- The data comes from a seeded generator with hand-set trends. A model trained on it learns the generator; its accuracy says nothing about the real world. Query q04 shows this: the weekly try-at-home vs returns correlation is near zero because the generator draws them independently.

**Method taxonomy**
- Rules, ML, statistical simulation, optimisation and generative AI are labelled separately in code, SQL, artifacts and docs, so nobody calls a Monte Carlo "AI".

## Phase 1: Monte Carlo financial risk

**Monte Carlo simulation**
- Does: runs the existing profitability model 10,000 times with inputs drawn from assumed ranges and counts outcomes.
- Why: three fixed scenarios can't say how likely payback is; a distribution can.
- Know: it is statistical simulation, not ML. Its accuracy depends entirely on the assumed ranges.

**Choosing distributions**
- Log-normal for positive, skewed quantities (orders, costs, CAC, ramp); logit-normal for a rate that must stay in (0, 1). Median = base case, so zero spread gives back the deterministic answer.
- Alternatives: triangular (arbitrary hard limits), Beta (fine, but harder to combine with correlations), normal (allows negative orders).

**Gaussian copula and Cholesky**
- Correlated normals = L·z, where L·Lᵀ is the correlation matrix (Cholesky). Each normal is then mapped to its own distribution, so marginals and dependence are set separately.
- A matrix that isn't positive definite means the correlations contradict each other (e.g. A~B and B~C strongly positive but A~C strongly negative). It is rejected, not repaired.

**Unconditional vs conditional probabilities**
- "58% pay back within 18 months" counts every draw. "Median payback month 14" uses only draws that pay back, and says so. Dropping failures from a denominator is the classic way to make a plan look better than it is.

**Horizon censoring**
- Not paid back by month 36 ≠ never. If steady-state profit is positive, the model would recover later; if it isn't, there's no payback under the model's assumptions. Both are reported separately.

**Sampling error vs assumption uncertainty**
- Standard error √(p(1−p)/n) ≈ 0.5 points at 10,000 draws: precise. Whether the ranges are right is a different, larger uncertainty that more draws can't reduce.
- Convergence check: running estimate by draw count, plus batch means (10 batches); the two error estimates agree.

**Sensitivity analysis**
- Tornado: one variable at a time, P10 to P90. Easy to read, ignores interactions and correlations.
- Global: rank regression (SRRC, R²) and correlation ratios from all draws at once. Sobol not used because inputs are correlated.
- Break-even by bisection: how far one assumption can move before the outcome flips.
- All are associations inside the model, not causal effects in the world.

**Common random numbers**
- Same random draws for every city, so comparisons aren't polluted by sampling noise.

**Web Worker**
- 10,000 draws × 6 cities took about 420 ms (680 ms with sensitivity), so it runs off the main thread with debouncing and stale-reply dropping.

**Independent verification**
- A separate Python implementation, built from the written formulas, matches the TypeScript engine: identical generator output, identical payback months, numbers within about 4e-13 relative. Two implementations agreeing makes a shared mistake much less likely, but not impossible: both follow the same written spec.

**Results worth knowing**
- With default assumptions, Hyderabad pays back within 18 months in 57.8% of draws (± 0.5); Pune 43.3%; Kolkata 8.3%.
- Order volume explains about 75% of the variation in Hyderabad's 36-month cash position.
- Pune stays on Hold regardless, because the evidence gate comes first.

## Phase 1.1

**Overlapping associations (η²)**
- With correlated inputs, the variance each input "explains" on its own overlaps with others'. The values can add up to more than 100% and aren't causal shares. Say "most strongly associated with", not "causes 75% of the risk".

**Measurement horizons**
- "Profitable" needs a horizon: per order (contribution), in a steady-state month (after ramp-up), or at any point in months 1–36. These give different numbers and answer different questions.

**Extrapolating past the horizon**
- The "recover later" month assumes steady-state profit continues unchanged after month 36. It is reported as a labelled median, never counted in a probability.

**Gate at its default**
- At the default 60% for 18-month payback, Hyderabad (57.8%) moves to Hold. That is about four sampling errors below the bar but well within assumption uncertainty: the decision is sensitive to the assumed ranges, which is a finding in itself.

**Pre-registering before data access**
- Writing the evaluation plan before opening the data makes it impossible to have tuned the plan to the test period.

## Phase 2: demand forecasting on real public data

**Defining demand**
- Orders = distinct non-cancelled invoices with at least one product line, per day. Counting lines would inflate demand about 25×. Cancellations are tracked separately, not netted.

**Leakage-safe features and rolling-origin backtesting**
- Every feature uses data up to the cutoff only; tests change future data and check the features don't move.
- Six validation origins for all choices; the test period was scored once, after everything was frozen. Random splits would let the model see the future.

**Baselines first**
- Seasonal naive (last week's same day) is hard to beat on weekly-seasonal data. MASE < 1 means beating it on training data. The 28-day moving average ignores weekly seasonality, so it performs badly (MASE 2.2).

**Metrics**
- MAE (typical miss), RMSE (punishes big misses), WAPE (error as a share of volume, comparable across scales), MASE (relative to seasonal naive). Pinball loss scores quantiles.

**Prediction intervals vs confidence intervals**
- A prediction interval covers a single future day's value. A confidence interval covers uncertainty about a parameter such as a mean. Coverage of P90 should be about 90%.

**Quantile regression and crossing**
- Separate models for P10/P50/P90 can cross; sorting fixes this. Demand can't be negative; clipping fixes this. Both are counted.

**The honest negative result**
- LightGBM was 19% more accurate but its P90 was too low on peak days (82.9% coverage, needed ≥ 85%), so the pre-registered rule kept the baseline. For staffing, an under-covering P90 means understaffed peak hours, which is exactly when it matters.

**In-browser inference**
- The trained trees are exported as arrays and evaluated in TypeScript; parity with LightGBM is within 1e-9. A user can change the recent demand inputs and get a new forecast with no server. Inputs outside the training range are flagged.

**Rider simulation trade-off**
- Staffing the typed peak every hour never runs short but wastes most rider-hours. Forecast-based plans cost far less but miss intraday peaks. P90 plans reduce shortfall at extra cost. It's a cost-versus-service decision, not a free win.

**Reproducibility**
- Pinned dependencies, seed 2026, deterministic single-thread LightGBM: retraining reproduced the model file byte for byte.
