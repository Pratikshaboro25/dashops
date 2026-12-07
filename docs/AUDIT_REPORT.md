# DashOps pre-submission audit

Audit date: 7 Dec 2026, updated the same evening after an independent code review (round 2, §4b). Tested build: production bundle served with `vite preview`, driven by Chromium (Google Chrome) through Playwright. Results below are from runs I actually completed. Anything not run is marked as untested.

## 1. Summary

| Check | Result |
|---|---|
| Unit, integration, reconciliation and regression tests (Vitest) | **67 / 67 passed** (46 + 21 new regression tests) |
| TypeScript (app and config) | **0 errors** |
| Production build | **Passes**; largest JS chunk 399 kB (114 kB gzipped) |
| Lint (oxlint) | 0 errors, 2 non-functional warnings (see §6) |
| Browser audit (`e2e/audit_e2e.py`) | **121 / 121 passed** on the final run (round 2 found 2 layout failures, fixed; round 3 added 5 checks for display fixes; see §4c). Log: `docs/browser_audit_log.txt` |
| Browser console / page errors | **None** (only blocked font and map-tile requests from the test sandbox) |
| Source links | **8 / 8 retrievable**, content matches the claims after corrections (§5) |

## 2. Requirements against the 7-page brief

✅ done and tested · ◐ partly done · ✗ not done

| Section | Requirement | Status | Evidence |
|---|---|---|---|
| 01–02 | One decision per city (Scale / Fix / Launch / Hold), recommends actions, AI not central | ✅ | Decisions page; no AI used |
| 03 | Existing vs candidate split driven by retail presence | ✅ | Browser: Pune → Yes reclassifies it everywhere |
| 03 | Retail and 60-min delivery tracked separately | ✅ | 5 separate fields per city |
| 03 | Tracker fields: retail, standard, 60-min, try-at-home, status, source link, verification date | ✅ | "Last checked" date added in this audit |
| 03 | Retail markets vs confirmed Dash markets | ✅ | Separate Dash verification status; "confirmed live" only when Yes + Verified (round 2) |
| 03 | Operations "reads the Dash field" | ◐ | Operations states each city's Dash status and labels SLA figures as simulated; the field does not switch data on or off |
| 04 | Adjustable weights totalling 100%, normalized 0–100, reverse scoring | ✅ | Unit tests + slider test |
| 04 | Dynamic ranking, comparison chart, explanations | ✅ | Ranking changes with weights (browser + unit) |
| 04 | Map | ◐ | Map renders; tiles were blocked in the test sandbox, so the visible map was not verified |
| 04 | Risk assessment | ✅ | "Risks" column added in this audit |
| 04 | Competitive intensity uses competitor data | ◐ | Sourced competitor signals are shown next to each city; the score value itself is still an input |
| 04 | Evidence confidence score with gaps | ✅ | Demo and verified confidence separated; links, dates and status validated before verified credit (round 2) |
| 05 | City, location and date filters | ◐ | Works; date filter is preset ranges (7–90 days), not a custom from–to |
| 05 | Volume, revenue, inventory, delivery capacity, satisfaction, contribution margin, trends | ✅ | Delivery capacity column added in this audit |
| 05 | Core KPIs + 7 fashion metrics | ✅ | All shown with targets |
| 05 | Alert → root cause → action with owner, priority, deadline | ✅ | Browser: 6 alerts assigned, edited, persisted |
| 06 | 60-min delivery model: radius, riders, packing, cost, bottleneck | ✅ | Unit tests incl. edge cases; rider utilization added (round 2) |
| 06 | Feeds operations, profitability and playbook | ✅ | Reconciliation test; browser: faster Mumbai riders −₹20.8 L → −₹18.3 L |
| 07 | Inputs incl. COGS, CAC per customer, return/exchange cost, recoverable stock | ✅ | Hand-calculated unit tests |
| 07 | Operating break-even vs investment payback kept separate | ✅ | Unit tests |
| 07 | Optimize-existing and launch-new modes + comparison | ✅ | Comparison includes implementation cost and ramp (round 2) |
| 07 | Best / base / worst scenarios | ✅ | Test: best > base > worst for all 6 cities |
| 08 | Competitor dashboard with sources, dates, staleness flags | ✅ | Browser |
| 09 | Rule-based decisions, documented precedence, not hard-coded | ✅ | 7 sensitivity tests change decisions |
| 09 | Launch = eligibility for validation | ✅ | Reworded in this audit (§4) |
| 10 | Playbook: owners, deadlines, dependencies, progress, risk register, readiness, go/no-go | ✅ | Separate per city, saved after refresh (round 2); gate needs verified evidence |
| 11 | Stack, no paid API, data layers separate, CSV export, scenario comparison, local persistence | ✅ | 14 exports checked for consistent columns |
| 12 | Deployed app | ✗ | Ready to deploy; needs your Vercel account |
| 12 | GitHub source | ✗ | Not pushed; needs your account |
| 12 | README, data dictionary, formula docs, test cases, deployment instructions | ✅ | `README.md`, `docs/` |
| 12 | Five-slide strategy deck, two-minute demo | ✗ | Outside the app; not made |
| 13 | Source links accessible | ✅ | §5 |

Success criteria (brief §12): all five can be done in the app. The browser audit runs each one: classify cities, diagnose and assign an action, compare fix vs launch, identify and explain the eligible city, see a decision with its checks.

## 3. Tests

### Automated: 46 tests, all passing

- **Engines (32):** scoring, confidence, delivery, economics, KPI bands, decision precedence, playbook, integrated model.
- **Reconciliation (7):**
  - synced orders = delivered orders
  - profitability contribution = operations-view contribution for the same 30 days, within 1%
  - profitability uses the delivery model's cost
  - base scenario = raw inputs, and best > base > worst
  - decision engine and profitability agree on the profit sign
  - return-rate alert impact = profit change at target
  - delivery alerts are costed only when there is a rider gap
- **Sensitivity (7):**
  - seed decisions
  - confidence bar 65% → Pune eligible
  - score bar 90 → no eligible city
  - ₹12 Cr investment → Hyderabad Hold on payback
  - slow riders → Hyderabad Hold on delivery
  - Mumbai leaves Fix when costs and return thresholds change
  - cost-only weights → Kolkata ranks first

### Browser audit: 96 checks, all passing

| Area | Checks |
|---|---|
| Navigation (10 sidebar links, unknown route, 4 overview links) | 15 |
| Overview (scatter labels, eligibility wording, quantified upside) | 3 |
| Market presence (30 dropdowns, edits, date, reclassification across all pages, export, links) | 8 |
| Expansion (sliders, 101% warning, ranking change, reset, evidence edit, indicator edit, risks, export, map) | 10 |
| Operations (filters, alerts, impact, assign ×6, overdue, exports, remove, reassign) | 12 |
| Persistence after refresh (actions, status, owner, due date, Done, filter, playbook status) | 7 |
| Delivery (all cities, bottleneck, time budget, zero speed, reset, export) + cross-module profit | 7 |
| Profitability (6 exports, override, fixed costs, no break-even, sync, levers, selectors, clamp) | 13 |
| Competitors, Decisions (exports, staleness, eligibility wording) | 4 |
| Settings (thresholds change decisions, KPI warning, reset, scenarios, sources) | 6 |
| Playbook (dependencies, readiness, gate, risk, overdue, preview, export) | 7 |
| Reset all | 1 |
| Responsive (no page-level horizontal overflow at 390, 768, 1024 px) | 3 |

Not tested: Safari, Firefox and real phones (Chromium only); the slider dragged with a mouse (tested with the keyboard); the printed or exported look of the app.

## 4. Bugs found and fixed

| # | Bug | Effect | Fix |
|---|---|---|---|
| 1 | Profitability counted orders *placed* (incl. cancelled/failed) as revenue-earning | Profit overstated ~2.5%. Mumbai −₹19.0 L → −₹20.8 L/month; network ₹1.32 → ₹1.23 Cr/month. Decisions unchanged | Sync uses delivered orders; field renamed "Daily delivered orders"; reconciliation test added |
| 2 | Operations defaulted to 30 days, decisions used 14 | Same alert showed as Warning on Operations but Critical on Decisions | Default = decision window (14); window stated on the page |
| 3 | Alert logic duplicated in two places | Operations page and decisions could drift apart | One shared `cityAlerts` function |
| 4 | "Override" button inside a `<label>` | Screen readers announced it as "Delivery cost ₹ from model: 89"; invalid HTML | Row rendered as a `div` |
| 5 | Wide tables pushed the page sideways (Expansion +279 px at 390 px; Settings +43 px; Expansion +221 px at 1024 px) | Horizontal page scroll on mobile and tablet | Grid items can shrink; tables scroll inside their cards |
| 6 | Scatter labels wrapped onto three lines; Hyderabad's label clipped; tooltip had no city name; no y-axis title | Hard to read | Single-line labels with score and confidence, named tooltip, axis title |
| 7 | Number fields snapped back when cleared mid-typing | Couldn't retype a value cleanly | Field keeps the typed text while focused |
| 8 | Breached KPI shown as "15.0%" against "≤ 15%" | Looked like a false alert | Extra decimal when rounding hides a breach |
| 9 | Saved filter or editor city could point at a reclassified city | Empty or mismatched views | Falls back to valid choices |
| 10 | Mobile per-order chart labels overlapped | Unreadable on phones | Angled labels |
| 11 | Launch read as a market-entry recommendation | Overstated the recommendation | "Launch · validate" badge; text says eligible for validation, entry decided at the day-15 gate |
| 12 | Data shape changed | Old saved browser data could break | Storage version bump resets saved state once |

**Research corrections from the link check:**
- **Delhi NCR 60-minute delivery:** the App Store listing reports 60-minute delivery in Delhi-NCR, so Delhi is now "Yes (Reported)". Earlier text said it was unconfirmed everywhere.
- **Myntra M-Now** is described as *two-hour* delivery in the June 2025 report.
- **Publication dates added:** Apparel Resources (27 Nov 2024), Inc42 (20 Jun 2025), Outlook Business (29 Oct 2025), afaqs (27 May 2025).
- **India Retailing** shows no date on the page; the date comes from its URL.

**Requested additions in this audit:**
- City labels on the scatter plot
- Estimated monthly impact on alerts, the action tracker and the Overview (only where the data supports it)
- Risk column on the expansion ranking
- Delivery capacity column in Operations
- Last-checked dates in the presence tracker
- Clearer data-layer labels on the Overview, Expansion weights, Operations targets, Delivery, Profitability and Playbook pages

## 4b. Round 2: independent review corrections

All six are implemented, each has regression tests, and all pass.

| # | Issue | Fix | Unit tests | Browser checks |
|---|---|---|---|---|
| 1 | Simulated evidence was scored like verified evidence | Two scores everywhere: **demo** (simulated counted, labelled) and **verified** (credit only if not simulated, not an assumption, valid http(s) link, valid non-future date). The Launch rule's basis is a setting (default demo). The day-15 entry gate always uses verified. Seed data: verified = 0% for every candidate | 6 | 9 |
| 2 | Delivery assumed riders are busy 100% of the time | Rider utilization input (default 80%). Riders needed ÷u, capacity ×u, cost ÷u, applied consistently and flowing into profitability. Out-of-range values fail safely | 4 | 1 |
| 3 | Fix-vs-launch assumed improvements are free and immediate | One-time implementation cost (default ₹25 L) and months to full effect (default 4), with a linear ramp. Shows net position at 12 and 36 months and the fix's payback month | 3 | 1 |
| 4 | Scenario delivery multiplier was ignored when delivery cost was overridden manually | Multiplier now applies to the override too | 2 | — (unit-tested only) |
| 5 | Existing retail markets could be read as live Dash markets | Separate Dash verification status; four states (confirmed live / reported / claimed / not confirmed). Track renamed "Existing retail". Overview, Operations and Decisions show confirmed Dash counts | 3 | 6 |
| 6 | One playbook was shared by all candidate cities | Tasks, risks, start date and gate progress stored per city; a fresh template copy is created on first edit | 3 | 3 |

**Side effects, stated openly:**
- **Delivery cost:** at 80% utilization, cost per delivery rises 25% (Delhi ₹72 → ₹90). Base-case monthly profit falls: Delhi ₹82.9 L → ₹79.4 L, Mumbai −₹20.8 L → −₹22.6 L, Bengaluru ₹60.6 L → ₹57.1 L, and network ₹1.23 Cr → ₹1.14 Cr.
- **Rider counts (scenario calibration):** at 80% utilization, Delhi's simulated rider count no longer matched its simulated on-time and SLA figures, which are strong. I raised the *simulated* riders at peak so the demo scenario stays internally consistent: Delhi 48 → 58, Bengaluru 38 → 46, Kolkata 18 → 22. Bengaluru still has a rider gap (needs 56). This is calibration of made-up inputs, not evidence: it says nothing about real rider numbers in any city, and the decisions staying the same does not show they are correct in reality.
- **Decisions (on the calibrated demo scenario):** all six stayed the same (Delhi Scale, Mumbai Fix, Bengaluru Fix, Hyderabad Launch on demo evidence, Pune Hold, Kolkata Hold). Hyderabad's payback moved from month 14 to month 15.
- **Saved browser data:** the storage version moved to 3, so data saved under an earlier version is replaced with the seed data once.
- **Code I didn't write:** while starting fix #1, I found `confidence.ts` and `assumptions.ts` had been changed outside my edits (at 23:24) with a partial version of it: evidence status, URL and date checks, and a `confidenceBasis` setting. I reviewed it, kept it, and built the rest of fix #1 on top.

**Round 2 bugs found by the browser tests and fixed:** the new evidence-basis dropdown made the Settings page scroll sideways at 390 px (+30 px) and 1024 px (+12 px). Fixed with shorter option labels and wrapping rows. City notes in the presence table were squeezed into a narrow column; they now have a fixed width.

## 4c. Round 3: live smoke test and display fixes (8 Dec 2026)

**Live smoke test** of https://dashops-phi.vercel.app, run in the Claude desktop app's built-in browser (Chromium):

- The live site serves the same build as the release package (identical asset file names).
- All 10 pages load, and charts render.
- The map shows all 6 markers, and its tiles loaded (6 of 6). This had not been possible to check before deployment.
- The Inter font loaded.
- Faster Mumbai riders raised Mumbai's profit from −₹22.6 L to −₹19.4 L a month.
- A scenario preset change altered the worst case.
- Switching the Launch rule to verified evidence moved Hyderabad to Hold.
- An assigned action, its status and the evidence setting all survived a real page reload.
- At a 375 px mobile viewport, all 10 pages had no sideways scroll, and the top navigation showed 10 links.

The GitHub repo had 17 root items and one commit, with no `node_modules` or `dist`.

**Not tested live:**
- a real phone or Safari (only an emulated mobile viewport)
- CSV downloads on the live site (tested on the production build locally)

**Display bugs found while capturing screenshots for the deck, and fixed:**

| Bug | Where | Fix | Regression check |
|---|---|---|---|
| The "Launch · validate" badge overlapped the next city's name at 1280–1536 px | Overview decisions strip | Badge wraps below the name when space is short | Badge bounds checked at 1280, 1360 and 1536 px. Confirmed to fail on the old build and pass on the new one |
| Bengaluru's rider-gap cost counted twice (₹3.6 L instead of ₹1.8 L), because two alerts share one cause | Overview "Critical alerts" card | Capacity cost counted once per city | Checks the card shows ₹1.8 L |
| Mumbai satisfaction 4.4996 displayed as "4.500 vs ≥ 4.5", which looks like it meets the target | Operations alerts | Shows "just under 4.50" when rounding would hide a breach | Checks "4.500" never appears |

After the fixes: 67 / 67 unit tests, 0 type errors, the build passes, and the browser audit passed 121 / 121. Decisions are unchanged.

## 5. Source links

All 8 were retrieved with a web-fetch tool, and the stated claims were found on each page. Some came back as cached copies dated 15 Oct – 1 Dec 2026, so live availability today was not confirmed in a browser.

| Source | Loads | Notes |
|---|---|---|
| COYU App Store listing | ✅ | Stores in 4 cities; 60-min delivery in Delhi-NCR; at-home trials |
| Apparel Resources (27 Nov 2024) | ✅ | First store at Ambience Mall; 90-min delivery and in-home trials in Delhi/NCR; Lyskraft |
| DFU Publications (21 Feb 2025) | ✅ | Gurugram flagship opening 22 Feb 2025 |
| India Retailing (2025-03-05 per URL) | ✅ | 50+ labels; no date shown on page |
| Inc42 (20 Jun 2025) | ✅ | 40+ dark stores, ~25,000 products, two-hour M-Now |
| Outlook Business (29 Oct 2025) | ✅ | Snitch 60-min pilot, stores as hubs, Phase 2 cities |
| afaqs (27 May 2025) | ✅ | NEWME Zip 60-min Bengaluru, 90-min Delhi-NCR pilot |
| The Wire / PTI (2 Sep 2026) | ✅ | Quickeee 60-min, Mumbai only |

## 6. Remaining limitations

- **Simulated data:** all operations data, city indicators and evidence profiles are simulated (labelled throughout). Verified confidence is 0% until real sources are added. The default Launch rule runs on demo evidence and says so.
- **Link checks:** the app checks a source link's format only. It does not check that the page loads or supports the value.
- **Defaults are assumptions:** rider utilization (80%), implementation cost (₹25 L) and months to full effect (4). The implementation inputs are not saved after a refresh, just like the lever inputs.
- **Override multiplier:** scenario delivery multipliers on a manual override are covered by unit tests only, not a browser check.
- **Fixed date:** the app treats today as 7 Dec 2026 so the demo is repeatable; it has no live clock.
- **Date filter:** preset ranges only; no custom from–to.
- **Size availability:** a single snapshot, not filtered by date.
- **Impact estimates:**
  - Delivery alerts show only the *cost* to close a rider gap (assuming 4 peak hours a day), not the revenue benefit.
  - Satisfaction, inventory and size alerts are not quantified.
- **Fix-vs-launch comparison:** the implementation cost (default ₹25 L) and months to full effect (default 4, linear ramp) are illustrative assumptions you set. The comparison does not model execution risk or the chance that a fix only partly succeeds.
- **Saved data:** stored in the browser only, not shared between devices or people.
- **Lint warnings (no user impact):**
  - a chart colour constant lives in a component file, which affects development hot-reload only
  - one memoised value the React Compiler can't optimise; the app doesn't use the compiler

## 7. Not fully functional

- **Map tiles:** not visually verified, because OpenStreetMap was blocked in the test environment. Check after deploying.
- **Dash field:** recorded, verified separately and shown on every relevant page, but it does not change which data the operations view uses. All operations data is simulated either way.
- **Competitive intensity:** competitor signals are shown but don't set the score value automatically.

## 8. Deployment readiness

**Feature scope is frozen.** **Ready to deploy, not yet deployed.**

Pre-deployment checks (8 Dec 2026), run on a fresh copy containing only the 60 files git commits:

- `npm ci`: 0 vulnerabilities
- `npm test`: 67 passed
- `npm run build`: passes; 1.2 MB in total, split per page
- Served as plain static files with no special routing, as Vercel serves it:
  - the browser audit passed 116 / 116
  - `e2e/production_check.py` passed 18 / 18 (the first run's single failure was a bug in the check script; see below)

The production check covers:

- direct links and reloads for every page
- charts on every chart page
- the map with all 6 markers
- settings persisting after a reload, while a new visitor gets the original data
- the app working with localStorage blocked
- the app working with fonts and map tiles blocked
- no sideways scrolling on mobile

The map check first failed because the script tested the wrong value. A corrected check confirmed the map renders with 6 markers.

Repository hygiene:

- No credentials, API keys, tokens, env files or local paths found.
- The lockfile resolves only from the public npm registry.
- An unused component (`tabs.tsx`) and its dependency were removed.
- `package.json` now states Node ≥ 20.19.

Still to do: push to GitHub, deploy on Vercel (`docs/DEPLOYMENT.md`), and run `docs/SMOKE_TEST.md` on the live link. That covers real map tiles, Safari or Firefox, and a real phone, none of which were tested yet.
