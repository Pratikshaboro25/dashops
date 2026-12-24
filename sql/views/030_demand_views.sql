-- Demand as pre-registered (docs/ml/PREREGISTRATION.md, Amendment 1):
-- distinct non-cancelled invoices per calendar day with at least one product line of positive quantity.
-- Transaction lines are never counted as orders; cancellations are counted separately, never netted.
CREATE OR REPLACE VIEW v_order_invoices AS
SELECT
    invoice,
    MIN(invoice_date)                             AS invoice_ts,
    CAST(MIN(invoice_date) AS DATE)               AS day,
    ANY_VALUE(customer_id)                        AS customer_id,
    ANY_VALUE(country)                            AS country,
    COUNT(*)                                      AS lines,
    SUM(quantity)                                 AS units,
    SUM(line_value_gbp)                           AS value_gbp
FROM stg_online_retail_ii
WHERE NOT is_cancellation AND NOT is_non_product AND quantity > 0
GROUP BY invoice;

CREATE OR REPLACE VIEW v_demand_daily AS
WITH bounds AS (SELECT MIN(day) AS d0, MAX(day) AS d1 FROM v_order_invoices),
cal AS (SELECT CAST(generate_series AS DATE) AS day FROM bounds, generate_series(bounds.d0, bounds.d1, INTERVAL 1 DAY)),
orders AS (SELECT day, COUNT(*) AS orders FROM v_order_invoices GROUP BY day),
cancels AS (
    SELECT invoice_day AS day, COUNT(DISTINCT invoice) AS cancellations
    FROM stg_online_retail_ii WHERE is_cancellation GROUP BY invoice_day
)
SELECT cal.day, COALESCE(o.orders, 0) AS orders, COALESCE(c.cancellations, 0) AS cancellations
FROM cal LEFT JOIN orders o USING (day) LEFT JOIN cancels c USING (day)
ORDER BY cal.day;

-- Orders by hour of day for every calendar day (used for the rider-capacity simulation).
CREATE OR REPLACE VIEW v_demand_hourly AS
SELECT day, CAST(HOUR(invoice_ts) AS INTEGER) AS hour, COUNT(*) AS orders
FROM v_order_invoices
GROUP BY day, hour;
