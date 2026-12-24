"""Model artifacts: write and validate files that match ml/schemas/model_artifact.schema.json.

Versioning convention: public/models/<model_id>/<model_version>/artifact.json, with semantic versions.
MAJOR = output meaning or features change; MINOR = retrained on new data; PATCH = metadata or docs only.
"""

from __future__ import annotations

import json
import math
from datetime import date, datetime
from pathlib import Path
from typing import Any

import jsonschema

from .config import ARTIFACT_SCHEMA_PATH


class ArtifactError(ValueError):
    pass


def _schema() -> dict[str, Any]:
    return json.loads(ARTIFACT_SCHEMA_PATH.read_text(encoding="utf-8"))


def _value_problem(v: Any, kind: str) -> str | None:
    if not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v):
        return "not a finite number"
    if kind in ("probability", "rate") and not 0 <= v <= 1:
        return f"{kind} outside 0-1"
    if kind in ("count", "minutes") and v < 0:
        return f"negative {kind}"
    return None


def validate_artifact(a: dict[str, Any], as_of: date) -> None:
    """Same rules as src/ml/artifact.ts. Raises ArtifactError on the first problem."""
    try:
        jsonschema.validate(a, _schema())
    except jsonschema.ValidationError as e:
        raise ArtifactError(f"schema: {e.message}") from e
    kind = a["output"]["kind"]
    for p in a.get("predictions", []):
        for f in ("value", "lower", "upper"):
            if f in p and (msg := _value_problem(p[f], kind)):
                raise ArtifactError(f"prediction {p['key']} {f}: {msg}")
        if "lower" in p and "upper" in p and not p["lower"] <= p["value"] <= p["upper"]:
            raise ArtifactError(f"prediction {p['key']}: interval does not contain the value")
    if date.fromisoformat(a["valid_until"]) < as_of:
        raise ArtifactError("stale")
    if datetime.fromisoformat(a["created_at"].replace("Z", "+00:00")).date() > as_of:
        raise ArtifactError("future-dated")


def write_artifact(a: dict[str, Any], out_root: Path, as_of: date) -> Path:
    validate_artifact(a, as_of)
    path = out_root / a["model_id"] / a["model_version"] / "artifact.json"
    if path.exists():
        raise ArtifactError(f"{path} already exists; bump model_version instead of overwriting")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(a, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    return path
