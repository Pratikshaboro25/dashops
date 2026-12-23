# Model card: demand-forecast v1.0.0

| Field | Value |
| --- | --- |
| Method type | ml (LightGBM quantile regression); compared with seasonal naive, 28-day moving average and ETS |
| Status | **Not promoted.** Seasonal naive is the forecast in use |
| Artifact | `public/models/demand-forecast/1.0.0/` (artifact.json, model.json with trees, dashboard.json) |
| Evaluation report | `ml/reports/demand-forecast/1.0.0/evaluation.json` |
| Pre-registration | `docs/ml/PREREGISTRATION.md` §1 and Amendment 1 (written before the data was opened) |
| Seed | 2026; LightGBM deterministic, single thread. Retraining reproduces model.json byte for byte |

## What it predicts
Daily orders (distinct non-cancelled product invoices) 1–14 days ahead, as P10, P50 and P90, for UCI Online Retail II.

## What it may not decide
It cannot change any DashOps decision, approve a launch, bypass the evidence gate or replace typed delivery inputs. It isn't promoted, so the app's decision paths reject it (`validateArtifact` → "not promoted"). The live demonstration panel runs it with a visible "candidate, not promoted" label.

## Data
| Dataset | Label | Licence | SHA-256 | Period |
| --- | --- | --- | --- | --- |
| Online Retail II (UCI) | public proxy | CC BY 4.0 | 572e3627…7bfb | 2009-12-01 to 2011-12-09 |

Splits: training data grows up to each cutoff. Validation uses six rolling origins (cutoffs 2011-06-30 to 09-08, 14 days ahead each) for all choices. The untouched test period (2011-10-01 to 12-09) uses five origins and was scored once.

## Features (all known at the cutoff)
Daily demand lags 0–27, rolling mean and standard deviation over 7/14/28 days, the same weekday's latest value, horizon, and the target day's weekday, day of month, month, ISO week and UK bank-holiday flag (fixed calendar). Tests check that changing data after the cutoff never changes the features, and that no training target falls after the cutoff.

## Settings
Chosen on validation MASE from 7 settings: num_leaves 15, learning_rate 0.06, 300 rounds, min_data_in_leaf 20. Quantile objective at 0.1, 0.5 and 0.9. Forecasts are clipped at 0 (2 test forecasts affected) and quantiles sorted (5 test forecasts affected).

## Results on the untouched test period (70 days)
| Model | MAE | RMSE | WAPE | MASE | Peak-day MAE (33 days) |
| --- | --- | --- | --- | --- | --- |
| Seasonal naive (baseline) | 14.74 | 20.63 | 17.8% | 0.896 | 19.3 |
| 28-day moving average | 36.52 | 42.25 | 44.1% | 2.220 | 38.3 |
| ETS | 16.84 | 20.95 | 20.3% | 1.024 | 16.9 |
| LightGBM P50 | **11.92** | **17.41** | **14.4%** | **0.725** | **13.4** |

| Uncertainty (test) | P90 coverage (needed 85–95%) | P10–P90 coverage | Mean width | Peak days above P90 | Pinball P90 |
| --- | --- | --- | --- | --- | --- |
| LightGBM | 82.9% | 68.6% | 26.7 | 36% | 3.81 |
| ETS | 94.3% | 82.9% | 57.9 | 12% | 3.32 |

## Promotion decision
LightGBM improved MASE by 19.1% over the baseline (needed ≥ 10%) but failed the P90 coverage requirement, so it is **not promoted**. ETS was worse than the baseline. Seasonal naive stays in use. No setting was changed after the test was scored.

## Known failure modes
- P90 is too low in the November peak: actual demand exceeded P90 on 36% of peak days.
- With 70 test days, coverage has about ±4 points of sampling noise; 82.9% is close to the bar, but the rule is the rule.
- One peak season in the test period.

## Monitoring and fallback
The artifact records each feature's training min–max. The browser flags missing, invalid (NaN, infinite) and out-of-range inputs. If model files are missing, unreadable, invalid, stale or unpromoted, the app shows a labelled fallback and keeps using typed inputs.

## Domain limits
UK giftware with many wholesale buyers, 2009–2011, closed on Saturdays. Nothing here describes COYU, fashion or Indian quick commerce. The rider-planning section is a simulation that borrows this demand shape.

## Reproduce
```bash
pip install -r ml/requirements-dev.txt
cd ml
python -m dashops_ml acquire online-retail-ii --from-file <official zip> --record   # or without --from-file where the host is reachable
python -m dashops_ml validate-online-retail
python -m dashops_ml build-warehouse
python -m dashops_ml train-demand          # about 2 minutes; writes the artifacts above
cd .. && npx vitest run src/test/forecast.test.ts   # browser model parity with LightGBM
```
