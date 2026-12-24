-- Data quality profile of the raw lines (whole file; findings fix data errors only, never modelling choices).
WITH dup AS (
    SELECT COUNT(*) - COUNT(DISTINCT (invoice, stock_code, description, quantity, invoice_date, price, customer_id, country)) AS exact_duplicate_lines
    FROM raw_online_retail_ii
)
SELECT
    COUNT(*)                                                     AS lines,
    COUNT(DISTINCT invoice)                                      AS invoices,
    COUNT(DISTINCT invoice) FILTER (WHERE starts_with(invoice, 'C')) AS cancellation_invoices,
    COUNT(*) FILTER (WHERE quantity < 0)                         AS negative_quantity_lines,
    COUNT(*) FILTER (WHERE quantity < 0 AND NOT starts_with(invoice, 'C')) AS negative_quantity_not_cancellation,
    COUNT(*) FILTER (WHERE price < 0)                            AS negative_price_lines,
    COUNT(*) FILTER (WHERE price = 0)                            AS zero_price_lines,
    ROUND(AVG(CASE WHEN customer_id IS NULL THEN 1 ELSE 0 END), 4) AS share_missing_customer,
    COUNT(*) FILTER (WHERE description IS NULL)                  AS missing_description,
    COUNT(*) FILTER (WHERE NOT regexp_matches(stock_code, '^[0-9]{5}')) AS non_product_lines,
    ANY_VALUE(dup.exact_duplicate_lines)                         AS exact_duplicate_lines,
    COUNT(DISTINCT customer_id)                                  AS customers,
    COUNT(DISTINCT country)                                      AS countries
FROM raw_online_retail_ii, dup;
