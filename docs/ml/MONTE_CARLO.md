# Financial risk: Monte Carlo simulation (Phase 1)

**Method type: statistical simulation.** Not machine learning: nothing is trained or fitted to data.
**Data: assumptions on top of simulated data.** Input ranges are typed-in beliefs around the base case, and the base case comes from DashOps' simulated operations. Results describe how uncertain the plan is under those assumptions. They are not forecasts and not COYU performance.

## How it works

1. Draw 10,000 sets of correlated standard normals (seeded, `src/risk/random.ts`, `src/risk/montecarlo.ts`).
2. Turn each into values for six assumptions (table below).
3. Run each set through the app's existing functions `perOrder`, `monthly` and `launchProjection` (`src/lib/economics.ts`). The simulation only changes their inputs; there is no second copy of the formulas.
4. Count outcomes. Every draw stays in every denominator.

| Assumption | Distribution | Default spread | 80% of draws (Hyderabad) | Why this distribution |
| --- | --- | --- | --- | --- |
| Order volume (and new customers per month) | Log-normal multiplier, median 1 | σ(log) 0.25 | ×0.73 – ×1.38 | Positive, right-skewed; new customers move with orders as in the existing scenarios |
| Average order value | Log-normal multiplier, median 1 | 0.08 | ×0.90 – ×1.11 | Positive, near-symmetric percentage moves |
| Return rate | Logit-normal, median = base rate | σ(log-odds) 0.25 | 12.1% – 20.8% | Stays strictly between 0 and 1 without clipping |
| Delivery cost per order | Log-normal multiplier, median 1 | 0.15 | ×0.83 – ×1.21 | Positive; overruns larger than underruns |
| Customer acquisition cost | Log-normal multiplier, median 1 | 0.30 | ×0.68 – ×1.47 | Positive, heavy upside risk |
| Ramp-up time | Log-normal multiplier on months, kept within 1–36 (the engine rounds to whole months) | 0.30 | ×0.68 – ×1.47 | Positive, skewed towards delays |

Medians sit at the base case so that zero spread reproduces it exactly. Means are slightly above the median for log-normal variables; this is stated rather than corrected.

**Correlations** (Gaussian copula, editable, all assumptions):

| Pair | ρ | Reason |
| --- | --- | --- |
| Order volume · Delivery cost | −0.3 | Denser orders, shorter batched trips |
| Order volume · Ramp-up time | −0.4 | Strong demand reaches steady state sooner |
| Order volume · CAC | −0.2 | Organic demand lowers paid acquisition cost |
| AOV · Return rate | +0.3 | Larger baskets with more sizes get returned more |

ρ is the correlation of the underlying normals; the rank correlation of the transformed variables is (6/π)·asin(ρ/2), slightly smaller. A correlation set is accepted only if its matrix is positive definite (Cholesky succeeds); otherwise it is rejected with a message, never silently repaired.

## Outcomes and how they're counted

- **P(payback within 12/18/24/36 months)**: draws whose cumulative cash position reaches 0 by that month ÷ all draws. Unconditional.
- Draws not paid back by month 36 are split:
  - **Later (beyond the horizon)**: steady-state monthly operating profit is positive, so the model would recover after month 36 if steady state held. The extrapolated month is 36 + ⌈remaining deficit at month 36 ÷ steady-state monthly operating profit⌉. It assumes that after month 36 the draw's monthly orders, order value, costs, acquisition spend and fixed costs stay at their steady-state values, with no further investment, discounting, inflation, churn or competitive response. It is shown only as a median, labelled as an extrapolation, and never counted in a payback probability.
  - **No payback under these assumptions**: steady-state operating profit ≤ 0. After ramp-up the model's monthly profit is constant, so its cash position can't recover. This says nothing about what would happen if the business changed later.
- **Conditional P10/P50/P90 payback month**: among draws that pay back within 36 months only, labelled with their share of draws.
- **Contribution** (horizon: per order, independent of volume): P(contribution per order > 0), expected contribution per order (mean ± standard error), aggregate margin = Σ contribution ÷ Σ net revenue.
- **Operating profitability**, two horizons: P(operating profit > 0 in a steady-state month, i.e. after ramp-up), and P(at least one profitable month within months 1–36 of the launch ramp).
- **Downside**: P(cash position < 0 at month 36), its 5th and 10th percentiles, CVaR 10% (mean of the worst 10%), and the 90th percentile of peak cash need.
- Existing cities have no launch investment in the model, so payback outputs are marked "not applicable" there.

## Two kinds of uncertainty

- **Monte Carlo sampling error**: the standard error √(p(1−p)/n), a 95% Wilson interval, a running estimate at 500 to 10,000 draws, and a batch-means standard error from 10 batches of 1,000. At 10,000 draws the error on any probability is at most 0.5 percentage points.
- **Assumption uncertainty**: whether the ranges and correlations are right. Usually much larger, not measured here, and reduced only by real-world validation. The page links the most influential assumptions to the playbook tasks that would test them.

## Sensitivity analysis

- **One at a time (tornado)**: each assumption moved to its 10th and 90th percentile, others at base; output = 36-month cash position.
- **Global**: computed from the 10,000 draws with all inputs varying together.
  - Standardised rank regression coefficients (SRRC) with R². Rank-based, so they capture monotone non-linear effects; low R² would signal interactions.
  - First-order correlation ratio η² = Var(E[Y|X])/Var(Y), from 20 quantile bins. Each η² is an overlapping association, not a unique contribution: with correlated inputs, part of what one assumption "explains" is shared with others, so the values can add up to more than 100%, and none should be read as "X% of the risk is caused by this assumption".
  - Sobol indices were not used: they assume independent inputs, and these inputs are correlated.
  - Both describe associations inside the model, not causes in a real city.
- **Break-even**: for each assumption alone, bisection finds where payback within the target flips and where contribution per order reaches zero. Searched ranges: multipliers ×0.1–×5 (CAC ×10, AOV ×0.3–×3, ramp ×1/12–×6), return rate 0.1%–95%.
- **Fixed scenarios**: the existing best/base/worst presets and the share of draws doing worse or equal.

## Results with default assumptions (seed 2026, 10,000 draws)

| City | Rule-engine decision | Base-case payback | P ≤ 12 | P ≤ 18 (± SE) | P ≤ 24 | P ≤ 36 | Later | No payback | Conditional P10 / P50 / P90 | P(loss at 36) | CVaR 10% |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hyderabad | Launch (validation) | Month 15 | 32.1% | 57.8% (± 0.49) | 71.1% | 83.2% | 13.3% | 3.5% | 8 / 14 / 27 | 16.9% | −₹3.27 Cr |
| Pune | Hold (evidence) | Month 19 | 20.9% | 43.3% (± 0.50) | 57.5% | 71.4% | 20.9% | 7.8% | 9 / 16 / 29 | 28.6% | −₹4.06 Cr |
| Kolkata | Hold | None in 36 | 2.4% | 8.3% (± 0.28) | 14.9% | 24.4% | 29.7% | 45.9% | 12.9 / 22 / 33 | 75.6% | −₹6.62 Cr |

| City | P(contribution > 0) | Expected contribution / order | P(steady-state operating profit > 0) | Strongest associations (η², overlapping) |
| --- | --- | --- | --- | --- |
| Delhi NCR | 100% | ₹843 | 99.7% | Order volume 80%, ramp 16% |
| Mumbai | 100% | ₹722 | 7.0% | Order volume 62%, CAC 24% |
| Bengaluru | 100% | ₹768 | 99.1% | Order volume 78%, ramp 15% |
| Hyderabad | 100% | ₹761 | 96.5% | Order volume 75%, CAC 15% |
| Pune | 100% | ₹742 | 92.3% | Order volume 74%, CAC 17% |
| Kolkata | 100% | ₹613 | 54.1% | Order volume 64%, CAC 24% |

What this shows, within the model:
- Order volume dominates every city. It is the assumption most worth testing before launch.
- For Hyderabad, payback within 18 months holds only while orders stay above about ×0.90 of the base case (others at base): the margin is thin.
- Pune's finances are close to Hyderabad's, but it stays on Hold because its market evidence is incomplete. The simulation can't change that, by design.
- Contribution per order stays positive in every draw at default ranges; it turns negative only when the return rate passes about 63–66%.

## Financial-risk gate at its default setting

Default: payback within 18 months with probability ≥ 60%, switched off. Switched on with default assumptions (seed 2026):

| City | Rule-engine decision | P(payback ≤ 18) | Risk-adjusted decision |
| --- | --- | --- | --- |
| Hyderabad | Launch (validation) | 57.8% | **Hold**: 57.8% is below 60%. The original decision is shown next to it |
| Pune | Hold (evidence) | 43.3% | Hold |
| Kolkata | Hold | 8.3% | Hold |
| Delhi NCR, Mumbai, Bengaluru | Scale, Fix, Fix | n/a (no launch investment) | Unchanged |

Hyderabad's result is not a one-seed artefact: with seeds 1–5 its probability stays between 55% and 60% and the gate gives Hold each time (tested). The margin to the threshold (2.2 points) is about four sampling standard errors, but far smaller than plausible changes to the assumed ranges. That is the point of the "What drives the risk" section.

## Independent numerical verification

`ml/dashops_ml/reference_mc.py` re-implements the generator, the copula and the financial formulas from their definitions in Python (NumPy). It is used only by tests. `npm run export:risk-reference` writes the TypeScript engine's outputs for three scenarios (defaults; a stress test with 80% of maximum spreads and different correlations, seed 99; zero spread) to `data/verification/montecarlo_ts_reference.json`. A Vitest test fails if that file drifts from the engine, and `ml/tests/test_reference_mc.py` compares the two (27 tests).

| Check | Tolerance | Measured |
| --- | --- | --- |
| Generator (mulberry32) first outputs | Exact | Identical |
| First 12 normals | 1e-12 relative | Max difference 2.3e-16 |
| Zero spread vs deterministic engine, 6 cities | 1e-9 relative; payback equal | All match; cash differences 0 |
| Per draw, first 300 draws × 6 cities × 3 scenarios: payback month | Equal | 0 mismatches |
| Per draw: 36-month cash, contribution | 1e-9 relative | Max 4.2e-13 relative (stress scenario) |
| Probabilities and the cumulative curve | Within 1/n (one draw) | Identical |
| Means, quantiles, CVaR | 1e-9 relative | Max 1.4e-14 relative |

Why there are any differences: JavaScript and Python may differ by one unit in the last place in `log`, `sin`, `cos` and `exp`, which compounds slightly through 36 months of sums. Python rounds half to even, while JavaScript's `Math.round` rounds half up; the reference uses floor(x + 0.5) to match.

## Performance

Measured with `npm run bench:risk` (Node 22, this build machine, median of 5 runs):

| Step | Time |
| --- | --- |
| 10,000 correlated normals | 2.7 ms |
| Simulate and summarise one city (10,000 draws) | 40–60 ms |
| All six cities including sampling | about 420 ms |
| Full page report incl. sensitivity and break-evens, six cities (single run) | about 680 ms |

That is enough to make sliders stutter on the main thread, so the page runs the report in a Web Worker (`src/risk/risk.worker.ts`), debounced by 200 ms. Stale results are dropped and the page marks old figures as updating. Without Worker support it falls back to the main thread.

## Limitations

- Every range and correlation is an assumption. None is estimated from data.
- The base case uses DashOps' simulated operations and assumed costs.
- Fixed costs, launch investment, discount rate, COGS and other inputs are held at base values.
- The launch model ramps linearly and is flat after ramp-up; it has no seasonality, competition response or price changes.
- "No payback under these assumptions" is a statement about the model, not about the business.
