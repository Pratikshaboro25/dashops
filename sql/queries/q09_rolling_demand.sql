-- Weekly demand with 4-week rolling mean and year-over-year change (window functions).
WITH w AS (
    SELECT DATE_TRUNC('week', day) AS week, SUM(orders) AS orders, COUNT(*) AS days
    FROM v_demand_daily GROUP BY 1
)
SELECT
    week, orders,
    ROUND(AVG(orders) OVER (ORDER BY week ROWS BETWEEN 3 PRECEDING AND CURRENT ROW), 1) AS rolling_4wk,
    LAG(orders, 52) OVER (ORDER BY week)                                                  AS same_week_last_year,
    ROUND(orders / NULLIF(LAG(orders, 52) OVER (ORDER BY week), 0) - 1, 3)                AS yoy_change
FROM w
WHERE days = 7
ORDER BY week;
