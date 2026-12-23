-- When do orders arrive? Average orders by weekday, and share of orders by hour (pre-test period only).
WITH d AS (SELECT * FROM v_demand_daily WHERE day < DATE '2011-10-01')
SELECT
    dayname(day)                                       AS weekday,
    isodow(day)                                        AS iso_weekday,
    COUNT(*)                                           AS days,
    ROUND(AVG(orders), 1)                              AS avg_orders,
    COUNT(*) FILTER (WHERE orders = 0)                 AS days_with_no_orders
FROM d
GROUP BY 1, 2
ORDER BY 2;
