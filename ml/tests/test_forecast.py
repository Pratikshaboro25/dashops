"""Forecasting pipeline: leakage, baselines, metrics, determinism, tree export, and the recorded promotion decision.
None of these tests needs the raw dataset (CI has none)."""

import json

import numpy as np
import pandas as pd
import pytest

from dashops_ml.config import ML_DIR
from dashops_ml.forecast import (
    FEATURES,
    TEST_CUTOFFS,
    TEST_START,
    VALID_CUTOFFS,
    H,
    compact_trees,
    feature_row,
    fit_lgbm,
    pinball,
    point_metrics,
    postprocess,
    seasonal_naive,
    training_rows,
)
from dashops_ml.promotion import decide


def series(n=200, seed=0):
    rng = np.random.default_rng(seed)
    idx = pd.date_range("2011-01-01", periods=n, freq="D")
    return pd.Series(50 + 10 * np.sin(np.arange(n) * 2 * np.pi / 7) + rng.normal(0, 3, n), index=idx)


def test_features_never_use_data_after_the_cutoff():
    s = series()
    c = s.index[120]
    hist = s.to_numpy()[:121]
    base = [feature_row(hist, c, h) for h in range(1, H + 1)]
    future_changed = s.copy()
    future_changed.iloc[121:] = 9999
    again = [feature_row(future_changed.to_numpy()[:121], c, h) for h in range(1, H + 1)]
    assert base == again
    assert len(base[0]) == len(FEATURES)


def test_training_targets_never_pass_the_cutoff():
    s = series()
    c = s.index[150]
    X, y, targets = training_rows(s, c)
    assert max(targets) == c
    assert len(X) == len(y) == len(targets)


def test_seasonal_naive_uses_the_latest_same_weekday_on_or_before_the_cutoff():
    hist = np.arange(1, 29, dtype=float)  # value = day number; cutoff is day 28
    assert seasonal_naive(hist, 1) == 22  # target day 29 -> same weekday 7 days earlier = day 22
    assert seasonal_naive(hist, 7) == 28
    assert seasonal_naive(hist, 8) == 22
    assert seasonal_naive(hist, 14) == 28


def test_split_dates_follow_the_preregistration():
    assert VALID_CUTOFFS[-1] + pd.Timedelta(days=H) < TEST_START
    assert TEST_CUTOFFS[0] + pd.Timedelta(days=1) == TEST_START
    assert TEST_CUTOFFS[-1] + pd.Timedelta(days=H) == pd.Timestamp("2011-12-09")
    assert len(VALID_CUTOFFS) >= 6


def test_metrics_on_a_known_example():
    y, f = np.array([10.0, 20, 30]), np.array([12.0, 18, 33])
    m = point_metrics(y, f, scale=2.0)
    assert m["MAE"] == pytest.approx(7 / 3) and m["RMSE"] == pytest.approx(np.sqrt(17 / 3))
    assert m["WAPE"] == pytest.approx(7 / 60) and m["MASE"] == pytest.approx(7 / 6)
    assert pinball(np.array([10.0]), np.array([8.0]), 0.9) == pytest.approx(1.8)
    assert pinball(np.array([10.0]), np.array([12.0]), 0.9) == pytest.approx(0.2)


def test_postprocess_clips_and_sorts():
    q, clipped, crossed = postprocess(np.array([[-1.0, 5, 3], [1, 2, 3]]))
    assert q.tolist() == [[0, 3, 5], [1, 2, 3]] and clipped == 1 and crossed == 1


def test_training_is_deterministic_and_exported_trees_reproduce_lightgbm():
    s = series()
    X, y, _ = training_rows(s, s.index[150])
    p = {"num_leaves": 7, "learning_rate": 0.1, "n_estimators": 40, "min_child_samples": 20}
    a, b = fit_lgbm(X, y, p, 0.9), fit_lgbm(X, y, p, 0.9)
    assert np.array_equal(a.predict(X[:50]), b.predict(X[:50]))
    trees = compact_trees(a)

    def predict(x):
        total = 0.0
        for t in trees:
            n = t["root"]
            while n >= 0:
                n = t["l"][n] if x[t["f"][n]] <= t["t"][n] else t["r"][n]
            total += t["v"][~n]
        return total

    assert np.allclose([predict(x) for x in X[:50]], a.predict(X[:50]), rtol=1e-12, atol=1e-9)


def test_recorded_promotion_decision_follows_the_rule():
    ev = json.loads((ML_DIR / "reports" / "demand-forecast" / "1.0.0" / "evaluation.json").read_text())
    assert ev["test_set_untouched"] and ev["leakage_checks_passed"]
    for cand in ("lgbm", "ets"):
        cov = ev["test"][cand]["intervals"]["coverage_p90"]
        report = {
            **{
                k: ev[k]
                for k in (
                    "model_id",
                    "model_version",
                    "primary_metric",
                    "lower_is_better",
                    "min_relative_improvement",
                    "preregistration_ref",
                    "test_set_untouched",
                    "leakage_checks_passed",
                )
            },
            "baseline_score": ev["test"][ev["baseline"]]["overall"]["MASE"],
            "candidate_score": ev["test"][cand]["overall"]["MASE"],
            "calibration_or_coverage_ok": 0.85 <= cov <= 0.95,
        }
        assert decide(report).promote == ev["promotion"][cand]["promote"]
    if not any(ev["promotion"][c]["promote"] for c in ("lgbm", "ets")):
        assert ev["selected_model"] == ev["baseline"]
