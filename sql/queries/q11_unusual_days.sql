-- Unusual demand days: orders compared with the mean of the previous four same weekdays (window over weekday partitions).
WITH d AS (
    SELECT day, orders,
        AVG(orders) OVER (PARTITION BY isodow(day) ORDER BY day ROWS BETWEEN 4 PRECEDING AND 1 PRECEDING) AS same_weekday_mean
    FROM v_demand_daily
)
SELECT day, dayname(day) AS weekday, orders, ROUND(same_weekday_mean, 1) AS same_weekday_mean,
       ROUND(orders / NULLIF(same_weekday_mean, 0), 2) AS ratio
FROM d
WHERE same_weekday_mean >= 10 AND (orders >= 1.6 * same_weekday_mean OR orders <= 0.4 * same_weekday_mean)
ORDER BY day;
