"""Reproducible dataset acquisition with SHA-256 verification.

Refuses any dataset the registry hasn't approved. A file with no recorded checksum can only be fetched with
record=True, which writes the checksum to the lock file for review and commit. After that, a mismatch is an error.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import urllib.error
import urllib.request
import zipfile
from datetime import UTC, datetime
from pathlib import Path

from .config import CHECKSUM_LOCK_PATH, RAW_DIR, REGISTRY_PATH
from .registry import load_registry

CHUNK = 1 << 20


class AcquisitionError(RuntimeError):
    pass


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(CHUNK), b""):
            h.update(block)
    return h.hexdigest()


def _download(url: str, dest: Path, allowed_schemes: tuple[str, ...], timeout: int = 120) -> None:
    scheme = url.split(":", 1)[0].lower()
    if scheme not in allowed_schemes:
        raise AcquisitionError(f"URL scheme {scheme!r} not allowed; expected one of {allowed_schemes}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "dashops-ml/0.1 (portfolio project)"})  # noqa: S310 - scheme checked above
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp, tmp.open("wb") as out:  # noqa: S310 - scheme checked above; URL from reviewed registry
            shutil.copyfileobj(resp, out, CHUNK)
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        tmp.unlink(missing_ok=True)
        raise AcquisitionError(
            f"Could not download {url} ({getattr(e, 'reason', e)}). "
            f"Download it from the official page yourself and run: python -m dashops_ml acquire <id> --from-file <path> --record. "
            f"See docs/ml/DATASETS.md."
        ) from e
    tmp.replace(dest)


def acquire(
    dataset_id: str,
    *,
    record: bool = False,
    registry_path: Path = REGISTRY_PATH,
    lock_path: Path = CHECKSUM_LOCK_PATH,
    raw_dir: Path = RAW_DIR,
    allowed_schemes: tuple[str, ...] = ("https",),
    from_file: Path | None = None,
) -> list[Path]:
    """from_file: a copy of the dataset's single file that the user downloaded from the official source.
    It is copied, never moved, and recorded as manually supplied in the lock file."""
    registry = load_registry(registry_path)
    if dataset_id not in registry:
        raise AcquisitionError(f"{dataset_id} is not in the registry")
    ds = registry[dataset_id]
    if not ds.downloadable:
        raise AcquisitionError(
            f"{dataset_id} may not be downloaded (status={ds.raw['status']}, licence_verified={ds.raw['licence_verified']}, "
            f"download_script_enabled={ds.raw['download_script_enabled']})"
        )
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    if from_file is not None and len(ds.raw["files"]) != 1:
        raise AcquisitionError("--from-file works only for datasets with exactly one file")
    written: list[Path] = []
    for f in ds.raw["files"]:
        key = f"{dataset_id}/{f['name']}"
        dest = raw_dir / dataset_id / f["name"]
        source = "download"
        if from_file is not None:
            if not from_file.is_file():
                raise AcquisitionError(f"{from_file} is not a file")
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(from_file, dest)
            source = "manual (user downloaded from the official source)"
        elif not dest.exists():
            _download(f["url"], dest, allowed_schemes)
        digest = sha256_file(dest)
        expected = lock["files"].get(key)
        if expected is None:
            if not record:
                raise AcquisitionError(f"No checksum recorded for {key}. Got {digest}. Re-run with --record on a trusted machine.")
            lock["files"][key] = digest
            lock.setdefault("provenance", {})[key] = {
                "source": source,
                "official_url": f["url"],
                "acquired_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "size_bytes": dest.stat().st_size,
            }
            lock_path.write_text(json.dumps(lock, indent=2) + "\n", encoding="utf-8")
        elif expected != digest:
            dest.unlink()
            raise AcquisitionError(f"Checksum mismatch for {key}: expected {expected}, got {digest}. File deleted.")
        if f.get("kind") == "zip":
            with zipfile.ZipFile(dest) as z:
                for name in z.namelist():
                    target = (dest.parent / name).resolve()
                    if dest.parent.resolve() not in target.parents:
                        raise AcquisitionError(f"Unsafe path in archive: {name}")
                z.extractall(dest.parent)
        written.append(dest)
    return written
