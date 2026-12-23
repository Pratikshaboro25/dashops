import json

import duckdb
import pytest

from dashops_ml.config import SQL_DIR, SYNTHETIC_DIR
from dashops_ml.sql import build_warehouse, run_query


@pytest.fixture(scope="module")
def db(tmp_path_factory):
    path = tmp_path_factory.mktemp("wh") / "dashops.duckdb"
    counts = build_warehouse(db_path=path, raw_dir=tmp_path_factory.mktemp("raw"), interim_dir=tmp_path_factory.mktemp("interim"))
    return path, counts


def test_build_loads_expected_rows(db):
    _, counts = db
    assert counts["fact_daily_ops"] == 540
    assert counts["dim_city"] == 6
    assert counts["meta_dataset"] >= 7
    assert counts["raw_online_retail_ii"] == 0  # not acquired in tests


def test_build_is_reproducible(db, tmp_path):
    path, _ = db
    other = tmp_path / "again.duckdb"
    build_warehouse(db_path=other, raw_dir=tmp_path / "raw", interim_dir=tmp_path / "interim")
    q = "SELECT * FROM v_city_kpis_30d ORDER BY city_id"
    a = duckdb.connect(str(path), read_only=True).execute(q).fetchall()
    b = duckdb.connect(str(other), read_only=True).execute(q).fetchall()
    assert a == b


def test_kpis_reconcile_with_the_app(db):
    path, _ = db
    ref = json.loads((SYNTHETIC_DIR / "reference_kpis_30d.json").read_text())["cities"]
    rows = duckdb.connect(str(path), read_only=True).execute("SELECT * FROM v_city_kpis_30d").df().set_index("city_id")
    assert set(rows.index) == set(ref)
    for city, r in ref.items():
        for col in ("days", "orders", "fulfilled", "returns", "revenue", "daily_orders"):
            assert rows.loc[city, col] == r[col], (city, col)
        for col in ("return_rate", "aov", "on_time_rate", "dash_sla_rate"):
            assert rows.loc[city, col] == pytest.approx(r[col], rel=1e-12), (city, col)


def test_constraints_reject_impossible_rows(db):
    path, _ = db
    con = duckdb.connect(str(path))
    try:
        bad = "INSERT INTO fact_daily_ops VALUES ('2030-01-01','delhi','X',10,1,0,{f},0,0,0,0,0,0,0,0.5,0.5,0,0,0,'synthetic')"
        with pytest.raises(duckdb.ConstraintException):
            con.execute(bad.format(f=11))  # fulfilled > orders
        with pytest.raises(duckdb.ConstraintException):
            con.execute(bad.replace("'delhi'", "'atlantis'").format(f=5))  # unknown city
        with pytest.raises(duckdb.ConstraintException):
            con.execute(bad.replace("'synthetic'", "'real-ish'").format(f=5))  # unknown data label
    finally:
        con.close()


@pytest.mark.parametrize("name", sorted(p.stem for p in (SQL_DIR / "queries").glob("*.sql")))
def test_every_saved_query_runs(db, name):
    path, _ = db
    df = run_query(name, db_path=path)
    assert df is not None


def test_sla_drift_query_finds_the_simulated_bengaluru_decline(db):
    path, _ = db
    df = run_query("q01_dash_sla_drift", db_path=path)
    last = df.sort_values("week_start").groupby("city_id").tail(1).set_index("city_id")
    assert last.loc["bengaluru", "change_pp"] < -5
    assert abs(last.loc["delhi", "change_pp"]) < 2


def test_public_query_is_empty_without_data(db):
    path, _ = db
    assert len(run_query("q05_online_retail_monthly", db_path=path)) == 0


def test_online_retail_loader_and_views_on_a_tiny_fixture(tmp_path):
    """Same column layout as the real file (two sheets); values invented for the test only."""
    import pandas as pd

    from dashops_ml.sql import ONLINE_RETAIL_SHEETS

    raw = tmp_path / "raw" / "online-retail-ii"
    raw.mkdir(parents=True)
    cols = ["Invoice", "StockCode", "Description", "Quantity", "InvoiceDate", "Price", "Customer ID", "Country"]
    rows = {
        ONLINE_RETAIL_SHEETS[0]: [
            ["489434", "85048", "TEST ITEM", 12, "2009-12-01 07:45", 6.95, 13085.0, "United Kingdom"],
            ["C489449", "22087", "TEST ITEM", -12, "2009-12-01 10:33", 0.85, 16321.0, "Australia"],
        ],
        ONLINE_RETAIL_SHEETS[1]: [["539993", "POST", "POSTAGE", 1, "2011-01-04 10:00", 18.0, None, "France"]],
    }
    with pd.ExcelWriter(raw / "online_retail_II.xlsx") as w:
        for sheet, data in rows.items():
            pd.DataFrame(data, columns=cols).to_excel(w, sheet_name=sheet, index=False)
    db = tmp_path / "wh.duckdb"
    counts = build_warehouse(db_path=db, raw_dir=tmp_path / "raw", interim_dir=tmp_path / "interim")
    assert counts["raw_online_retail_ii"] == 3
    con = duckdb.connect(str(db), read_only=True)
    stg = con.execute("SELECT invoice, is_cancellation, is_non_product, customer_id FROM stg_online_retail_ii ORDER BY invoice").fetchall()
    assert stg == [("489434", False, False, "13085"), ("539993", False, True, None), ("C489449", True, False, "16321")]
    monthly = run_query("q05_online_retail_monthly", db_path=db)
    assert monthly.cancellation_invoices.sum() == 1
    assert monthly.product_revenue_gbp.sum() == pytest.approx(12 * 6.95, abs=1)
