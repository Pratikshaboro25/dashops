import numpy as np
import pandas as pd
import pytest

from dashops_ml.config import SYNTHETIC_DIR, set_seeds
from dashops_ml.leakage import (
    LeakageError,
    assert_features_known_at_prediction_time,
    assert_groups_disjoint,
    assert_no_forbidden_features,
    temporal_split,
)
from dashops_ml.validation import DAILY_OPS_SPEC, ValidationError, validate


@pytest.fixture()
def ops():
    return pd.read_csv(SYNTHETIC_DIR / "daily_ops.csv")


def test_synthetic_ops_pass_validation(ops):
    validate(ops, DAILY_OPS_SPEC)


@pytest.mark.parametrize(
    "mutate, message",
    [
        (lambda d: d.assign(orders=d.orders.astype(float).where(d.index != 0, np.nan)), "null"),
        (lambda d: d.assign(revenue=d.revenue.astype(float).where(d.index != 0, np.inf)), "infinite"),
        (lambda d: d.assign(orders=d.orders.where(d.index != 0, -1)), "below 0"),
        (lambda d: d.assign(inventory_accuracy=d.inventory_accuracy.where(d.index != 0, 1.3)), "above 1"),
        (lambda d: d.assign(fulfilled=d.fulfilled.where(d.index != 0, d.orders + 5)), r"cancelled \+ fulfilled"),
        (lambda d: pd.concat([d, d.iloc[[0]]]), "duplicate"),
        (lambda d: d.assign(data_label="public"), "synthetic"),
        (lambda d: d.drop(columns=["returns"]), "missing columns"),
    ],
)
def test_validation_catches_bad_data(ops, mutate, message):
    with pytest.raises(ValidationError, match=message):
        validate(mutate(ops), DAILY_OPS_SPEC)


def test_temporal_split_never_overlaps():
    rng = set_seeds()
    for _ in range(50):
        days = pd.date_range("2024-01-01", periods=200, freq="D")
        df = pd.DataFrame({"t": rng.permutation(days), "y": rng.normal(size=200)})
        cut1 = days[rng.integers(20, 120)]
        cut2 = cut1 + pd.Timedelta(days=int(rng.integers(5, 60)))
        s = temporal_split(df, "t", str(cut1.date()), str(cut2.date()), gap_days=int(rng.integers(0, 7)))
        assert s.train.t.max() <= cut1 < s.valid.t.min()
        assert s.valid.t.max() <= cut2 < s.test.t.min()
        assert len(s.train) + len(s.valid) + len(s.test) <= 200


def test_gap_removes_rows_next_to_boundaries():
    df = pd.DataFrame({"t": pd.date_range("2024-01-01", periods=30, freq="D")})
    s = temporal_split(df, "t", "2024-01-10", "2024-01-20", gap_days=3)
    assert s.valid.t.min() == pd.Timestamp("2024-01-14")
    assert s.test.t.min() == pd.Timestamp("2024-01-24")


def test_group_overlap_is_caught():
    a = pd.DataFrame({"customer": ["a", "b"]})
    assert_groups_disjoint(a, pd.DataFrame({"customer": ["c"]}), "customer")
    with pytest.raises(LeakageError):
        assert_groups_disjoint(a, pd.DataFrame({"customer": ["b"]}), "customer")


def test_future_features_are_caught():
    df = pd.DataFrame({"pred_at": ["2024-01-10", "2024-01-10"], "lag_src": ["2024-01-09", "2024-01-10"]})
    with pytest.raises(LeakageError, match="not known at prediction time"):
        assert_features_known_at_prediction_time(df, "pred_at", ["lag_src"])


def test_post_outcome_columns_are_blocked():
    with pytest.raises(LeakageError, match="review_text"):
        assert_no_forbidden_features(["size", "review_text"], ["review_text", "rating", "review_date"])


def test_seeds_make_randomness_reproducible():
    assert np.array_equal(set_seeds(7).normal(size=5), set_seeds(7).normal(size=5))
