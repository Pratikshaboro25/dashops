import json
from pathlib import Path

import pytest

from dashops_ml.acquire import AcquisitionError, acquire, sha256_file
from dashops_ml.config import CHECKSUM_LOCK_PATH, REGISTRY_PATH, SYNTHETIC_DIR
from dashops_ml.registry import RegistryError, load_registry, validate_entry


def test_registry_loads_and_every_entry_is_valid():
    reg = load_registry()
    assert "online-retail-ii" in reg
    for d in reg.values():
        assert validate_entry(d.raw) == []


def test_only_verified_approved_datasets_are_downloadable():
    reg = load_registry()
    downloadable = {d.id for d in reg.values() if d.downloadable}
    assert downloadable == {"online-retail-ii"}
    for d in reg.values():
        if d.raw["status"] == "blocked-pending-verification":
            assert not d.raw["licence_verified"] and not d.raw["download_script_enabled"]


def test_registry_rejects_download_without_verified_licence(tmp_path):
    bad = json.loads(REGISTRY_PATH.read_text())
    entry = next(e for e in bad["datasets"] if e["id"] == "meituan-informs-tsl")
    entry["download_script_enabled"] = True
    p = tmp_path / "registry.json"
    p.write_text(json.dumps(bad))
    with pytest.raises(RegistryError, match="download enabled"):
        load_registry(p)


def test_committed_synthetic_files_match_lock():
    lock = json.loads(CHECKSUM_LOCK_PATH.read_text())["files"]
    for name in ("daily_ops.csv", "cities.csv", "reference_kpis_30d.json"):
        assert sha256_file(SYNTHETIC_DIR / name) == lock[f"dashops-synthetic/{name}"]


def _local_registry(tmp_path: Path, source: Path) -> tuple[Path, Path]:
    reg = {
        "datasets": [
            {
                "id": "local-test",
                "name": "t",
                "publisher": "t",
                "original_source_url": "t",
                "licence": "CC0",
                "licence_verified": True,
                "verified_on": "2026-12-21",
                "verified_from": "test",
                "permitted_use": "t",
                "raw_redistribution_policy": "t",
                "derived_artifacts_policy": "t",
                "data_label": "public",
                "domain_limitations": "t",
                "version": "1",
                "status": "approved",
                "download_script_enabled": True,
                "files": [{"name": "data.csv", "url": source.as_uri(), "kind": "csv"}],
                "acquisition": "t",
            }
        ]
    }
    rp, lp = tmp_path / "registry.json", tmp_path / "lock.json"
    rp.write_text(json.dumps(reg))
    lp.write_text(json.dumps({"files": {"local-test/data.csv": None}}))
    return rp, lp


def test_acquire_records_then_verifies_checksum(tmp_path):
    src = tmp_path / "src.csv"
    src.write_text("a,b\n1,2\n")
    rp, lp = _local_registry(tmp_path, src)
    raw = tmp_path / "raw"
    with pytest.raises(AcquisitionError, match="No checksum recorded"):
        acquire("local-test", registry_path=rp, lock_path=lp, raw_dir=raw, allowed_schemes=("file",))
    acquire("local-test", record=True, registry_path=rp, lock_path=lp, raw_dir=raw, allowed_schemes=("file",))
    assert json.loads(lp.read_text())["files"]["local-test/data.csv"] == sha256_file(src)
    acquire("local-test", registry_path=rp, lock_path=lp, raw_dir=raw, allowed_schemes=("file",))  # verifies cleanly


def test_acquire_deletes_file_on_checksum_mismatch(tmp_path):
    src = tmp_path / "src.csv"
    src.write_text("a,b\n1,2\n")
    rp, lp = _local_registry(tmp_path, src)
    lp.write_text(json.dumps({"files": {"local-test/data.csv": "0" * 64}}))
    raw = tmp_path / "raw"
    with pytest.raises(AcquisitionError, match="mismatch"):
        acquire("local-test", registry_path=rp, lock_path=lp, raw_dir=raw, allowed_schemes=("file",))
    assert not (raw / "local-test" / "data.csv").exists()


def test_acquire_refuses_blocked_datasets():
    for blocked in ("olist-brazilian-ecommerce", "renttherunway-modcloth-fit", "meituan-informs-tsl", "amazon-last-mile-2021"):
        with pytest.raises(AcquisitionError, match="may not be downloaded"):
            acquire(blocked)


def test_acquire_refuses_non_https_by_default(tmp_path):
    src = tmp_path / "src.csv"
    src.write_text("a\n")
    rp, lp = _local_registry(tmp_path, src)
    with pytest.raises(AcquisitionError, match="scheme"):
        acquire("local-test", record=True, registry_path=rp, lock_path=lp, raw_dir=tmp_path / "raw")


def test_blocked_network_gives_a_clean_message_not_a_traceback(tmp_path, monkeypatch):
    import urllib.request

    from dashops_ml import acquire as acq

    def boom(*a, **k):
        raise urllib.error.URLError("Tunnel connection failed: 403 Forbidden")

    import urllib.error

    monkeypatch.setattr(urllib.request, "urlopen", boom)
    src = tmp_path / "src.csv"
    src.write_text("a\n")
    rp, lp = _local_registry(tmp_path, src)
    with pytest.raises(acq.AcquisitionError, match="--from-file"):
        acquire("local-test", record=True, registry_path=rp, lock_path=lp, raw_dir=tmp_path / "raw", allowed_schemes=("file",))
    assert not (tmp_path / "raw" / "local-test" / "data.csv.part").exists()


def test_manual_file_is_copied_recorded_with_provenance_then_verified(tmp_path):
    src = tmp_path / "manual.csv"
    src.write_text("a,b\n1,2\n")
    rp, lp = _local_registry(tmp_path, tmp_path / "unused.csv")
    raw = tmp_path / "raw"
    acquire("local-test", record=True, from_file=src, registry_path=rp, lock_path=lp, raw_dir=raw)
    lock = json.loads(lp.read_text())
    assert lock["files"]["local-test/data.csv"] == sha256_file(src)
    prov = lock["provenance"]["local-test/data.csv"]
    assert prov["source"].startswith("manual") and prov["size_bytes"] == src.stat().st_size and prov["acquired_at"].endswith("Z")
    assert src.exists()  # copied, not moved
    other = tmp_path / "tampered.csv"
    other.write_text("a,b\n9,9\n")
    with pytest.raises(AcquisitionError, match="mismatch"):
        acquire("local-test", from_file=other, registry_path=rp, lock_path=lp, raw_dir=raw)
