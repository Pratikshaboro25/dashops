# DashOps

**Predictive Commerce & Operations Intelligence**

DashOps is an independent, end-to-end decision-support platform for hyperlocal fashion commerce. It combines product strategy, operational analytics, financial modelling and machine learning to answer three questions:

- Which markets should scale, improve operations or remain on hold?
- How do demand uncertainty and unit economics affect expansion viability?
- How much delivery capacity should be planned, and what is the cost of under- or over-staffing?

The platform models six Indian cities and produces **Scale / Fix / Launch / Hold** recommendations through transparent decision rules. Launch means eligibility for validation, not permission to enter a market.

**Version:** Full AI/ML implementation on `ai-ml-upgrade`. [Production dashboard (original version)](https://dashops-phi.vercel.app) · [CI run](https://github.com/Pratikshaboro25/dashops/actions/runs/51266967717)

The production site has not yet been updated with the predictive modules.

## Project at a glance

| Area | Implementation |
|---|---|
| Product intelligence | City opportunity scoring, evidence-confidence gates, action tracking and a 90-day launch playbook |
| Financial risk | 10,000 seeded Monte Carlo draws per city, payback probabilities, downside exposure and sensitivity |
| Data engineering | 1,067,371 public retail transaction records ingested into DuckDB, 11 analytical SQL queries |
| Machine learning | LightGBM quantile regression, seasonal-naive, moving-average and ETS benchmarks |
| Evaluation | Six rolling-origin validation folds, untouched 70-day test period, leakage and calibration checks |
| Inference | Trained tree models evaluated interactively in the browser; Python–TypeScript prediction parity within 1e-9 |
| Engineering | 144 TypeScript tests, 102 Python tests and 54 browser checks reported by the local development suite |

## Platform modules

| Module | Decision supported |
|---|---|
| Executive overview | Prioritise cities, operational alerts and validation opportunities |
| City expansion | Compare market opportunity against evidence quality |
| Operations | Track SLA, returns, availability, conversion and unit-level KPIs |
| Delivery feasibility | Estimate peak capacity and delivery costs |
| Profitability | Evaluate contribution margin, break-even, payback and scenario trade-offs |
| Financial risk | Understand probabilistic outcomes rather than relying on one base case |
| Demand forecast | Compare forecasts, uncertainty and staffing strategies |
| Market and competitor research | Review publicly sourced market evidence |
| Decision engine | Explain recommendations and blocking conditions |
| Launch playbook | Organise the 90-day validation plan and day-15 go/no-go checkpoint |
| Targets and data | Manage assumptions, thresholds and scenario presets |

## Machine learning results

The forecasting target is daily distinct non-cancelled invoices with at least one positive-quantity product line. The evaluation uses real historical UK giftware retail transactions from [UCI Online Retail II](https://doi.org/10.24432/C5CG6D), licensed CC BY 4.0.

### Held-out evaluation (Oct–Dec 2011)

| Model | MAE | RMSE | WAPE | MASE |
|---|---:|---:|---:|---:|
| Seasonal naive (selected baseline) | 14.74 | 20.63 | 17.8% | 0.896 |
| 28-day moving average | 36.52 | 42.25 | 44.1% | 2.220 |
| ETS | 16.84 | 20.95 | 20.3% | 1.024 |
| LightGBM P50 (candidate) | **11.92** | **17.41** | **14.4%** | **0.725** |

LightGBM reduced held-out MASE by **19.1%** relative to the seasonal-naive baseline. However, P90 coverage was 82.9%, below the pre-registered 85–95% target, and 36% of peak days exceeded the P90 forecast. Therefore, the model was **not promoted**. Seasonal naive remains the selected forecast; the trained candidate is available for interactive inference and comparison.

This is a deliberate model governance decision: predictive accuracy alone is not sufficient for capacity planning.

## Financial and operational modelling

- **Monte Carlo:** correlated draws, explicit assumption distributions, unconditional payback probabilities, sampling error and downside analysis.
- **Risk gate:** optional and disabled by default; it can add a Hold, but cannot bypass missing evidence or approve market entry.
- **Staffing simulation:** in the Hyderabad scenario, switching from LightGBM P50 to P90 staffing reduced simulated shortfall rider-hours by 21% for 12% more staffing cost. This is a proxy-data simulation, not a realised operational improvement.
- **Sensitivity:** order volume is the strongest individual association with the modelled financial outcome. Association is not causation.

## Architecture

```mermaid
flowchart TD
    A[Public retail dataset] --> B[Validation and DuckDB]
    B --> C[Time-series features]
    C --> D[Forecast training and backtesting]
    D --> E[Calibration and model promotion gate]
    E --> F[Versioned model artifacts]
    F --> G[Browser inference and capacity simulation]
    H[City operating assumptions] --> I[Unit economics and Monte Carlo]
    G --> J[Evidence-gated decision engine]
    I --> J
    J --> K[Interactive dashboard]
```

**Stack:** React, TypeScript, Vite, Python, DuckDB, SQL, LightGBM, Vitest, pytest and GitHub Actions.

## Data provenance and limitations

- Real public data supports forecasting evaluation, not city-level operating claims. The UK giftware data is a historical proxy, not Indian quick-commerce or fashion demand.
- City operations, costs, financial outcomes and staffing scenarios are simulated or assumption-driven.
- Forecast uncertainty and Monte Carlo sampling error do not measure all real-world business uncertainty.
- Model signals cannot override mandatory evidence and business constraints.
- No private company data or actual business performance is claimed.
- Raw data is excluded from Git; acquisition, checksums and validation are documented.

## Run locally

Requires Node.js 22 for the documented CI environment and a Python version matching `.python-version`.

```bash
npm ci
npm run dev
npm run lint
npm run typecheck
npm test
npm run build
```

### Reproduce the ML pipeline

```bash
pip install -r ml/requirements-dev.txt
cd ml
python -m pytest
python -m dashops_ml acquire online-retail-ii --record
python -m dashops_ml validate-online-retail
python -m dashops_ml build-warehouse
python -m dashops_ml train-demand
```

Use `--from-file <official-zip>` for manual dataset acquisition if the original host is unavailable.

## Technical documentation

- [ML overview](docs/ml/README.md)
- [Data quality and EDA](docs/ml/EDA.md)
- [Dataset registry](docs/ml/DATASETS.md)
- [Forecast model card](docs/ml/MODEL_CARD_demand.md)
- [Pre-registered evaluation methodology](docs/ml/PREREGISTRATION.md)
- [Monte Carlo methodology](docs/ml/MONTE_CARLO.md)
- [Test ledger](docs/ml/TEST_LEDGER.md)
- [Financial formulas](docs/FORMULAS.md)
- [Data dictionary](docs/DATA_DICTIONARY.md)

## Author

Built by [Pratiksha Boro](https://github.com/Pratikshaboro25).
