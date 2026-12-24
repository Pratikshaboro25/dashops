"""Intake validation for Online Retail II: checks the acquired file against the publisher's description
before anything is built on it. Phase 2 work (EDA, training) must not start until this passes."""

from __future__ import annotations

import json
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

import pandas as pd

from .acquire import sha256_file
from .config import CHECKSUM_LOCK_PATH, RAW_DIR

# From the UCI dataset page (https://archive.ics.uci.edu/dataset/502/online+retail+ii)
EXPECTED = {
    "sheets": ("Year 2009-2010", "Year 2010-2011"),
    "columns": ["Invoice", "StockCode", "Description", "Quantity", "InvoiceDate", "Price", "Customer ID", "Country"],
    "rows": 1_067_371,
    "first_date": "2009-12-01",
    "last_date": "2011-12-09",
}
ZIP_KEY = "online-retail-ii/online_retail_ii.zip"


@dataclass
class IntakeReport:
    checks: list[tuple[str, bool, str]] = field(default_factory=list)

    def add(self, name: str, ok: bool, detail: str = "") -> None:
        self.checks.append((name, bool(ok), detail))

    @property
    def ok(self) -> bool:
        return bool(self.checks) and all(c[1] for c in self.checks)

    def lines(self) -> list[str]:
        return [f"{'PASS' if ok else 'FAIL'} | {n} | {d}" for n, ok, d in self.checks] + [
            "Intake PASSED: Phase 2 may proceed." if self.ok else "Intake FAILED: do not start EDA or training."
        ]


def validate_online_retail(raw_dir: Path = RAW_DIR, lock_path: Path = CHECKSUM_LOCK_PATH, expected: dict = EXPECTED) -> IntakeReport:
    r = IntakeReport()
    z = raw_dir / ZIP_KEY
    if not z.exists():
        r.add("Archive present", False, f"{z} not found; run python -m dashops_ml acquire online-retail-ii")
        return r
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    recorded = lock["files"].get(ZIP_KEY)
    digest = sha256_file(z)
    r.add("Checksum recorded and matching", recorded is not None and recorded == digest, f"sha256 {digest}")
    with zipfile.ZipFile(z) as zf:
        names = zf.namelist()
    xlsx_names = [n for n in names if n.lower().endswith(".xlsx")]
    r.add("Archive holds one Excel file", len(xlsx_names) == 1, ", ".join(names))
    if len(xlsx_names) != 1:
        return r
    xlsx = z.parent / xlsx_names[0]
    if not xlsx.exists():
        with zipfile.ZipFile(z) as zf:
            zf.extract(xlsx_names[0], z.parent)
    sheets = pd.ExcelFile(xlsx).sheet_names
    r.add("Sheet names", tuple(sheets) == tuple(expected["sheets"]), str(sheets))
    if tuple(sheets) != tuple(expected["sheets"]):
        return r
    frames = [pd.read_excel(xlsx, sheet_name=s, dtype={"Invoice": str, "StockCode": str}) for s in sheets]
    r.add("Columns", all(list(f.columns) == expected["columns"] for f in frames), str([list(f.columns) for f in frames][0]))
    df = pd.concat(frames, ignore_index=True)
    r.add("Row count matches the publisher", len(df) == expected["rows"], f"{len(df):,} rows (expected {expected['rows']:,})")
    dates = pd.to_datetime(df["InvoiceDate"], errors="coerce")
    r.add("Every invoice date parses", dates.notna().all(), f"{int(dates.isna().sum())} unparseable")
    r.add(
        "Date coverage",
        str(dates.min().date()) == expected["first_date"] and str(dates.max().date()) == expected["last_date"],
        f"{dates.min()} to {dates.max()}",
    )
    r.add("Quantity and price are numeric", pd.api.types.is_numeric_dtype(df["Quantity"]) and pd.api.types.is_numeric_dtype(df["Price"]))
    r.add("Invoice and stock code never missing", df["Invoice"].notna().all() and df["StockCode"].notna().all())
    return r
