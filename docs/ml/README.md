# Technical implementation

DashOps combines deterministic operating rules, financial simulation and real-data forecasting. The complete version is deployed at [DashOps](https://dashops-phi.vercel.app).

## Methodology

- **Demand forecasting:** real historical retail transaction data; seasonal naive, moving average, ETS and LightGBM compared on rolling-origin validation and an untouched test period. The LightGBM candidate is available for browser inference but is not promoted, because it failed the pre-registered uncertainty requirements. See [evaluation and model card](MODEL_CARD_demand.md) and [pre-registered methodology](PREREGISTRATION.md).
- **Financial risk:** seeded, correlated Monte Carlo simulations through the existing financial formulas, with independent Python parity checks. See [Monte Carlo methodology](MONTE_CARLO.md).
- **Data governance:** [dataset sources and licences](DATASETS.md), [EDA and cleaning](EDA.md), checksummed acquisition and raw files excluded from Git.
- **Decision governance:** model outputs may make decisions more cautious, but cannot bypass evidence or mandatory business checks. Application CI is separate from model promotion.
- **Inference architecture:** exported LightGBM trees evaluated in TypeScript, with Python parity, schema validation, input-range monitoring and safe fallback. Monitoring is per-input validation, not production drift monitoring.

## Repository structure

| Path | Purpose |
|---|---|
| `src/ml/` | Model guardrails, validation, fallback and monitoring |
| `src/risk/` | Monte Carlo engine and risk analysis |
| `src/forecast/` | Browser inference and rider simulation |
| `src/pages/` | Dashboard interfaces |
| `ml/dashops_ml/` | Dataset intake, training, evaluation, artifacts and SQL builder |
| `ml/datasets/`, `ml/schemas/` | Dataset registry, checksums and artifact schema |
| `sql/` | DuckDB schemas, views and analytical queries |
| `data/synthetic/` | Generated operational scenario data |
| `public/models/` | Model artifacts and dashboard data |
| `src/test/`, `ml/tests/`, `e2e/` | Automated tests and browser checks |
| `.github/workflows/` | CI and manual acquisition/model-promotion workflows |

## Reproducibility

Follow the [main README](../../README.md) to run the application and reproduce model training. Use the source documentation above to interpret results and limitations. Raw and derived datasets are not committed.
