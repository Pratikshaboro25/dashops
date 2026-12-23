"""Daily demand forecasting on Online Retail II, exactly as pre-registered (docs/ml/PREREGISTRATION.md, Amendment 1).

Pipeline: demand series from DuckDB -> leakage-safe features per (cutoff, horizon) -> rolling-origin validation
(6 folds) to choose LightGBM settings -> one pass over the untouched test period -> metrics, uncertainty,
promotion decision -> artifacts for the app (including the trees for in-browser inference).
"""

from __future__ import annotations

import json
import math
import time
import warnings
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path

import duckdb
import lightgbm as lgb
import numpy as np
import pandas as pd

from .artifacts import validate_artifact
from .config import GLOBAL_SEED, ML_DIR, REPO_ROOT, WAREHOUSE_PATH, set_seeds
from .leakage import LeakageError
from .promotion import decide

MODEL_ID = "demand-forecast"
MODEL_VERSION = "1.0.0"
H = 14
LAGS = 28
TRAIN_END = pd.Timestamp("2011-06-30")  # peak threshold and MASE scale come from data up to here
VALID_CUTOFFS = [pd.Timestamp(d) for d in ("2011-06-30", "2011-07-14", "2011-07-28", "2011-08-11", "2011-08-25", "2011-09-08")]
TEST_CUTOFFS = [pd.Timestamp(d) for d in ("2011-09-30", "2011-10-14", "2011-10-28", "2011-11-11", "2011-11-25")]
TEST_START = pd.Timestamp("2011-10-01")
QUANTILES = (0.1, 0.5, 0.9)
# England and Wales bank holidays, fixed calendar (gov.uk), Dec 2009 - Dec 2011
BANK_HOLIDAYS = {
    pd.Timestamp(d)
    for d in (
        "2009-12-25",
        "2009-12-28",
        "2010-01-01",
        "2010-04-02",
        "2010-04-05",
        "2010-05-03",
        "2010-05-31",
        "2010-08-30",
        "2010-12-27",
        "2010-12-28",
        "2011-01-03",
        "2011-04-22",
        "2011-04-25",
        "2011-04-29",
        "2011-05-02",
        "2011-05-30",
        "2011-08-29",
        "2011-12-26",
        "2011-12-27",
    )
}
GRID = [
    {"num_leaves": nl, "learning_rate": lr, "n_estimators": ne, "min_child_samples": 20}
    for nl in (7, 15)
    for lr, ne in ((0.03, 300), (0.03, 600), (0.06, 300))
] + [{"num_leaves": 31, "learning_rate": 0.03, "n_estimators": 300, "min_child_samples": 40}]  # 7 settings (<= 12 pre-registered)

FEATURES = (
    [f"lag_{k}" for k in range(LAGS)]
    + [f"roll_mean_{w}" for w in (7, 14, 28)]
    + [f"roll_std_{w}" for w in (7, 14, 28)]
    + ["same_weekday_last", "horizon", "target_weekday", "target_day", "target_month", "target_week", "target_holiday"]
)


def load_series(db_path: Path = WAREHOUSE_PATH) -> pd.Series:
    con = duckdb.connect(str(db_path), read_only=True)
    try:
        df = con.execute("SELECT day, orders FROM v_demand_daily ORDER BY day").df()
    finally:
        con.close()
    s = pd.Series(df["orders"].to_numpy(dtype=float), index=pd.DatetimeIndex(df["day"]), name="orders")
    if not s.index.is_monotonic_increasing or s.index.has_duplicates or (s.index.to_series().diff().dropna() != pd.Timedelta(days=1)).any():
        raise ValueError("demand series must be one row per calendar day")
    return s


# ---------- features ----------


def feature_row(history: np.ndarray, cutoff: pd.Timestamp, h: int) -> list[float]:
    """history = demand up to and including the cutoff (oldest first). Uses nothing after the cutoff."""
    if len(history) < LAGS:
        raise ValueError(f"need at least {LAGS} days of history")
    last = history[-LAGS:][::-1]  # lag_0 = cutoff day
    t = cutoff + pd.Timedelta(days=h)
    k = 7 * math.ceil(h / 7) - h  # same weekday as the target, on or before the cutoff
    row = list(last)
    for w in (7, 14, 28):
        row.append(float(np.mean(history[-w:])))
    for w in (7, 14, 28):
        row.append(float(np.std(history[-w:], ddof=1)))
    row += [last[k], h, t.day_of_week, t.day, t.month, int(t.isocalendar().week), int(t in BANK_HOLIDAYS)]
    return [float(x) for x in row]


def training_rows(s: pd.Series, cutoff: pd.Timestamp) -> tuple[np.ndarray, np.ndarray, list[pd.Timestamp]]:
    """Every (c', h) whose target day is on or before the cutoff. Asserts no target leaks past the cutoff."""
    X, y, targets = [], [], []
    vals = s.to_numpy()
    idx = s.index
    last_i = idx.get_loc(cutoff)
    for ci in range(LAGS - 1, last_i):
        c = idx[ci]
        for h in range(1, H + 1):
            ti = ci + h
            if ti > last_i:
                break
            X.append(feature_row(vals[: ci + 1], c, h))
            y.append(vals[ti])
            targets.append(idx[ti])
    if max(targets) > cutoff:
        raise LeakageError("a training target falls after the cutoff")
    return np.array(X), np.array(y), targets


# ---------- models ----------


def seasonal_naive(history: np.ndarray, h: int) -> float:
    return float(history[-(7 * math.ceil(h / 7) - h) - 1])


def moving_average(history: np.ndarray) -> float:
    return float(np.mean(history[-28:]))


def fit_lgbm(X: np.ndarray, y: np.ndarray, params: dict, alpha: float) -> lgb.Booster:
    p = {
        "objective": "quantile",
        "alpha": alpha,
        "num_leaves": params["num_leaves"],
        "learning_rate": params["learning_rate"],
        "min_data_in_leaf": params["min_child_samples"],
        "seed": GLOBAL_SEED,
        "deterministic": True,
        "num_threads": 1,
        "verbose": -1,
    }
    return lgb.train(p, lgb.Dataset(X, y), num_boost_round=params["n_estimators"])


def ets_forecast(history: np.ndarray, reps: int = 500) -> np.ndarray:
    """Returns array (3, H): P10, P50, P90 from simulated paths of a damped additive-trend, additive weekly-season ETS."""
    from statsmodels.tsa.holtwinters import ExponentialSmoothing

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        fit = ExponentialSmoothing(history, trend="add", damped_trend=True, seasonal="add", seasonal_periods=7).fit()
        sims = fit.simulate(H, repetitions=reps, error="add", random_state=GLOBAL_SEED)
    sims = np.maximum(np.asarray(sims), 0)
    point = np.maximum(fit.forecast(H), 0)
    q = np.quantile(sims, [0.1, 0.9], axis=1)
    return np.vstack([q[0], point, q[1]])


# ---------- evaluation ----------


@dataclass
class Forecasts:
    rows: pd.DataFrame  # one row per (cutoff, horizon): target date, actual, each model's forecasts


def sort_quantiles(q: np.ndarray) -> tuple[np.ndarray, int]:
    """q: (n, 3). Sorts each row so P10 <= P50 <= P90; returns the count of rows that needed it."""
    s = np.sort(q, axis=1)
    return s, int(np.sum(np.any(s != q, axis=1)))


def postprocess(q: np.ndarray) -> tuple[np.ndarray, int, int]:
    """Demand can't be negative: clip at 0, then sort to remove quantile crossing. Returns (q, clipped rows, crossed rows)."""
    clipped = int(np.sum(np.any(q < 0, axis=1)))
    s, crossed = sort_quantiles(np.maximum(q, 0))
    return s, clipped, crossed


def run_origins(s: pd.Series, cutoffs: list[pd.Timestamp], params: dict, with_ets: bool = True, keep_models: bool = False):
    vals = s.to_numpy()
    out = []
    crossings = 0
    clips = 0
    timing = {"lgbm_train_s": 0.0, "lgbm_predict_s": 0.0, "ets_s": 0.0}
    models = None
    for c in cutoffs:
        ci = s.index.get_loc(c)
        hist = vals[: ci + 1]
        t0 = time.perf_counter()
        X, y, _ = training_rows(s, c)
        ms = [fit_lgbm(X, y, params, a) for a in QUANTILES]
        timing["lgbm_train_s"] += time.perf_counter() - t0
        Xf = np.array([feature_row(hist, c, h) for h in range(1, H + 1)])
        t0 = time.perf_counter()
        q = np.column_stack([m.predict(Xf) for m in ms])
        timing["lgbm_predict_s"] += time.perf_counter() - t0
        q, nclip, n = postprocess(q)
        crossings += n
        clips += nclip
        e = None
        if with_ets:
            t0 = time.perf_counter()
            e = ets_forecast(hist)
            timing["ets_s"] += time.perf_counter() - t0
        for h in range(1, H + 1):
            t = c + pd.Timedelta(days=h)
            r = {
                "cutoff": c,
                "horizon": h,
                "date": t,
                "actual": vals[ci + h] if ci + h < len(vals) else np.nan,
                "seasonal_naive": seasonal_naive(hist, h),
                "moving_average": moving_average(hist),
                "lgbm_p10": q[h - 1, 0],
                "lgbm_p50": q[h - 1, 1],
                "lgbm_p90": q[h - 1, 2],
            }
            if e is not None:
                r.update({"ets_p10": e[0, h - 1], "ets_p50": e[1, h - 1], "ets_p90": e[2, h - 1]})
            out.append(r)
        if keep_models:
            models = (ms, Xf, q)
    timing["clipped_rows"] = clips
    return pd.DataFrame(out), crossings, timing, models


def point_metrics(y: np.ndarray, f: np.ndarray, scale: float) -> dict:
    e = y - f
    return {
        "MAE": float(np.mean(np.abs(e))),
        "RMSE": float(np.sqrt(np.mean(e**2))),
        "WAPE": float(np.sum(np.abs(e)) / np.sum(np.abs(y))),
        "MASE": float(np.mean(np.abs(e)) / scale),
        "bias": float(np.mean(f - y)),
        "n": int(len(y)),
    }


def pinball(y: np.ndarray, q: np.ndarray, a: float) -> float:
    d = y - q
    return float(np.mean(np.maximum(a * d, (a - 1) * d)))


def interval_metrics(df: pd.DataFrame, prefix: str, peak: np.ndarray) -> dict:
    y = df["actual"].to_numpy()
    p10, p50, p90 = (df[f"{prefix}_p{k}"].to_numpy() for k in (10, 50, 90))
    return {
        "pinball_p10": pinball(y, p10, 0.1),
        "pinball_p50": pinball(y, p50, 0.5),
        "pinball_p90": pinball(y, p90, 0.9),
        "coverage_p90": float(np.mean(y <= p90)),
        "coverage_p10_p90": float(np.mean((y >= p10) & (y <= p90))),
        "mean_width_p10_p90": float(np.mean(p90 - p10)),
        "calibration": {"0.1": float(np.mean(y <= p10)), "0.5": float(np.mean(y <= p50)), "0.9": float(np.mean(y <= p90))},
        "peak_days": int(peak.sum()),
        "peak_share_above_p90": float(np.mean(y[peak] > p90[peak])) if peak.any() else None,
        "peak_mean_shortfall_vs_p90": float(np.mean(np.maximum(0, y[peak] - p90[peak]))) if peak.any() else None,
    }


def evaluate(df: pd.DataFrame, scale: float, peak_threshold: float, with_ets: bool) -> dict:
    models = {"seasonal_naive": "seasonal_naive", "moving_average": "moving_average", "lgbm": "lgbm_p50"}
    if with_ets:
        models["ets"] = "ets_p50"
    y = df["actual"].to_numpy()
    peak = y >= peak_threshold
    res = {}
    for name, col in models.items():
        f = df[col].to_numpy()
        res[name] = {
            "overall": point_metrics(y, f, scale),
            "h1_7": point_metrics(y[df.horizon <= 7], f[df.horizon <= 7], scale),
            "h8_14": point_metrics(y[df.horizon > 7], f[df.horizon > 7], scale),
            "peak": point_metrics(y[peak], f[peak], scale) if peak.any() else None,
            "by_horizon_MAE": [float(np.mean(np.abs(y[df.horizon == h] - f[df.horizon == h]))) for h in range(1, H + 1)],
        }
    res["lgbm"]["intervals"] = interval_metrics(df, "lgbm", peak)
    if with_ets:
        res["ets"]["intervals"] = interval_metrics(df, "ets", peak)
    return res


# ---------- full pipeline ----------


def _flatten(root_node: dict) -> dict:
    feat: list[int] = []
    thr: list[float] = []
    left: list[int] = []
    right: list[int] = []
    leaves: list[float] = []

    def walk(node: dict) -> int:
        if "split_feature" not in node:
            leaves.append(float(node["leaf_value"]))
            return ~(len(leaves) - 1)
        if node.get("decision_type", "<=") != "<=":
            raise ValueError("only numerical <= splits are supported")
        i = len(feat)
        feat.append(int(node["split_feature"]))
        thr.append(float(node["threshold"]))
        left.append(0)
        right.append(0)
        left[i] = walk(node["left_child"])
        right[i] = walk(node["right_child"])
        return i

    root = walk(root_node)
    return {"f": feat, "t": thr, "l": left, "r": right, "v": leaves, "root": root}


def compact_trees(booster: lgb.Booster) -> list[dict]:
    """Flattens LightGBM trees for the browser: per tree, arrays of split feature, threshold, children; leaf values.
    Child index >= 0 is an internal node; < 0 is a leaf (~index)."""
    return [_flatten(t["tree_structure"]) for t in booster.dump_model()["tree_info"]]


def train_demand(db_path: Path = WAREHOUSE_PATH, out_public: Path | None = None, out_reports: Path | None = None, with_ets: bool = True) -> dict:
    set_seeds()
    out_public = out_public or REPO_ROOT / "public" / "models" / MODEL_ID / MODEL_VERSION
    out_reports = out_reports or ML_DIR / "reports" / MODEL_ID / MODEL_VERSION
    s = load_series(db_path)
    train = s[s.index <= TRAIN_END]
    scale = float(np.mean(np.abs(train.to_numpy()[7:] - train.to_numpy()[:-7])))  # in-sample seasonal-naive MAE
    peak_threshold = float(np.quantile(train.to_numpy(), 0.9))

    # 1. Validation: choose LightGBM settings on the six folds only.
    grid_scores = []
    for p in GRID:
        df, _, _, _ = run_origins(s, VALID_CUTOFFS, p, with_ets=False)
        grid_scores.append(point_metrics(df.actual.to_numpy(), df.lgbm_p50.to_numpy(), scale)["MASE"])
    best = GRID[int(np.argmin(grid_scores))]
    valid_df, valid_cross, _, _ = run_origins(s, VALID_CUTOFFS, best, with_ets=with_ets)
    valid = evaluate(valid_df, scale, peak_threshold, with_ets)
    baseline = min(("seasonal_naive", "moving_average"), key=lambda m: valid[m]["overall"]["MASE"])

    # 2. Untouched test period: one pass, settings frozen.
    if valid_df.date.max() >= TEST_START:
        raise LeakageError("validation forecasts reach into the test period")
    test_df, test_cross, timing, (final_models, final_X, final_q) = run_origins(s, TEST_CUTOFFS, best, with_ets=with_ets, keep_models=True)
    test = evaluate(test_df, scale, peak_threshold, with_ets)

    # 3. Promotion, by the pre-registered rule.
    def report_for(cand: str) -> dict:
        cov = test[cand]["intervals"]["coverage_p90"]
        return {
            "model_id": MODEL_ID,
            "model_version": MODEL_VERSION,
            "primary_metric": "MASE",
            "lower_is_better": True,
            "baseline_score": test[baseline]["overall"]["MASE"],
            "candidate_score": test[cand]["overall"]["MASE"],
            "min_relative_improvement": 0.10,
            "preregistration_ref": "docs/ml/PREREGISTRATION.md#amendment-1",
            "test_set_untouched": True,
            "leakage_checks_passed": True,
            "calibration_or_coverage_ok": 0.85 <= cov <= 0.95,
        }

    candidates = ["lgbm"] + (["ets"] if with_ets else [])
    decisions = {c: decide(report_for(c)) for c in candidates}
    passing = [c for c in candidates if decisions[c].promote]
    if not passing:
        winner = baseline
    elif len(passing) == 2 and abs(test["ets"]["overall"]["MASE"] - test["lgbm"]["overall"]["MASE"]) / test["lgbm"]["overall"]["MASE"] <= 0.02:
        winner = "ets"
    else:
        winner = min(passing, key=lambda c: test[c]["overall"]["MASE"])

    # 4. Artifacts.
    out_public.mkdir(parents=True, exist_ok=True)
    out_reports.mkdir(parents=True, exist_ok=True)
    lock = json.loads((ML_DIR / "datasets" / "checksums.lock.json").read_text())
    sha = lock["files"]["online-retail-ii/online_retail_ii.zip"]
    hist_final = s.to_numpy()[: s.index.get_loc(TEST_CUTOFFS[-1]) + 1]
    Xall, _, _ = training_rows(s, TEST_CUTOFFS[-1])
    stats = [{"name": n, "min": float(Xall[:, i].min()), "max": float(Xall[:, i].max()), "required": True} for i, n in enumerate(FEATURES)]
    created = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    artifact = {
        "schema_version": "1.0",
        "model_id": MODEL_ID,
        "model_version": MODEL_VERSION,
        "method_type": "ml",
        "status": "promoted" if winner == "lgbm" else "rejected",
        "created_at": created,
        "valid_until": "2027-12-31",
        "training_data": [{"dataset_id": "online-retail-ii", "data_label": "public-proxy", "sha256": sha}],
        "code_commit": "see git log",
        "random_seed": GLOBAL_SEED,
        "model_card": "docs/ml/MODEL_CARD_demand.md",
        "evaluation_report": f"ml/reports/{MODEL_ID}/{MODEL_VERSION}/evaluation.json",
        "output": {"kind": "count", "unit": "orders per day"},
        "feature_stats": stats,
        "predictions": [
            {"key": d.strftime("%Y-%m-%d"), "value": float(r.lgbm_p50), "lower": float(r.lgbm_p10), "upper": float(r.lgbm_p90)}
            for d, r in zip(test_df.date, test_df.itertuples(), strict=True)
        ],
    }
    validate_artifact(artifact, date.today())
    model = {
        "model_id": MODEL_ID,
        "model_version": MODEL_VERSION,
        "features": FEATURES,
        "lags": LAGS,
        "horizon": H,
        "bank_holidays": sorted(d.strftime("%Y-%m-%d") for d in BANK_HOLIDAYS),
        "trained_through": TEST_CUTOFFS[-1].strftime("%Y-%m-%d"),
        "params": best,
        "quantiles": {f"p{int(a * 100)}": compact_trees(m) for a, m in zip(QUANTILES, final_models, strict=True)},
    }
    parity = {
        "cutoff": TEST_CUTOFFS[-1].strftime("%Y-%m-%d"),
        "history_tail": hist_final[-LAGS:].tolist(),
        "X": final_X.tolist(),
        "raw": {f"p{int(a * 100)}": m.predict(final_X).tolist() for a, m in zip(QUANTILES, final_models, strict=True)},
        "sorted": final_q.tolist(),
    }
    con = duckdb.connect(str(db_path), read_only=True)
    hour_share = con.execute(
        "SELECT hour, SUM(orders) / SUM(SUM(orders)) OVER () FROM v_demand_hourly WHERE day < DATE '2011-10-01' GROUP BY hour ORDER BY hour"
    ).fetchall()
    max_hourly_pretest = con.execute("SELECT MAX(orders) FROM v_demand_hourly WHERE day < DATE '2011-10-01'").fetchone()[0]
    test_hourly = con.execute(
        "SELECT CAST(day AS VARCHAR), hour, orders FROM v_demand_hourly WHERE day >= DATE '2011-10-01' ORDER BY day, hour"
    ).fetchall()
    con.close()

    def rows(df: pd.DataFrame) -> list[dict]:
        cols = [c for c in df.columns if c not in ("cutoff", "date")]
        return [
            {"cutoff": r.cutoff.strftime("%Y-%m-%d"), "date": r.date.strftime("%Y-%m-%d"), **{c: round(float(getattr(r, c)), 4) for c in cols}}
            for r in df.itertuples()
        ]

    evaluation = {
        **report_for("lgbm"),
        "dataset": {
            "id": "online-retail-ii",
            "sha256": sha,
            "licence": "CC BY 4.0",
            "citation": "Chen, D. (2012). Online Retail II. UCI ML Repository. https://doi.org/10.24432/C5CG6D",
        },
        "demand_definition": "Distinct non-cancelled invoices per day with at least one product line of positive quantity",
        "periods": {
            "series": [s.index[0].strftime("%Y-%m-%d"), s.index[-1].strftime("%Y-%m-%d")],
            "train_end_for_scale_and_peak": "2011-06-30",
            "validation_cutoffs": [c.strftime("%Y-%m-%d") for c in VALID_CUTOFFS],
            "test_cutoffs": [c.strftime("%Y-%m-%d") for c in TEST_CUTOFFS],
            "test_period": ["2011-10-01", "2011-12-09"],
        },
        "mase_scale": scale,
        "peak_threshold": peak_threshold,
        "grid": [{"params": p, "valid_MASE": m} for p, m in zip(GRID, grid_scores, strict=True)],
        "chosen_params": best,
        "baseline": baseline,
        "validation": valid,
        "test": test,
        "quantile_crossings": {"validation_rows_sorted": valid_cross, "test_rows_sorted": test_cross},
        "promotion": {c: {"promote": d.promote, "reasons": d.reasons, "relative_improvement": d.relative_improvement} for c, d in decisions.items()},
        "selected_model": winner,
        "timing_test_s": timing,
        "with_ets": with_ets,
        "created_at": created,
    }
    (out_reports / "evaluation.json").write_text(json.dumps(evaluation, indent=2) + "\n")
    (out_public / "artifact.json").write_text(json.dumps(artifact, indent=1) + "\n")
    (out_public / "model.json").write_text(json.dumps(model, separators=(",", ":")) + "\n")
    (out_public / "dashboard.json").write_text(
        json.dumps(
            {
                "evaluation": {
                    k: evaluation[k]
                    for k in (
                        "baseline",
                        "validation",
                        "test",
                        "promotion",
                        "selected_model",
                        "quantile_crossings",
                        "chosen_params",
                        "mase_scale",
                        "peak_threshold",
                        "periods",
                        "timing_test_s",
                        "dataset",
                        "demand_definition",
                    )
                },
                "series": [{"date": d.strftime("%Y-%m-%d"), "orders": int(v)} for d, v in s.items()],
                "test_forecasts": rows(test_df),
                "validation_forecasts": rows(valid_df),
                "hour_share_pretest": [[int(h), float(x)] for h, x in hour_share],
                "max_hourly_pretest": int(max_hourly_pretest),
                "test_hourly": [[d, int(h), int(o)] for d, h, o in test_hourly],
            },
            separators=(",", ":"),
        )
        + "\n"
    )
    (ML_DIR / "reports" / MODEL_ID / MODEL_VERSION / "parity.json").write_text(json.dumps(parity) + "\n")
    return evaluation
