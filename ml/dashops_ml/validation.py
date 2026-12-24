"""Data validation: small, explicit checks that fail loudly with readable messages."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import pandas as pd


@dataclass
class ColumnSpec:
    name: str
    dtype: str  # "int", "float", "str", "date"
    nullable: bool = False
    min: float | None = None
    max: float | None = None


@dataclass
class TableSpec:
    name: str
    columns: list[ColumnSpec]
    key: list[str] = field(default_factory=list)
    # Row-level rules as (description, function returning a boolean Series that must be all True)
    rules: list[tuple[str, object]] = field(default_factory=list)


class ValidationError(ValueError):
    def __init__(self, problems: list[str]):
        super().__init__("; ".join(problems))
        self.problems = problems


def validate(df: pd.DataFrame, spec: TableSpec) -> None:
    problems: list[str] = []
    missing = [c.name for c in spec.columns if c.name not in df.columns]
    if missing:
        raise ValidationError([f"{spec.name}: missing columns {missing}"])
    for c in spec.columns:
        s = df[c.name]
        if not c.nullable and s.isna().any():
            problems.append(f"{spec.name}.{c.name}: {int(s.isna().sum())} null values")
        nn = s.dropna()
        if c.dtype in ("int", "float"):
            num = pd.to_numeric(nn, errors="coerce")
            if num.isna().any():
                problems.append(f"{spec.name}.{c.name}: non-numeric values")
                continue
            if not np.isfinite(num.to_numpy(dtype=float)).all():
                problems.append(f"{spec.name}.{c.name}: NaN or infinite values")
            if c.dtype == "int" and not (num % 1 == 0).all():
                problems.append(f"{spec.name}.{c.name}: non-integer values")
            if c.min is not None and (num < c.min).any():
                problems.append(f"{spec.name}.{c.name}: values below {c.min}")
            if c.max is not None and (num > c.max).any():
                problems.append(f"{spec.name}.{c.name}: values above {c.max}")
        elif c.dtype == "date":
            if pd.to_datetime(nn, errors="coerce", format="%Y-%m-%d").isna().any():
                problems.append(f"{spec.name}.{c.name}: invalid dates")
    if spec.key and df.duplicated(spec.key).any():
        problems.append(f"{spec.name}: duplicate keys on {spec.key}")
    for desc, fn in spec.rules:
        ok = fn(df)  # type: ignore[operator]
        if not bool(ok.all()):
            problems.append(f"{spec.name}: rule failed for {int((~ok).sum())} rows: {desc}")
    if problems:
        raise ValidationError(problems)


DAILY_OPS_SPEC = TableSpec(
    name="daily_ops",
    key=["date", "city_id", "hub"],
    columns=[
        ColumnSpec("date", "date"),
        ColumnSpec("city_id", "str"),
        ColumnSpec("hub", "str"),
        *[
            ColumnSpec(c, "int", min=0)
            for c in (
                "orders",
                "revenue",
                "cancelled",
                "fulfilled",
                "on_time",
                "dash_orders",
                "dash_within_sla",
                "returns",
                "exchanges",
                "csat_count",
                "try_at_home_orders",
                "try_at_home_converted",
                "peak_orders_per_hour",
            )
        ],
        ColumnSpec("csat_sum", "float", min=0),
        ColumnSpec("inventory_availability", "float", min=0, max=1),
        ColumnSpec("inventory_accuracy", "float", min=0, max=1),
        ColumnSpec("data_label", "str"),
    ],
    rules=[
        ("cancelled + fulfilled <= orders", lambda d: d.cancelled + d.fulfilled <= d.orders),
        ("on_time <= fulfilled", lambda d: d.on_time <= d.fulfilled),
        ("dash_within_sla <= dash_orders <= fulfilled", lambda d: (d.dash_within_sla <= d.dash_orders) & (d.dash_orders <= d.fulfilled)),
        ("returns <= fulfilled", lambda d: d.returns <= d.fulfilled),
        ("try_at_home_converted <= try_at_home_orders", lambda d: d.try_at_home_converted <= d.try_at_home_orders),
        ("csat average between 1 and 5", lambda d: (d.csat_count == 0) | ((d.csat_sum / d.csat_count).between(1, 5))),
        ("data_label is synthetic", lambda d: d.data_label == "synthetic"),
    ],
)
