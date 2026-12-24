# Pre-registered evaluation standards

Written before any training (Phase 0, 2026-12-21). Changing anything here after training starts requires a dated amendment below that explains why; results are then reported under both the original and the amended standard.

General rules for every model:
- The test period or test seeds are not opened until the final evaluation, once.
- A model is promoted only if it beats the best baseline by the minimum improvement on the test set, passes leakage checks and meets its calibration or coverage requirement (`ml/dashops_ml/promotion.py`).
- Results that miss the bar are reported, not hidden; the baseline ships instead.
- Accuracy on DashOps' synthetic data is never reported as model performance.

## 1. Daily demand forecast

| Item | Standard |
| --- | --- |
| Dataset | Online Retail II (public proxy, CC BY 4.0) |
| Target | Daily count of non-cancelled invoices containing at least one product line |
| Prediction-time features | Lags and rolling statistics ending at least h days before the target date (h = horizon), day of week, month, UK public holidays (fixed calendar) |
| Periods | Train 2009-12-01 to 2011-06-30; validation (rolling origin, 14-day steps) 2011-07-01 to 2011-09-30; untouched test 2011-10-01 to 2011-12-09 |
| Horizon | 1 to 14 days ahead |
| Baselines | Seasonal naive (same weekday last week); 28-day trailing mean |
| Candidate | LightGBM with quantile objectives for P10, P50 and P90 |
| Primary metric | MASE (scaled by in-sample seasonal-naive error on the training period) |
| Secondary | WAPE; 80% interval coverage |
| Minimum improvement | MASE at least 10% lower than the better baseline |
| Calibration | 80% interval coverage between 75% and 85% on the test period |
| Leakage prevention | `temporal_split` with a 14-day gap; `assert_features_known_at_prediction_time` on every lag column |
| Business meaning of errors | Under-forecasting means too few riders and missed SLAs; over-forecasting means idle rider cost. Staffing uses P90, so P90 coverage matters more than point accuracy |
| Domain transfer | UK giftware with many wholesale buyers, 2009 to 2011. Shows the method works on real retail demand; says nothing about accuracy for Indian fashion |

## 2. Hourly peak demand for rider capacity

| Item | Standard |
| --- | --- |
| Dataset | Meituan INFORMS data if its licence is confirmed; otherwise LaDe (Apache-2.0) |
| Target | Orders per hour per region |
| Prediction-time features | Hour of week, lags of at least one week, region |
| Periods | Fixed after acquisition, before training, by this rule: first two-thirds of days train, next sixth validation, last sixth untouched test |
| Baseline | Hour-of-week mean from the training period |
| Candidate | LightGBM quantile regression at P90 |
| Primary metric | Pinball loss at P90 |
| Secondary | P90 coverage; riders planned vs riders a perfect forecast would need (through the existing formula) |
| Minimum improvement | Pinball loss at least 10% lower than the baseline |
| Calibration | P90 coverage between 85% and 95% |
| Business meaning | A miss above P90 is an hour with too few riders. The rider formula in `src/lib/delivery.ts` is not changed; only its input is forecast |
| Domain transfer | Meal or parcel delivery in China, not 60-minute fashion delivery |

## 3. KPI anomaly detection

| Item | Standard |
| --- | --- |
| Data | DashOps synthetic daily ops with injected anomalies (steps, drifts, spikes) of known size and date; separately, Online Retail II daily series |
| Target | Whether a city-day is inside an injected anomaly window |
| Seeds | Tuning seeds 1 to 50; untouched test seeds 51 to 100 |
| Baselines | The existing fixed KPI thresholds; a 28-day rolling z-score |
| Candidates | STL residual with robust z-score; Isolation Forest on the KPI vector |
| Primary metric | Event-level F1 (an anomaly counts as found if flagged within 3 days of its start) |
| Secondary | Median detection delay in days; false alerts per city-month |
| Minimum improvement | F1 at least 0.10 higher than the best baseline, with no more false alerts per city-month |
| Reporting rule | Injected-anomaly results and naturally occurring anomalies are reported separately. Online Retail II has no anomaly labels, so its flags are shown as examples, never as precision or recall |
| Leakage prevention | Detectors fitted only on data before each scored day |
| Business meaning | A missed drift is a slow SLA decline nobody acts on; a false alert costs a manager's time and erodes trust in alerts |

## 4. Order-level risk classifier (supports live inference)

Primary option, only if the fit dataset's licence is confirmed at source:

| Item | Standard |
| --- | --- |
| Dataset | RentTheRunway fit feedback |
| Target | Fit is not "fit" (small or large) |
| Allowed features | Item size, category, occasion, customer height, weight, body type, age; item and customer rates from earlier orders only |
| Forbidden features | Review text, review summary, rating, review date (all written after the outcome) |
| Split | By time on review date, with no customer in both train and test |

Fallback (licence already verified): **line-level cancellation risk on Online Retail II.**

| Item | Standard |
| --- | --- |
| Target | A product line is later cancelled: a C-invoice from the same customer for the same stock code within 60 days |
| Prediction-time features | Unit price, quantity, basket size, country, hour, weekday; the customer's and the product's cancellation rates computed only from invoices before this one |
| Excluded | Lines with no customer ID (the target can't be linked) |
| Periods | Train to 2011-06-30, validation 2011-07-01 to 2011-08-31, untouched test 2011-09-01 to 2011-10-09 (the last 60 days are dropped because their labels are incomplete) |
| Baselines | Base rate; logistic regression on price, quantity and country |
| Candidate | Gradient-boosted trees, then SHAP values for explanations |
| Primary metric | PR-AUC (positives are rare) |
| Secondary | Brier score; reliability plot; recall at a fixed review budget of 5% of lines |
| Minimum improvement | PR-AUC at least 10% higher than logistic regression |
| Calibration | Brier score no worse than logistic regression; reliability plot published |
| Business meaning | A false negative is a cancellation the team didn't prepare for; a false positive is a wasted check on a good order |
| Domain transfer | Wholesale giftware cancellations are not fashion returns. The UI must say "cancellation risk", never "return risk" |

## 5. Monte Carlo payback simulation

| Item | Standard |
| --- | --- |
| Method type | Statistical simulation, not ML |
| Inputs | Ranges for daily orders, AOV, return rate, delivery cost, CAC and ramp months, labelled as assumptions and editable |
| Draws | 10,000 per city, fixed seed |
| Reported | **Unconditional** probability of payback within the chosen month limit = draws that pay back in time ÷ all draws. Draws that never pay back within 36 months count as failures and are reported as their own share; no draw is excluded |
| Also | P10/P50/P90 payback month among draws that do pay back, labelled as conditional |
| Checks | At zero spread, every draw equals the deterministic base case; standard error √(p(1−p)/n) shown (at most 0.5 percentage points at n = 10,000) |
| Effect on decisions | Optional extra check that can only add a Hold |

Implemented in Phase 1 without deviation; also reports 12/18/24/36-month targets as later requested. Results and verification: [MONTE_CARLO.md](MONTE_CARLO.md).

## 6. Ops copilot (generative AI)

| Item | Standard |
| --- | --- |
| Eval set | About 50 questions written before the copilot is built, each with expected tool calls and the facts a correct answer must contain; at least 10 the tools can't answer |
| Metrics | Tool-call accuracy; groundedness (every number in an answer appears in a tool output); correct refusals on unanswerable questions |
| Thresholds | Groundedness at least 90%; correct refusals at least 90%; zero changes to inputs or decisions |

## Amendments

### Amendment 1 (2026-12-23): Phase 2 demand forecasting, written before any access to Online Retail II

Recorded before the dataset has been downloaded, opened or summarised in this project. It adds to §1 and does not change its periods, primary metric or margin.

**Demand definition.** Daily demand = number of distinct invoices on that calendar day that are not cancellations (invoice not starting with "C") and contain at least one product line (stock code starting with five digits) with positive quantity. Transaction lines are never counted as orders. Cancellation invoices are counted separately and never netted against demand. Days with no qualifying invoice are kept as zero.

**Who sees what.** Every modelling choice (features, hyperparameters, model selection) uses data up to 2011-09-30 only. Data-quality checks may read the whole file, but their findings may not inform modelling choices except to fix errors in the data. The test period 2011-10-01 to 2011-12-09 is scored once, after all choices are frozen.

**Models compared.**
1. Seasonal naive: the same weekday one week earlier (for horizon h > 7, the most recent same weekday before the cutoff).
2. Moving average: mean of the 28 days before the cutoff.
3. ETS: additive error, additive damped trend, additive weekly seasonality (statsmodels ExponentialSmoothing), refitted at each origin.
4. LightGBM: one direct model for all horizons with horizon as a feature. Features use only data up to the cutoff: lags at cutoff−0…−27 days, 7/14/28-day rolling mean and standard deviation ending at the cutoff, target-day weekday, day of month, month, week of year, UK bank-holiday flag (fixed calendar), days since the cutoff. Hyperparameters chosen once on the validation folds from a grid of at most 12 settings, with seed 2026.

**Backtesting.** Rolling origin over the validation period, cutoffs 2011-06-30, 07-14, 07-28, 08-11, 08-25, 09-08 (six folds), horizon 1–14 days, training on all data up to each cutoff. Final test: cutoffs every 14 days from 2011-09-30 through the test period, models refitted on data up to each cutoff, without changing any setting.

**Metrics.** MAE, RMSE, WAPE, MASE (scaled by seasonal-naive error on the training period), each overall, by horizon (1–7, 8–14) and on peak days. A peak day is one whose demand is at or above the 90th percentile of daily demand over the training period (to 2011-06-30). Also training and inference time.

**Selection and promotion.** The baseline is the better of seasonal naive and moving average on validation MASE. A model is promoted only if, on the untouched test period, its MASE is at least 10% lower than that baseline's, its leakage checks pass and its P90 interval meets the coverage rule below. If ETS and LightGBM both pass, the lower test MASE wins; ties within 2% go to ETS (simpler). If neither passes, the baseline is retained and the negative result reported.

**Probabilistic forecasts.** P50 and P90 from LightGBM quantile objectives and from ETS simulation. Quantile crossing is prevented by sorting the quantiles for each prediction, and every instance where sorting changed a value is counted and reported. Reported: pinball loss at 0.5 and 0.9, empirical coverage of P90 (target 85% to 95%) and of the P10–P90 interval (target 70% to 90%), mean interval width, a calibration table by nominal quantile, and the share of peak days where actual demand exceeded P90. These are prediction intervals for a future day's demand, not confidence intervals for a mean.

**Rider-capacity simulation** (labelled: UCI retail transactions are not Indian quick-commerce delivery data).
- The test-period forecast of daily demand is converted to hourly demand with the hour-of-day profile of the training period, then rescaled so the highest-demand training day equals the simulated city's typed peak orders per hour.
- Riders needed per hour come from the existing formula in src/lib/delivery.ts.
- Plans compared: fixed (the typed peak every hour), P50-based, P90-based.
- Measured against the realised (rescaled) test demand: hours short of riders, shortfall rider-hours, excess rider-hours, rider cost at the existing cost assumptions, share of peak hours covered.
- No result is described as validating rider productivity, delivery SLAs or COYU demand.

**LaDe.** Considered only if its prediction target (parcel pickups per courier region) can be mapped to hourly order demand without inventing data. Otherwise not used.
