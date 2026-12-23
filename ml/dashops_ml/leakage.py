"""Leakage prevention helpers. Every training script must split with these and call the assertions."""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd


class LeakageError(AssertionError):
    pass


@dataclass(frozen=True)
class TemporalSplit:
    train: pd.DataFrame
    valid: pd.DataFrame
    test: pd.DataFrame


def temporal_split(df: pd.DataFrame, time_col: str, train_end: str, valid_end: str, *, gap_days: int = 0) -> TemporalSplit:
    """train: t <= train_end; valid: train_end + gap < t <= valid_end; test: t > valid_end + gap.

    A gap drops rows next to each boundary so features built from lags can't straddle it.
    """
    t = pd.to_datetime(df[time_col])
    te, ve, gap = pd.Timestamp(train_end), pd.Timestamp(valid_end), pd.Timedelta(days=gap_days)
    if not te < ve:
        raise ValueError("train_end must be before valid_end")
    split = TemporalSplit(
        train=df[t <= te],
        valid=df[(t > te + gap) & (t <= ve)],
        test=df[t > ve + gap],
    )
    assert_time_ordered(split, time_col)
    return split


def assert_time_ordered(split: TemporalSplit, time_col: str) -> None:
    parts = [("train", split.train), ("valid", split.valid), ("test", split.test)]
    for (a_name, a), (b_name, b) in zip(parts, parts[1:], strict=False):
        if len(a) and len(b) and pd.to_datetime(a[time_col]).max() >= pd.to_datetime(b[time_col]).min():
            raise LeakageError(f"{a_name} overlaps or follows {b_name} in time")


def assert_groups_disjoint(a: pd.DataFrame, b: pd.DataFrame, key: str) -> None:
    shared = set(a[key].dropna()) & set(b[key].dropna())
    if shared:
        raise LeakageError(f"{len(shared)} {key} values appear in both sets, e.g. {sorted(map(str, shared))[:3]}")


def assert_features_known_at_prediction_time(df: pd.DataFrame, prediction_time_col: str, feature_time_cols: list[str]) -> None:
    """Each feature's source timestamp must be strictly before the moment the prediction is made."""
    pt = pd.to_datetime(df[prediction_time_col])
    for c in feature_time_cols:
        ft = pd.to_datetime(df[c])
        bad = (ft >= pt) & ft.notna()
        if bad.any():
            raise LeakageError(f"feature {c} is not known at prediction time for {int(bad.sum())} rows")


def assert_no_forbidden_features(feature_names: list[str], forbidden: list[str]) -> None:
    """Blocks columns recorded after the outcome (e.g. review text for a fit label)."""
    hit = sorted(set(feature_names) & set(forbidden))
    if hit:
        raise LeakageError(f"post-outcome columns used as features: {hit}")
