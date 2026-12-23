-- Which cities' 60-minute SLA is drifting? Weekly Dash SLA against each city's own first four complete weeks.
WITH w AS (SELECT * FROM v_city_weekly WHERE days = 7),
base AS (
    SELECT city_id, AVG(dash_sla_rate) AS baseline_sla
    FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY city_id ORDER BY week_start) AS n FROM w)
    WHERE n <= 4
    GROUP BY city_id
)
SELECT
    w.city_id, w.week_start,
    ROUND(100 * w.dash_sla_rate, 2)                      AS dash_sla_pct,
    ROUND(100 * b.baseline_sla, 2)                       AS baseline_pct,
    ROUND(100 * (w.dash_sla_rate - b.baseline_sla), 2)   AS change_pp
FROM w JOIN base b USING (city_id)
ORDER BY w.city_id, w.week_start;
