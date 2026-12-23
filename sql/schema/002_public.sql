-- Public data (loaded only when the file has been acquired and checksum-verified).
-- Online Retail II, UCI, CC BY 4.0. Chen, D. (2012). https://doi.org/10.24432/C5CG6D
CREATE TABLE IF NOT EXISTS raw_online_retail_ii (
    invoice      VARCHAR NOT NULL,   -- starts with 'C' for a cancellation
    stock_code   VARCHAR NOT NULL,
    description  VARCHAR,
    quantity     INTEGER NOT NULL,
    invoice_date TIMESTAMP NOT NULL,
    price        DOUBLE NOT NULL,    -- GBP per unit
    customer_id  VARCHAR,            -- null for about a fifth of lines
    country      VARCHAR NOT NULL,
    source_sheet VARCHAR NOT NULL
);
