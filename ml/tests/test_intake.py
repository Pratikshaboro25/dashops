"""Intake validation on a tiny invented workbook with the real file's layout (values are not real data)."""

import json
import zipfile

import pandas as pd

from dashops_ml.acquire import sha256_file
from dashops_ml.intake import EXPECTED, ZIP_KEY, validate_online_retail

COLS = EXPECTED["columns"]


def _make(tmp_path, rows_per_sheet=2, record=True, last="2011-12-09 12:50"):
    raw = tmp_path / "raw"
    d = raw / "online-retail-ii"
    d.mkdir(parents=True)
    xlsx = tmp_path / "online_retail_II.xlsx"
    with pd.ExcelWriter(xlsx) as w:
        for i, sheet in enumerate(EXPECTED["sheets"]):
            first = "2009-12-01 07:45" if i == 0 else last
            data = [["489434", "85048", "ITEM", 1, first, 1.0, 13085.0, "United Kingdom"]] * rows_per_sheet
            pd.DataFrame(data, columns=COLS).to_excel(w, sheet_name=sheet, index=False)
    z = raw / ZIP_KEY
    with zipfile.ZipFile(z, "w") as zf:
        zf.write(xlsx, "online_retail_II.xlsx")
    lock = tmp_path / "lock.json"
    lock.write_text(json.dumps({"files": {ZIP_KEY: sha256_file(z) if record else None}}))
    return raw, lock


def test_passes_when_file_matches_the_description(tmp_path):
    raw, lock = _make(tmp_path)
    r = validate_online_retail(raw, lock, {**EXPECTED, "rows": 4})
    assert r.ok, r.lines()


def test_fails_without_a_recorded_checksum(tmp_path):
    raw, lock = _make(tmp_path, record=False)
    r = validate_online_retail(raw, lock, {**EXPECTED, "rows": 4})
    assert not r.ok and "Intake FAILED" in r.lines()[-1]


def test_fails_on_wrong_row_count_or_dates(tmp_path):
    raw, lock = _make(tmp_path, last="2011-11-30 12:00")
    r = validate_online_retail(raw, lock, EXPECTED)
    failed = {n for n, ok, _ in r.checks if not ok}
    assert {"Row count matches the publisher", "Date coverage"} <= failed


def test_missing_archive_is_reported(tmp_path):
    lock = tmp_path / "lock.json"
    lock.write_text(json.dumps({"files": {}}))
    r = validate_online_retail(tmp_path / "raw", lock)
    assert not r.ok and "not found" in r.checks[0][2]
