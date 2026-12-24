"""Model-promotion gate, separate from the application build.

A candidate that fails this gate stays 'candidate' (the app falls back to typed inputs). It never breaks the app's CI.
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

REQUIRED = (
    "model_id",
    "model_version",
    "primary_metric",
    "lower_is_better",
    "baseline_score",
    "candidate_score",
    "min_relative_improvement",
    "preregistration_ref",
    "test_set_untouched",
    "leakage_checks_passed",
    "calibration_or_coverage_ok",
)


@dataclass(frozen=True)
class PromotionDecision:
    promote: bool
    reasons: list[str]
    relative_improvement: float | None


def decide(report: dict[str, Any]) -> PromotionDecision:
    missing = [k for k in REQUIRED if k not in report]
    if missing:
        return PromotionDecision(False, [f"report missing {missing}"], None)
    b, c = report["baseline_score"], report["candidate_score"]
    if not all(isinstance(x, (int, float)) and math.isfinite(x) for x in (b, c)) or b == 0:
        return PromotionDecision(False, ["scores must be finite and the baseline non-zero"], None)
    rel = (b - c) / abs(b) if report["lower_is_better"] else (c - b) / abs(b)
    reasons = []
    if rel < report["min_relative_improvement"]:
        reasons.append(
            f"{report['primary_metric']} improved {rel:.1%} over baseline; pre-registered minimum is {report['min_relative_improvement']:.1%}"
        )
    if report["test_set_untouched"] is not True:
        reasons.append("test set was used before the final evaluation")
    if report["leakage_checks_passed"] is not True:
        reasons.append("leakage checks did not pass")
    if report["calibration_or_coverage_ok"] is not True:
        reasons.append("calibration or interval coverage requirement not met")
    if not report["preregistration_ref"]:
        reasons.append("no pre-registration reference")
    return PromotionDecision(not reasons, reasons or ["all promotion criteria met"], rel)


def decide_file(path: Path) -> PromotionDecision:
    return decide(json.loads(path.read_text(encoding="utf-8")))
