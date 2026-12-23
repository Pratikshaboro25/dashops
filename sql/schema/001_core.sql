-- Core tables for DashOps' own (synthetic) operations data. Constraints mirror ml/dashops_ml/validation.py.
CREATE TABLE IF NOT EXISTS dim_city (
    city_id   VARCHAR PRIMARY KEY,
    city_name VARCHAR NOT NULL,
    lat       DOUBLE NOT NULL,
    lon       DOUBLE NOT NULL
);

CREATE TABLE IF NOT EXISTS fact_daily_ops (
    date                   DATE    NOT NULL,
    city_id                VARCHAR NOT NULL REFERENCES dim_city (city_id),
    hub                    VARCHAR NOT NULL,
    orders                 INTEGER NOT NULL CHECK (orders >= 0),
    revenue                BIGINT  NOT NULL CHECK (revenue >= 0),       -- gross sales, INR
    cancelled              INTEGER NOT NULL CHECK (cancelled >= 0),
    fulfilled              INTEGER NOT NULL CHECK (fulfilled >= 0),
    on_time                INTEGER NOT NULL CHECK (on_time >= 0),
    dash_orders            INTEGER NOT NULL CHECK (dash_orders >= 0),
    dash_within_sla        INTEGER NOT NULL CHECK (dash_within_sla >= 0),
    returns                INTEGER NOT NULL CHECK (returns >= 0),
    exchanges              INTEGER NOT NULL CHECK (exchanges >= 0),
    csat_sum               DOUBLE  NOT NULL CHECK (csat_sum >= 0),
    csat_count             INTEGER NOT NULL CHECK (csat_count >= 0),
    inventory_availability DOUBLE  NOT NULL CHECK (inventory_availability BETWEEN 0 AND 1),
    inventory_accuracy     DOUBLE  NOT NULL CHECK (inventory_accuracy BETWEEN 0 AND 1),
    try_at_home_orders     INTEGER NOT NULL CHECK (try_at_home_orders >= 0),
    try_at_home_converted  INTEGER NOT NULL CHECK (try_at_home_converted >= 0),
    peak_orders_per_hour   INTEGER NOT NULL CHECK (peak_orders_per_hour >= 0),
    data_label             VARCHAR NOT NULL CHECK (data_label IN ('public', 'public-proxy', 'synthetic', 'assumption')),
    PRIMARY KEY (date, city_id, hub),
    CHECK (cancelled + fulfilled <= orders),
    CHECK (on_time <= fulfilled),
    CHECK (dash_within_sla <= dash_orders AND dash_orders <= fulfilled),
    CHECK (returns <= fulfilled),
    CHECK (try_at_home_converted <= try_at_home_orders)
);

-- One row per registry entry, so every query can join to a dataset's licence and label.
CREATE TABLE IF NOT EXISTS meta_dataset (
    dataset_id          VARCHAR PRIMARY KEY,
    name                VARCHAR NOT NULL,
    licence             VARCHAR NOT NULL,
    licence_verified    BOOLEAN NOT NULL,
    status              VARCHAR NOT NULL,
    data_label          VARCHAR NOT NULL,
    original_source_url VARCHAR NOT NULL,
    domain_limitations  VARCHAR NOT NULL
);
