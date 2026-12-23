-- Public data: monthly invoices, cancellation share and product revenue (Online Retail II, CC BY 4.0).
-- Returns no rows until the dataset has been acquired.
SELECT
    DATE_TRUNC('month', invoice_day)                                        AS month,
    SUM(invoices)                                                           AS invoices,
    SUM(cancellation_invoices)                                              AS cancellation_invoices,
    ROUND(SUM(cancellation_invoices) / NULLIF(SUM(invoices) + SUM(cancellation_invoices), 0), 4) AS cancellation_share,
    ROUND(SUM(product_revenue_gbp), 0)                                      AS product_revenue_gbp
FROM v_online_retail_daily
GROUP BY 1
ORDER BY 1;
