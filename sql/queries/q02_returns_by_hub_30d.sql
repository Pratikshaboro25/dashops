-- Return and exchange rates per hub over each city's last 30 days, ranked worst first.
WITH dates AS (
    SELECT city_id, date, DENSE_RANK() OVER (PARTITION BY city_id ORDER BY date DESC) AS rk
    FROM (SELECT DISTINCT city_id, date FROM fact_daily_ops)
)
SELECT
    o.city_id, o.hub,
    SUM(o.fulfilled)                                          AS fulfilled,
    ROUND(100 * SUM(o.returns) / SUM(o.fulfilled), 2)         AS return_rate_pct,
    ROUND(100 * SUM(o.exchanges) / SUM(o.fulfilled), 2)       AS exchange_rate_pct,
    RANK() OVER (ORDER BY SUM(o.returns) / SUM(o.fulfilled) DESC) AS worst_rank
FROM fact_daily_ops o JOIN dates d USING (city_id, date)
WHERE d.rk <= 30
GROUP BY o.city_id, o.hub
ORDER BY worst_rank;
