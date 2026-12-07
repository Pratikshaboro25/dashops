# Formulas

Code locations are in brackets. Every formula here has a unit test in `src/test/engines.test.ts`.

## 1. Opportunity score (`lib/scoring.ts`)

For each factor, a fixed benchmark range [min, max] is set in `assumptions.ts`.

- Normalized score = clamp((value − min) ÷ (max − min), 0, 1) × 100
- Reversed for unfavourable factors (competitive intensity, operating costs): 100 − normalized
- Opportunity score = Σ (normalized × weight%) ÷ 100

Weights must total exactly 100%. Otherwise no score is shown.

**Why fixed ranges, not min-max across cities:** with only three candidates, min-max always gives the best city 100 and the worst 0. A threshold like "score ≥ 80" would then be meaningless, and adding or removing a city would change everyone's score. Fixed ranges make a score mean the same thing every time.

## 2. Evidence confidence (`lib/confidence.ts`)

Each factor's evidence gets three sub-scores:

- Availability: 1 if a source exists, 0 if it's an assumption
- Reliability: government/company 1.0, reputable media 0.75, press release 0.5, assumption 0
- Recency: 1 if under 12 months old, falling linearly to 0 at 36 months

Each sub-score is averaged across factors, weighted by the factor's score weight (evidence for demand matters more than for growth).

Confidence = 100 × (0.40 × availability + 0.35 × reliability + 0.25 × recency)

**Two bases, always shown side by side:**

- **Verified:** a factor's evidence earns credit only if it is not simulated, is not an assumption, has a valid http(s) link with a real host name, and has a parseable data date no later than the as-of date (and not before 1990). Anything else scores 0 for that factor. The app checks the link's *format*, not that the page exists or supports the value.
- **Demonstration:** simulated evidence is scored as if it were real, to show how the method works. It is always labelled "demo".

The Launch rule uses the basis set under Targets & data. The default is demo, because the whole app runs on simulated data. **The day-15 entry gate always uses verified confidence**, so a city can never pass the market-entry gate on simulated evidence. With the seed data, verified confidence is 0% for every candidate.

## 3. Delivery feasibility (`lib/delivery.ts`)

- Last-mile budget = promise − (processing + pick-pack + rider allocation + buffer)
- Service radius = budget ÷ 60 × speed (peak and off-peak)
- Average trip distance = ⅔ × target radius. If demand is spread evenly over a circle, the average distance from the centre is ⅔ of the radius.
- Round trip (min) = 2 × distance ÷ speed × 60 + handover + try-at-home share × wait time
- Rider utilization u (default 80%, an assumption) = the share of a rider's paid time spent delivering. The rest is waiting for orders, breaks and positioning.
- Riders needed at peak = ⌈peak orders/hour × round trip at peak speed ÷ 60 ÷ u⌉
- Pick-pack capacity = packing staff × packs per staff-hour
- Max orders/hour supported = min(riders × u × 60 ÷ round trip, pick-pack capacity)
- Cost per delivery = rider cost/hour × round trip at blended speed ÷ 60 ÷ u. Blended speed is the average of peak and off-peak, since orders arrive all day.

Utilization enters all three formulas the same way. At u = 100% they reduce to the plain trip-time formulas. A value outside 1–100% fails the time-budget check rather than crashing.

Feasible only if: budget > 0, peak radius ≥ target radius, riders ≥ riders needed, and pick-pack capacity ≥ peak orders. The first check that fails is reported as the bottleneck.

## 4. Unit economics (`lib/economics.ts`)

Per order:

- Gross sales = AOV (before discounts and returns)
- Net revenue = AOV × (1 − discount) × (1 − return rate)
- Net COGS = AOV × COGS% × (1 − return rate × resellable share)
- Returns and exchanges = return rate × reverse cost + exchange rate × (reverse cost + forward delivery)
- Contribution (C1) = net revenue − net COGS − packaging − forward delivery − try-at-home cost − returns and exchanges

Per month:

- Orders = daily **delivered** orders × 30. Cancelled and failed orders earn no revenue, so they are excluded. For existing cities, this is synced from the last 30 days of operations data (fulfilled orders ÷ 30), which makes profitability reconcile with the operations view.
- CAC spend = new customers per month × CAC
- Operating profit = orders × C1 − CAC spend − fixed costs
- Break-even daily orders = ⌈(fixed costs + CAC spend) ÷ (30 × C1)⌉. If C1 ≤ 0 there is no finite break-even.

**Avoiding double counting**

- Discounts reduce revenue once. They are not also a cost.
- A returned order's revenue is removed by (1 − return rate). Its product cost is partly recovered through the resellable share. The reverse trip is counted once in returns and exchanges.
- An exchange keeps the sale but costs a reverse trip plus a new forward delivery.
- CAC is charged once per new customer as a monthly marketing cost, never per order.
- The rider's waiting time during try-at-home is already in the delivery cost. "Try-at-home cost" covers only non-rider costs.

**Scenarios:** best and worst cases multiply orders, new customers, delivery cost and CAC, and shift the return rate (capped at 0–100%). The delivery-cost multiplier applies to a manual delivery-cost override as well as to the delivery model's cost.

## 5. Launch projection (`lib/economics.ts`)

- Orders in month m = steady-state orders × min(1, m ÷ ramp months). New customers ramp the same way.
- Fixed costs apply in full from month 1.
- Cumulative position starts at minus the launch investment.
- **Operating break-even** = first month with positive monthly operating profit.
- **Investment payback** = first month when the cumulative position reaches zero or above.
- Peak cash need = the most negative cumulative position.

These are kept separate because a city can be profitable month to month long before it has repaid what it cost to launch.

## 5b. Fixing an existing market (`improvementValue`)

Improvements cost money and take time:

- Gain in month m = full monthly gain × min(1, m ÷ months to full effect). 0 months = immediate.
- Net position = −one-time implementation cost + Σ monthly gains.
- The fix-vs-launch comparison puts the fix's net position at 12 and 36 months against the launch's cumulative position (after launch investment) at the same points.
- Defaults: ₹25 L implementation cost and 4 months to full effect. Both are assumptions you can edit.

## 6. KPIs and alerts (`lib/ops.ts`)

- On-time = on-time deliveries ÷ fulfilled orders
- Cancellation = cancelled ÷ orders placed
- Return rate and exchange rate = returns (or exchanges) ÷ fulfilled orders
- Fulfilment = fulfilled ÷ orders placed
- 60-min SLA compliance = Dash orders delivered within 60 minutes ÷ Dash orders
- Core size availability = average availability of S, M and L
- Contribution margin = C1 ÷ net revenue per order, using the period's actual AOV and returns with the city's cost inputs

Status: worse than the target gives a warning (P2, due in 7 days); worse than the critical line gives critical (P1, due in 48 hours). Root causes are picked by checking related signals, such as the delivery model's rider shortfall or low try-at-home conversion.

**Estimated impact of fixing an alert** (only where the data supports it):

- Return rate: monthly contribution at the target return rate − at the measured rate (base-case inputs). More revenue is kept and fewer reverse trips are paid for.
- Cancellation or fulfilment: recovered delivered orders = orders placed × gap to target; impact = recovered orders × contribution per order.
- On-time or 60-min SLA: if the delivery model shows a rider gap, the *cost* to close it = extra riders × rider cost/hour × 4 peak hours (assumption) × 30 days. The revenue benefit of better reliability is not modelled.
- Satisfaction, inventory, accuracy, size availability and contribution margin: shown as not quantified, because nothing in the data links them to revenue or cost.

## 7. Decision rules (`lib/decisions.ts`)

**Launch means eligible for launch validation, not a confirmed market entry.** The 90-day playbook starts with market validation, and the day-15 go/no-go gate decides whether to commit operational spend.

Existing markets (alerts from the last 14 days):

1. **Fix** if any KPI is critical or the base case makes a monthly operating loss
2. **Scale** if no alerts at all and profitable
3. **Hold** otherwise (profitable, warnings only)

Expansion candidates. The first failed check gives **Hold**:

1. Evidence confidence ≥ 75%
2. Opportunity score ≥ 80
3. Contribution per order > 0, and payback ≤ 24 months
4. 60-minute delivery feasible

If all pass → **Launch**. Evidence is checked first because a high score built on weak data shouldn't trigger a launch.

## 8. Retail presence vs Dash delivery (`lib/presence.ts`)

A city's track (existing retail market or candidate) comes from retail presence only. 60-minute Dash delivery has its own verification status:

- **Confirmed live:** 60-min Dash = Yes and Dash status = Verified (checked first-hand)
- **Reported, not verified:** Yes, from a public source only
- **Claimed, unverified:** Yes with no verification
- **Not confirmed:** anything else

Verifying a city's stores does not verify its Dash delivery. Seed data: Delhi NCR is "reported" (App Store listing), and no city is confirmed.

## 9. Launch readiness (`lib/playbook.ts`)

Each candidate city has its own playbook: tasks, risks, start date and gate. It is created from the template the first time you edit that city.

Readiness = 50% × (critical tasks done ÷ critical tasks) + 50% × (go/no-go criteria met ÷ total)

It is **Go** only when every criterion passes. A task can't be set to In progress or Done until its dependencies are Done.
