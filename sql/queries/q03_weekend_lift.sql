-- How much busier are weekends? Average daily orders, weekend vs weekday, per city.
SELECT
    city_id,
    ROUND(AVG(orders) FILTER (WHERE dayofweek(date) IN (0, 6)), 1)      AS weekend_avg_orders,
    ROUND(AVG(orders) FILTER (WHERE dayofweek(date) NOT IN (0, 6)), 1)  AS weekday_avg_orders,
    ROUND(AVG(orders) FILTER (WHERE dayofweek(date) IN (0, 6))
        / AVG(orders) FILTER (WHERE dayofweek(date) NOT IN (0, 6)), 3)  AS weekend_lift
FROM v_city_daily
GROUP BY city_id
ORDER BY city_id;
