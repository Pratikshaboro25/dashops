# Online Retail II: data quality and EDA

Source: UCI Online Retail II (Chen, 2012, CC BY 4.0, https://doi.org/10.24432/C5CG6D). Original zip SHA-256 `572e36277c2390fbfde10664750731e0a86f55e33470d91919085f0408e67bfb` (45,622,418 bytes), supplied on 2026-12-23 as the official download and validated against the publisher: 1,067,371 rows, two sheets, eight columns, dates 2009-12-01 to 2011-12-09.

Every number below comes from a saved query in `sql/queries/` run against the DuckDB warehouse (`python -m dashops_ml build-warehouse`, then `python -m dashops_ml query <name>`).

## Data quality (q06)

| Check | Count |
| --- | --- |
| Transaction lines | 1,067,371 |
| Distinct invoices | 53,628 |
| Cancellation invoices (start with "C") | 8,292 |
| Lines with negative quantity | 22,950 (3,457 not on cancellation invoices: stock adjustments) |
| Negative / zero price lines | 5 / 6,202 |
| Lines without a customer ID | 22.8% |
| Lines without a description | 4,382 |
| Non-product lines (postage, fees, adjustments) | 6,093 |
| Exact duplicate lines | 34,335 (3.2%) |
| Customers / countries | 5,942 / 43 |

## Demand definition and treatment

- **Demand = distinct invoices per calendar day that are not cancellations and contain at least one product line with positive quantity** (`v_demand_daily`). Lines are never counted as orders.
- Cancellations are counted separately (`cancellations` column) and never netted against demand. A cancellation is a later reversal, not a negative order on its own date.
- Duplicate lines don't inflate demand, because demand counts invoices, not lines.
- Non-product lines, zero-quantity and negative-quantity lines are excluded from order invoices. Missing customer IDs don't matter for daily demand.
- Days with no qualifying invoice are kept as zero.
- Result: 41,353 orders over 739 days, mean 56 a day, maximum 173.

## Patterns

- **Weekly (q07):** Saturday is effectively closed (94 of 95 Saturdays before the test period had no orders). Thursday is busiest (77 a day on average), and Sunday is quieter (44).
- **Hourly (q08):** 77% of orders arrive between 10:00 and 15:59; the busiest hour is 12:00 (15.8%). Almost nothing arrives before 08:00 or after 19:00.
- **Seasonal (q05, q09):** a strong pre-Christmas build-up. Monthly order invoices peak in November (3,093 in 2010, 3,021 in 2011), then the business closes from about 24 December to early January. UK bank holidays are zero-order days.
- **Unusual days (q11, same-weekday comparison):** bank holidays and the Christmas closure; January rebounds after the closure (2–3× the recent same-weekday level); isolated spikes of about 2× (for example 2011-10-30 and 2011-11-06).
- **Wholesale vs retail (q10):** median 145 units and £293 per order, 63% of orders have 100+ units, 16% of customers placed 10+ orders, and 92% of orders are from the UK. This is mostly a wholesale business, not consumer quick commerce.

## What this means for DashOps

The data is suitable for testing forecasting **methods**: daily seasonality, a holiday calendar, a strong peak season and honest uncertainty. It says nothing about Indian fashion demand, delivery timing or rider productivity. The weekly closure and the November peak are the features that most shape the forecasting results.
