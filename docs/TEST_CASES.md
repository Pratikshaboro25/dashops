# Test cases

## Automated (`npm test`, 67 tests)

| Area | What is checked |
|---|---|
| Scoring | Normalization, clamping, reverse scoring, 0 and 100 at the extremes, no score when weights ≠ 100%, ranking changes with weights |
| Confidence | Date parsing, recency decay, 100% for recent official data, 0% for assumptions only |
| Delivery | Last-mile budget, radius, round trip and riders against a hand calculation; safe failure when stages exceed the SLA or speed is 0 |
| Economics | Per-order and monthly figures against a hand calculation; break-even rounding; no break-even when C1 ≤ 0; delivery override; operating break-even vs payback; no payback case; scenario direction and caps; levers |
| KPI status | Warning and critical bands for higher-is-better and lower-is-better KPIs |
| Decisions | Precedence for existing and candidate cities |
| Playbook | No dependency conflicts in the template; readiness formula |
| Integration | Seed data gives Delhi Scale, Hyderabad Launch; decisions change when thresholds or delivery inputs change; a city with no operations data is reclassified safely |
| Reconciliation (`reconciliation.test.ts`) | Synced orders = delivered orders; profitability contribution matches the operations view within 1%; profitability uses the delivery model's cost; base scenario = raw inputs and best > base > worst; decision engine sees the same profit sign; alert impact equals the profit change at target |
| Corrections (`corrections.test.ts`, 21) | Evidence status rules (simulated, assumption, bad/missing link, bad/future date); simulated evidence = 0% verified; demo-basis Launch is labelled; verified basis puts seed cities on Hold; real sources make Hyderabad eligible; entry gate uses verified confidence; rider utilization at 100% matches the old formulas and scales riders, capacity and cost consistently and flows into profit; invalid utilization is safe; improvement cost and ramp; scenario multiplier applies to a delivery override; Dash states; retail vs Dash independence; per-city playbooks never share tasks, risks, start dates or gate progress |
| Sensitivity | Confidence bar 65% → Pune eligible; score bar 90 → no launch; higher investment → payback Hold; slow riders → delivery Hold; Mumbai leaves Fix when costs and return thresholds change; cost-only weights → Kolkata ranks first |

## Browser audit (`e2e/audit_e2e.py`, 121 checks)

Clicks through every page: navigation, dropdowns, sliders, number inputs, resets, every CSV export (checked for consistent columns), action assignment, status, owner and due-date edits, persistence after refresh, playbook dependencies and gate, "Reset all", and page-level horizontal overflow at 390, 768 and 1024 px. It also records browser console errors. Twenty checks cover the review corrections: per-city playbooks and risks (incl. after refresh), demo vs verified confidence, link and date validation, verified-basis decisions, the entry gate passing only with real sources, utilization, implementation cost and timeline, and the Dash status labels. The last run's output is in `docs/browser_audit_log.txt`.

Run: `npm run build && npx vite preview --port 4173`, or serve `dist/` with any static server on port 4173, then in another terminal `pip install playwright && playwright install chromium && python e2e/audit_e2e.py`.

## Manual checks (run these before a demo)

1. **Ranking changes:** City expansion → set Operating costs to 100% and the others to 0. Kolkata moves to the top.
2. **Invalid weights:** move one slider so the total isn't 100%. Rankings hide and decisions show "Not scored".
3. **KPI alert to action:** Operations → Assign action on the Mumbai return-rate alert. It appears in the tracker with owner, P1 and a 48-hour deadline. Reload: it's still there.
4. **Delivery feeds profit:** Delivery → Mumbai → raise peak speed. Cost per delivery falls, and Mumbai's profit on Profitability improves.
5. **Scenarios:** Profitability → compare best, base and worst. Worst has fewer orders, more returns and lower profit.
6. **Evidence gate:** Targets & data → minimum confidence 95%. Hyderabad moves to Hold, and the Overview shows no launch candidate.
7. **Reclassification:** Market presence → Pune retail = Yes. Pune becomes existing with "No operations data", and nothing breaks.
8. **Evidence:** on City expansion, enter a real link and date for every Hyderabad factor. Verified confidence rises from 0%. Switch Targets & data → "Launch rule uses" to Verified only, and only Hyderabad stays eligible.
9. **Playbook:** try to mark "Demand estimate" Done before "Customer research". The option is disabled. Complete the Phase 1 critical tasks and the matching go/no-go criterion turns green.
10. **CSV export:** each page's Export button downloads a file that opens in Excel.
11. **Reset:** "Reset all data" in the sidebar restores the original state.

## Production check (`e2e/production_check.py`, 18 checks)

Run it against a local build or the live site, e.g. `python e2e/production_check.py https://your-app.vercel.app`. It checks:

- direct links and reloads
- charts and the map
- localStorage persistence and isolation between visitors
- blocked storage
- blocked fonts and map tiles
- mobile layout
