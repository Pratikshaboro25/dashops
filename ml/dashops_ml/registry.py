"""Dataset registry: the only place that says which datasets may be used and how."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .config import DATA_LABELS, REGISTRY_PATH

STATUSES = ("approved", "blocked-pending-verification", "not-planned")
REQUIRED_FIELDS = (
    "id",
    "name",
    "publisher",
    "original_source_url",
    "licence",
    "licence_verified",
    "verified_on",
    "verified_from",
    "permitted_use",
    "raw_redistribution_policy",
    "derived_artifacts_policy",
    "data_label",
    "domain_limitations",
    "version",
    "status",
    "download_script_enabled",
    "files",
    "acquisition",
)


class RegistryError(ValueError):
    pass


@dataclass(frozen=True)
class Dataset:
    raw: dict[str, Any]

    @property
    def id(self) -> str:
        return self.raw["id"]

    @property
    def downloadable(self) -> bool:
        r = self.raw
        return r["status"] == "approved" and r["licence_verified"] is True and r["download_script_enabled"] is True and bool(r["files"])


def validate_entry(e: dict[str, Any]) -> list[str]:
    problems = [f"missing {f}" for f in REQUIRED_FIELDS if f not in e]
    if problems:
        return problems
    if e["status"] not in STATUSES:
        problems.append(f"bad status {e['status']}")
    if e["data_label"] not in DATA_LABELS:
        problems.append(f"bad data_label {e['data_label']}")
    if e["licence_verified"] and not (e["verified_on"] and e["verified_from"]):
        problems.append("verified licence needs verified_on and verified_from")
    if e["download_script_enabled"] and not (e["status"] == "approved" and e["licence_verified"]):
        problems.append("download enabled without an approved, verified licence")
    if e["status"] == "approved" and not e["licence_verified"]:
        problems.append("approved without a verified licence")
    return problems


def load_registry(path: Path = REGISTRY_PATH) -> dict[str, Dataset]:
    data = json.loads(path.read_text(encoding="utf-8"))
    out: dict[str, Dataset] = {}
    for e in data["datasets"]:
        problems = validate_entry(e)
        if problems:
            raise RegistryError(f"{e.get('id', '?')}: {'; '.join(problems)}")
        if e["id"] in out:
            raise RegistryError(f"duplicate id {e['id']}")
        out[e["id"]] = Dataset(e)
    return out
