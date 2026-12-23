-- Do weeks with weaker try-at-home conversion have higher returns? Weekly correlation per city.
-- On simulated data this only shows how the generator was built; it is a query template for real data.
SELECT
    city_id,
    COUNT(*)                                                      AS weeks,
    ROUND(AVG(try_at_home_conversion), 3)                         AS avg_try_at_home_conversion,
    ROUND(AVG(return_rate), 3)                                    AS avg_return_rate,
    ROUND(CORR(try_at_home_conversion, return_rate), 3)          AS weekly_correlation
FROM v_city_weekly
WHERE days = 7
GROUP BY city_id
ORDER BY city_id;
