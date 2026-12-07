# Data dictionary

Layers: **S** = sourced (public, linked), **A** = assumption (editable setting), **Y** = synthetic (simulated).

## City presence (`CityPresence`, S)
| Field | Meaning |
|---|---|
| retail | Yes / No evidence / Unknown. "Yes" makes the city an existing market |
| standardDelivery, dash60, tryAtHome | Same values, tracked separately |
| status | Verification of retail presence |
| dashStatus | Verification of 60-min delivery, separate from retail. Confirmed live only when dash60 = Yes and dashStatus = Verified |
| checkedDate | When the row was last checked against sources (editable) |
| sourceIds | Links to entries in `SOURCES` |

## Sources (`Source`, S)
publisher, title, url, reportedDate (null when the page shows no date), accessedDate.

## Candidate indicators (`CityIndicators`, Y with A ranges)
| Factor | Unit | Benchmark range | Direction |
|---|---|---|---|
| demand | demand index 0–100 | 20–90 | higher better |
| demographics | lakh women aged 22–45, mid-upper income | 2–15 | higher better |
| purchasingPower | ₹ thousand per capita per year | 150–450 | higher better |
| logistics | logistics index 0–100 | 30–90 | higher better |
| competition | fashion quick-commerce players live or planned | 0–5 | lower better |
| operatingCost | cost index (rent + wages) | 70–130 | lower better |
| growth | % yearly online fashion growth | 10–35 | higher better |

Each factor has evidence: tier (official, media, pressRelease, assumption), date, url, simulated flag. Status is derived: verified, simulated, assumption, invalid link or invalid date (see FORMULAS §2). Editing any evidence field clears the simulated flag.

## Delivery inputs (`DeliveryInputs`, A)
slaMinutes; processingMin, pickPackMin, riderAllocationMin, bufferMin; requiredRadiusKm; peakSpeedKmh, offPeakSpeedKmh; handoverMin; peakOrdersPerHour; tryAtHomeShare (0–1), tryAtHomeWaitMin; ridersAtPeak; riderUtilization (0–1, default 0.8); packStaff, packsPerStaffHour; riderCostPerHour (₹).

## Economics inputs (`EconomicsInputs`, A; existing cities sync volume, AOV and returns from Y)
dailyOrders (delivered orders per day); aov (₹, gross sales ÷ orders placed); discountRate (0–1); cogsPct (0–1 of AOV); packaging (₹/order); forwardDelivery (₹, null = use delivery model); tryAtHomeCost (₹/order, non-rider); returnRate, exchangeRate (0–1 of fulfilled orders); reverseCost (₹/return); recoveryRate (0–1); cac (₹/new customer); newCustomersPerMonth; fixedCostsMonthly (₹); launchInvestment (₹, candidates); rampMonths.

## Daily operations (`DailyOps`, Y)
One row per city, fulfilment location and day, for 90 days ending 6 Dec 2026.
orders, revenue (gross sales ₹), cancelled, fulfilled, onTime, dashOrders, dashWithinSla, returns, exchanges, csatSum and csatCount (average = sum ÷ count), inventoryAvailability and inventoryAccuracy (0–1), tryAtHomeOrders, tryAtHomeConverted, peakOrdersPerHour.

## Size availability (`SizeAvailability`, Y)
Share of styles in stock by size (XS to XXL), current snapshot per city.

## KPI targets (`KpiTarget`, A)
key, label, direction (above / below), target, critical, format.

## Actions (`ActionItem`, user-created)
city, kpi, title, owner, priority (P1/P2), due date, status (Open / In progress / Done), estMonthlyImpact (₹/month from the alert's impact estimate; negative = cost to fix; empty = not quantified).

## Playbook (`CityPlaybook` per candidate city: start, tasks, risks; A and user-edited)
Task: phase (1–5), title, owner, startDay, endDay, dependsOn, critical, status.
Risk: risk, likelihood (1–3), impact (1–3), mitigation, owner. Score = likelihood × impact.
