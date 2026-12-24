"""DuckDB analytics layer: builds data/warehouse/dashops.duckdb from versioned SQL files and validated inputs."""

from __future__ import annotations

import json
from pathlib import Path

import duckdb
import pandas as pd

from .config import INTERIM_DIR, RAW_DIR, REGISTRY_PATH, SQL_DIR, SYNTHETIC_DIR, WAREHOUSE_PATH
from .validation import DAILY_OPS_SPEC, validate

OPS_TYPES = {
    "date": "DATE",
    "city_id": "VARCHAR",
    "hub": "VARCHAR",
    "orders": "INTEGER",
    "revenue": "BIGINT",
    "cancelled": "INTEGER",
    "fulfilled": "INTEGER",
    "on_time": "INTEGER",
    "dash_orders": "INTEGER",
    "dash_within_sla": "INTEGER",
    "returns": "INTEGER",
    "exchanges": "INTEGER",
    "csat_sum": "DOUBLE",
    "csat_count": "INTEGER",
    "inventory_availability": "DOUBLE",
    "inventory_accuracy": "DOUBLE",
    "try_at_home_orders": "INTEGER",
    "try_at_home_converted": "INTEGER",
    "peak_orders_per_hour": "INTEGER",
    "data_label": "VARCHAR",
}
ONLINE_RETAIL_SHEETS = ("Year 2009-2010", "Year 2010-2011")


def _run_dir(con: duckdb.DuckDBPyConnection, folder: Path) -> None:
    for f in sorted(folder.glob("*.sql")):
        con.execute(f.read_text(encoding="utf-8"))


def _load_online_retail(con: duckdb.DuckDBPyConnection, raw_dir: Path, interim_dir: Path) -> int:
    xlsx = raw_dir / "online-retail-ii" / "online_retail_II.xlsx"
    if not xlsx.exists():
        return 0
    cache = interim_dir / "online_retail_ii.parquet"
    if not cache.exists() or cache.stat().st_mtime < xlsx.stat().st_mtime:
        frames = []
        for sheet in ONLINE_RETAIL_SHEETS:
            df = pd.read_excel(xlsx, sheet_name=sheet, dtype={"Invoice": str, "StockCode": str, "Customer ID": str, "Description": str})
            df["source_sheet"] = sheet
            frames.append(df)
        df = pd.concat(frames, ignore_index=True)
        df["Customer ID"] = df["Customer ID"].str.replace(r"\.0$", "", regex=True)
        cache.parent.mkdir(parents=True, exist_ok=True)
        df.to_parquet(cache, index=False)
    con.execute(
        """
        INSERT INTO raw_online_retail_ii
        SELECT Invoice, StockCode, Description, CAST(Quantity AS INTEGER), CAST(InvoiceDate AS TIMESTAMP),
               CAST(Price AS DOUBLE), "Customer ID", Country, source_sheet
        FROM read_parquet(?)
        """,
        [str(cache)],
    )
    return con.execute("SELECT COUNT(*) FROM raw_online_retail_ii").fetchone()[0]


def build_warehouse(
    db_path: Path = WAREHOUSE_PATH,
    synthetic_dir: Path = SYNTHETIC_DIR,
    raw_dir: Path = RAW_DIR,
    interim_dir: Path = INTERIM_DIR,
    registry_path: Path = REGISTRY_PATH,
) -> dict[str, int]:
    """Rebuilds the warehouse from scratch so every run gives the same result."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()
    ops = pd.read_csv(synthetic_dir / "daily_ops.csv")
    validate(ops, DAILY_OPS_SPEC)
    con = duckdb.connect(str(db_path))
    try:
        _run_dir(con, SQL_DIR / "schema")
        con.execute("INSERT INTO dim_city SELECT * FROM read_csv(?, header = true)", [str(synthetic_dir / "cities.csv")])
        con.execute(
            "INSERT INTO fact_daily_ops SELECT * FROM read_csv(?, header = true, columns = ?)",
            [str(synthetic_dir / "daily_ops.csv"), OPS_TYPES],
        )
        reg = json.loads(registry_path.read_text(encoding="utf-8"))["datasets"]
        con.executemany(
            "INSERT INTO meta_dataset VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [
                [d[k] for k in ("id", "name", "licence", "licence_verified", "status", "data_label", "original_source_url", "domain_limitations")]
                for d in reg
            ],
        )
        retail_rows = _load_online_retail(con, raw_dir, interim_dir)
        _run_dir(con, SQL_DIR / "views")
        return {
            "fact_daily_ops": con.execute("SELECT COUNT(*) FROM fact_daily_ops").fetchone()[0],
            "dim_city": con.execute("SELECT COUNT(*) FROM dim_city").fetchone()[0],
            "meta_dataset": con.execute("SELECT COUNT(*) FROM meta_dataset").fetchone()[0],
            "raw_online_retail_ii": retail_rows,
        }
    finally:
        con.close()


def run_query(name: str, db_path: Path = WAREHOUSE_PATH) -> pd.DataFrame:
    path = SQL_DIR / "queries" / f"{name}.sql"
    if not path.exists():
        raise FileNotFoundError(f"No query {name}; available: {sorted(p.stem for p in (SQL_DIR / 'queries').glob('*.sql'))}")
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        return con.execute(path.read_text(encoding="utf-8")).df()
    finally:
        con.close()
