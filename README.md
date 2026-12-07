# DashOps

**Live app:** https://dashops-phi.vercel.app

DashOps is a decision-support tool I built for the Program Manager role at COYU Dash. It looks at six cities and answers one question for each: **Scale, Fix, Launch or Hold?**

- **Existing retail markets** (Delhi NCR, Mumbai, Bengaluru) are judged on operations and profit. Are KPIs on target? Is the city making money?
- **Expansion candidates** (Hyderabad, Pune, Kolkata) are judged in a fixed order: evidence quality, opportunity score, unit economics, then whether 60-minute delivery is feasible.

Every decision comes from documented rules applied to the data, and changes when the inputs change. "Launch" means a city is **eligible for launch validation**. It starts a 90-day plan whose day-15 go/no-go gate needs verified evidence before any market entry.

> **Independent portfolio project, not an official COYU assignment.** All operations data, city indicators and evidence profiles are simulated, and targets and thresholds are my illustrative assumptions. Public facts about COYU and competitors are linked to their sources (accessed 7 Dec 2026) and have not been confirmed by COYU.

## Dashboard preview

All figures shown are from the simulated scenario.

### Executive overview

<img width="2880" height="2212" alt="executive-overview" src="https://github.com/user-attachments/assets/ae691a92-f063-4cf2-b070-7a709ce23aa5" />


*Where should leadership focus this week? One view of every city's decision (Scale, Fix, Launch or Hold), network profit, open critical alerts and which candidate is ready for validation.*

### City expansion tracker

<img width="2880" height="1520" alt="city-expansion" src="https://github.com/user-attachments/assets/60aafba6-3362-4114-9752-173e8e73ef25" />


*Which city should we open next? Candidates are ranked on a weighted opportunity score, and each score is checked against how much reliable evidence supports it. A high score on weak evidence is held back, not launched.*

### Operations dashboard

<img width="2880" height="2130" alt="operations-dashboard" src="https://github.com/user-attachments/assets/a6e77b2f-8c1d-4787-93f9-b31be322d448" />


*What needs fixing in the cities we already run? Daily KPIs against target, with each breach turned into an alert that shows the likely cause, a suggested owner and the estimated monthly impact of fixing it.*

### Unit economics

<img width="2880" height="3592" alt="unit-economics" src="https://github.com/user-attachments/assets/837907d3-5abf-4e4c-a4a3-69b003786852" />

*Is a city worth fixing, and does fixing it beat launching somewhere new? Per-order and monthly profit under best, base and worst cases, the gain from each improvement lever, and a side-by-side of fixing Mumbai against launching Hyderabad over 12 and 36 months.*

### 90-day execution plan

<img width="2880" height="1900" alt="90-day-plan" src="https://github.com/user-attachments/assets/5b778c49-49c1-4ea6-99a1-d31496c6e4e1" />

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

## Project structure

```
src/data/       sourced.ts (public facts + links) · assumptions.ts · synthetic.ts (simulated data)
src/lib/        calculation engines: scoring, confidence, delivery, economics, ops, decisions, playbook
src/pages/      one file per page
src/test/       unit, reconciliation and regression tests
docs/           formulas, data dictionary, test cases, audit report, deployment and smoke test
e2e/            browser audit and production check scripts (Playwright)
```

## Documentation

- [Formulas](docs/FORMULAS.md): every calculation and why it works that way
- [Data dictionary](docs/DATA_DICTIONARY.md)
- [Test cases](docs/TEST_CASES.md) and [audit report](docs/AUDIT_REPORT.md)
- [Deployment](docs/DEPLOYMENT.md) and [smoke test checklist](docs/SMOKE_TEST.md)

## Limitations

- All operations data and city indicators are simulated. Verified evidence confidence is 0% for every candidate until real sources are added on the City expansion page.
- The simulated city profiles (rider counts, costs, volumes) were calibrated so the demo scenario is internally consistent and exercises every decision path. The six decisions show how the method works; they are not real-world recommendations for COYU.
- The app checks that a source link is well-formed, not that the page exists or supports the value.
- The "today" date is fixed at 7 Dec 2026 so the demo behaves the same on every visit.
- Saved changes live in one browser only. They are not shared between devices or people.
- Map tiles (OpenStreetMap) and the Inter font load from external services. If they are blocked, the map area stays blank and a system font is used. Everything else works.

---
Built by [Pratiksha Boro](https://github.com/Pratikshaboro25)
