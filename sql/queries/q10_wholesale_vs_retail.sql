-- How wholesale-like are orders? Size distribution of order invoices, and buyers by order count.
WITH inv AS (SELECT * FROM v_order_invoices),
cust AS (SELECT customer_id, COUNT(*) AS orders FROM inv WHERE customer_id IS NOT NULL GROUP BY 1)
SELECT
    COUNT(*)                                                         AS orders,
    MEDIAN(units)                                                    AS median_units_per_order,
    QUANTILE_CONT(units, 0.9)                                        AS p90_units_per_order,
    ROUND(AVG(CASE WHEN units >= 100 THEN 1 ELSE 0 END), 3)          AS share_orders_100_plus_units,
    MEDIAN(lines)                                                    AS median_lines_per_order,
    ROUND(MEDIAN(value_gbp), 2)                                      AS median_order_value_gbp,
    (SELECT ROUND(AVG(CASE WHEN orders >= 10 THEN 1 ELSE 0 END), 3) FROM cust) AS share_customers_10_plus_orders,
    ROUND(AVG(CASE WHEN country = 'United Kingdom' THEN 1 ELSE 0 END), 3)      AS share_uk_orders
FROM inv;
