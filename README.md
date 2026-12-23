# DashOps

**City Expansion & Operations Intelligence for Hyperlocal Fashion Commerce**

**Live Dashboard:** https://dashops-phi.vercel.app

I built DashOps to explore two business problems that interested me while learning about COYU Dash: how to improve operations in existing markets and how to identify the next city for expansion.

Having co-founded BulkEase and worked in e-commerce operations at LittleBox India, I wanted to understand how similar operational and expansion decisions could be approached at a larger scale.

DashOps evaluates six cities and recommends one of four actions: **Scale, Fix, Launch or Hold**.

- **Existing markets** (Delhi NCR, Mumbai and Bengaluru) are evaluated on operational performance and profitability.
- **Expansion candidates** (Hyderabad, Pune and Kolkata) are evaluated on evidence quality, market opportunity, unit economics and delivery feasibility.

The recommendations update as business assumptions change. A Launch recommendation indicates eligibility for further validation, not immediate market entry.

> All operating data is simulated. Publicly available market information is linked to its respective sources. This is an independent portfolio project, not a COYU assignment.

## AI/ML extension (branch `ai-ml-upgrade`)

Two additions sit on top of the rule engine. Neither can approve a launch or get past the evidence check: a model can only make a decision more cautious, and tests enforce this.

| Page | What it does | Method | Data |
| --- | --- | --- | --- |
| **Financial risk** | Probability that each city pays back its launch investment within 12/18/24/36 months, downside exposure, sensitivity and break-even analysis, optional risk gate | Monte Carlo simulation (10,000 seeded, correlated draws through the existing profit model), checked against an independent Python implementation | Assumptions on simulated data |
| **Demand forecast** | 14-day daily order forecasts with P10/P50/P90, model comparison, uncertainty checks, rider-staffing simulation, live in-browser inference | Seasonal naive, moving average, ETS and LightGBM quantile regression, rolling-origin backtests, pre-registered promotion rule | Real public data: [UCI Online Retail II](https://doi.org/10.24432/C5CG6D) (UK giftware, 2009–2011, CC BY 4.0), used as a proxy, never as COYU data |

**Results (held-out, reported as they came out)**
- Demand: LightGBM had the lowest error on the untouched test period (MASE 0.725 vs 0.896 for seasonal naive, 19% better), but its P90 covered only 82.9% of days against a pre-registered 85–95%, and on peak days demand beat P90 36% of the time. By the rule written before the data was opened, it was **not promoted**; seasonal naive stays in use.
- Financial risk (default assumptions): Hyderabad pays back within 18 months in 57.8% of draws (±0.5), Pune 43.3%, Kolkata 8.3%. Order volume is the assumption most strongly associated with the outcome.
- Rider simulation (proxy demand shape on simulated cities, Hyderabad): staffing the typed peak every open hour never runs short but plans about 8× the rider-hours of forecast-based plans. Forecast plans miss intraday peaks: LightGBM P90 staffing cuts shortfall rider-hours by 21% versus P50 for 12% more rider cost, and the better-calibrated ETS P90 cuts them by half for 33% more.

**Engineering:** 144 TypeScript tests, 102 Python tests (including leakage, reproducibility and model parity: the browser's tree evaluator matches LightGBM within 1e-9), browser checks on desktop and mobile, DuckDB analytics layer, dataset registry with licence and checksum checks, model artifacts with schema validation and safe fallback. Details: [docs/ml](docs/ml/README.md), [model card](docs/ml/MODEL_CARD_demand.md), [EDA](docs/ml/EDA.md), [Monte Carlo method](docs/ml/MONTE_CARLO.md).

```bash
npm ci && npm test && npm run build                      # app
pip install -r ml/requirements-dev.txt && cd ml && python -m pytest
python -m dashops_ml acquire online-retail-ii --record  # or --from-file <official zip>
python -m dashops_ml validate-online-retail && python -m dashops_ml build-warehouse && python -m dashops_ml train-demand
```

## Dashboard preview

All figures shown are from the simulated scenario.

### Executive overview

<img width="2880" height="2212" alt="executive-overview" src="https://github.com/user-attachments/assets/52ebb09f-1140-439c-adb7-0e6cb6eb37db" />


*Where should leadership focus this week? One view of every city's decision (Scale, Fix, Launch or Hold), network profit, open critical alerts and which candidate is ready for validation.*

### City expansion tracker

<img width="2880" height="1520" alt="city-expansion" src="https://github.com/user-attachments/assets/b2e1de30-aae9-4f01-bad4-c86305e7086f" />


*Which city should we open next? Candidates are ranked on a weighted opportunity score, and each score is checked against how much reliable evidence supports it. A high score on weak evidence is held back, not launched.*

### Operations dashboard

<img width="2880" height="2130" alt="operations-dashboard" src="https://github.com/user-attachments/assets/1de63114-51ea-4bfa-a836-76abe23717ea" />


*What needs fixing in the cities we already run? Daily KPIs against target, with each breach turned into an alert that shows the likely cause, a suggested owner and the estimated monthly impact of fixing it.*

### Unit economics

<img width="2880" height="3592" alt="unit-economics" src="https://github.com/user-attachments/assets/68f8ff31-af2e-4cdb-8478-e355a0e61e24" />


*Is a city worth fixing, and does fixing it beat launching somewhere new? Per-order and monthly profit under best, base and worst cases, the gain from each improvement lever, and a side-by-side of fixing Mumbai against launching Hyderabad over 12 and 36 months.*

### 90-day execution plan


<img width="2880" height="1900" alt="90-day-plan" src="https://github.com/user-attachments/assets/9432a8e1-573e-4255-823f-9f4b46625fa0" />


*How would a launch actually run? A validation-first plan with owners, dependencies and a day-15 go/no-go gate, so the company commits to a city only after the market has been tested.*

## What's in it

| Page | Purpose |
|---|---|
| Overview | Decision for every city, network profit, critical alerts, opportunity vs evidence chart |
| Market presence | Retail presence and 60-min Dash delivery, each with its own verification status and sources |
| City expansion | Weighted opportunity score, demo vs verified evidence confidence, risks, map |
| Operations | KPIs, fashion metrics (size availability, try-at-home conversion, returns vs exchanges, SLA), alerts with likely causes, estimated impact and an action tracker |
| Delivery feasibility | Whether a city can keep the 60-minute promise at peak, and the cost per delivery |
| Profitability | Unit economics, best/base/worst cases, break-even vs investment payback, fix-vs-launch comparison |
| Competitors | COYU Dash, Myntra M-Now, Snitch, NEWME Zip and Quickeee, from public sources |
| Decisions | The checks behind every decision and the order they're applied in |
| Launch playbook | A 90-day validation-first plan per candidate city, with owners, dependencies, risks and a go/no-go gate |
| Targets & data | KPI targets, thresholds, scenario presets and all sources |

The modules share one calculation model (`src/lib/model.ts`). For example, a slower rider speed raises the cost per delivery, which lowers profit, which can change a decision.

## Run it locally

Requires Node 20.19 or later.

```bash
npm install
npm run dev      # open http://localhost:5173
npm test         # 67 automated tests
npm run build    # production build in dist/
```

Inputs you change are saved in your browser (localStorage). "Reset all data" in the sidebar restores the original data.

## Documentation

- [Formulas](docs/FORMULAS.md): every calculation and why it works that way
- [Data dictionary](docs/DATA_DICTIONARY.md)
- [Test cases](docs/TEST_CASES.md) and [audit report](docs/AUDIT_REPORT.md)
- [Deployment](docs/DEPLOYMENT.md) and [smoke test checklist](docs/SMOKE_TEST.md)

## Limitations

- **Simulated data.** All operations data and city indicators are simulated, and the city profiles were calibrated so the scenario exercises every decision path. The six decisions show how the method works; they are not real recommendations for COYU. Verified evidence confidence stays at 0% until real sources are added.
- **Source checks.** The app checks that a source link is well-formed, not that the page supports the value.
- **Demo setup.** The date is fixed at 7 Dec 2026, and saved changes stay in one browser. The map and font load from external services; if those are blocked, the map is blank and everything else still works.

---
Built by [Pratiksha Boro](https://github.com/Pratikshaboro25)
