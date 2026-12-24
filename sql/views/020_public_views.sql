-- Cleaned Online Retail II lines. Empty until the dataset is acquired.
-- Assumption (documented): stock codes that don't start with five digits are fees, postage or adjustments, not products.
CREATE OR REPLACE VIEW stg_online_retail_ii AS
SELECT
    invoice,
    starts_with(invoice, 'C')                        AS is_cancellation,
    NOT regexp_matches(stock_code, '^[0-9]{5}')       AS is_non_product,
    stock_code, description, quantity, price,
    quantity * price                                 AS line_value_gbp,
    invoice_date,
    CAST(invoice_date AS DATE)                       AS invoice_day,
    customer_id, country, source_sheet
FROM raw_online_retail_ii;

CREATE OR REPLACE VIEW v_online_retail_daily AS
SELECT
    invoice_day,
    COUNT(DISTINCT invoice) FILTER (WHERE NOT is_cancellation)                AS invoices,
    COUNT(DISTINCT invoice) FILTER (WHERE is_cancellation)                    AS cancellation_invoices,
    SUM(line_value_gbp) FILTER (WHERE NOT is_cancellation AND NOT is_non_product) AS product_revenue_gbp
FROM stg_online_retail_ii
GROUP BY invoice_day;
