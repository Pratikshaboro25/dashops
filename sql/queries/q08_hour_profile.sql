-- Share of orders by hour of day before the test period. Used to turn daily forecasts into hourly load.
SELECT hour, SUM(orders) AS orders, ROUND(SUM(orders) / SUM(SUM(orders)) OVER (), 4) AS share
FROM v_demand_hourly
WHERE day < DATE '2011-10-01'
GROUP BY hour
ORDER BY hour;
