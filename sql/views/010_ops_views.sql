-- City-day totals across hubs.
CREATE OR REPLACE VIEW v_city_daily AS
SELECT
    city_id, date,
    SUM(orders) AS orders, SUM(fulfilled) AS fulfilled, SUM(cancelled) AS cancelled, SUM(revenue) AS revenue,
    SUM(returns) AS returns, SUM(exchanges) AS exchanges, SUM(on_time) AS on_time,
    SUM(dash_orders) AS dash_orders, SUM(dash_within_sla) AS dash_within_sla,
    SUM(try_at_home_orders) AS try_at_home_orders, SUM(try_at_home_converted) AS try_at_home_converted,
    ANY_VALUE(data_label) AS data_label
FROM fact_daily_ops
GROUP BY city_id, date;

-- Last 30 distinct dates per city, using the same definitions as src/lib/ops.ts (totals) and src/lib/model.ts (lastNDays).
-- Reconciled against data/synthetic/reference_kpis_30d.json in ml/tests/test_sql.py.
CREATE OR REPLACE VIEW v_city_kpis_30d AS
WITH dates AS (
    SELECT city_id, date, DENSE_RANK() OVER (PARTITION BY city_id ORDER BY date DESC) AS rk
    FROM (SELECT DISTINCT city_id, date FROM fact_daily_ops)
),
win AS (
    SELECT o.* FROM fact_daily_ops o JOIN dates d USING (city_id, date) WHERE d.rk <= 30
)
SELECT
    city_id,
    COUNT(DISTINCT date)                              AS days,
    SUM(orders)                                       AS orders,
    SUM(fulfilled)                                    AS fulfilled,
    SUM(returns)                                      AS returns,
    SUM(revenue)                                      AS revenue,
    ROUND(SUM(fulfilled) / COUNT(DISTINCT date))      AS daily_orders,
    SUM(returns) / SUM(fulfilled)                     AS return_rate,
    SUM(revenue) / SUM(orders)                        AS aov,
    SUM(on_time) / SUM(fulfilled)                     AS on_time_rate,
    SUM(dash_within_sla) / SUM(dash_orders)           AS dash_sla_rate
FROM win
GROUP BY city_id;

-- Weekly rates per city (weeks start Monday).
CREATE OR REPLACE VIEW v_city_weekly AS
SELECT
    city_id,
    DATE_TRUNC('week', date)                          AS week_start,
    COUNT(DISTINCT date)                              AS days,
    SUM(orders)                                       AS orders,
    SUM(dash_within_sla) / NULLIF(SUM(dash_orders), 0) AS dash_sla_rate,
    SUM(on_time) / NULLIF(SUM(fulfilled), 0)          AS on_time_rate,
    SUM(returns) / NULLIF(SUM(fulfilled), 0)          AS return_rate,
    SUM(try_at_home_converted) / NULLIF(SUM(try_at_home_orders), 0) AS try_at_home_conversion
FROM v_city_daily
GROUP BY city_id, DATE_TRUNC('week', date);
