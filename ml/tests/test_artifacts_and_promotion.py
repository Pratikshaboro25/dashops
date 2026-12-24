import json
from datetime import date

import pytest

from dashops_ml.artifacts import ArtifactError, validate_artifact, write_artifact
from dashops_ml.config import ML_DIR
from dashops_ml.promotion import decide

AS_OF = date(2026, 12, 7)
FIXTURE = json.loads((ML_DIR / "schemas" / "examples" / "fixture_artifact.json").read_text())


def test_fixture_is_valid():
    validate_artifact(FIXTURE, AS_OF)


@pytest.mark.parametrize(
    "change, message",
    [
        ({"status": "live"}, "schema"),
        ({"model_version": "1.0"}, "schema"),
        ({"method_type": "ai"}, "schema"),
        ({"valid_until": "2026-01-01"}, "stale"),
        ({"created_at": "2027-05-01T00:00:00Z"}, "future-dated"),
        ({"output": {"kind": "probability", "unit": "p"}, "predictions": [{"key": "k", "value": 1.4}]}, "outside 0-1"),
        ({"predictions": [{"key": "k", "value": -2}]}, "negative count"),
        ({"predictions": [{"key": "k", "value": 5, "lower": 6, "upper": 9}]}, "interval"),
        ({"training_data": [{"dataset_id": "x", "data_label": "real-ish", "sha256": "0" * 64}]}, "schema"),
    ],
)
def test_invalid_artifacts_are_rejected(change, message):
    with pytest.raises(ArtifactError, match=message):
        validate_artifact({**FIXTURE, **change}, AS_OF)


def test_nan_cannot_be_written(tmp_path):
    with pytest.raises(ArtifactError):
        write_artifact({**FIXTURE, "predictions": [{"key": "k", "value": float("nan")}]}, tmp_path, AS_OF)


def test_versions_are_never_overwritten(tmp_path):
    p = write_artifact(FIXTURE, tmp_path, AS_OF)
    assert p == tmp_path / "fixture-example" / "0.0.1" / "artifact.json"
    with pytest.raises(ArtifactError, match="bump model_version"):
        write_artifact(FIXTURE, tmp_path, AS_OF)


REPORT = {
    "model_id": "demand-forecast",
    "model_version": "0.1.0",
    "primary_metric": "MASE",
    "lower_is_better": True,
    "baseline_score": 1.0,
    "candidate_score": 0.85,
    "min_relative_improvement": 0.10,
    "preregistration_ref": "docs/ml/PREREGISTRATION.md#demand",
    "test_set_untouched": True,
    "leakage_checks_passed": True,
    "calibration_or_coverage_ok": True,
}


def test_candidate_beating_the_margin_is_promoted():
    d = decide(REPORT)
    assert d.promote and d.relative_improvement == pytest.approx(0.15)


@pytest.mark.parametrize(
    "change, reason",
    [
        ({"candidate_score": 0.95}, "pre-registered minimum"),
        ({"candidate_score": 1.2}, "pre-registered minimum"),
        ({"test_set_untouched": False}, "test set"),
        ({"leakage_checks_passed": False}, "leakage"),
        ({"calibration_or_coverage_ok": False}, "calibration"),
        ({"baseline_score": float("nan")}, "finite"),
    ],
)
def test_promotion_is_refused(change, reason):
    d = decide({**REPORT, **change})
    assert not d.promote
    assert any(reason in r for r in d.reasons)


def test_higher_is_better_metrics():
    d = decide({**REPORT, "primary_metric": "PR-AUC", "lower_is_better": False, "baseline_score": 0.30, "candidate_score": 0.36})
    assert d.promote and d.relative_improvement == pytest.approx(0.2)
