"""Independent Python reference for the Monte Carlo engine. FOR VALIDATION ONLY.

The production engine is src/risk/montecarlo.ts, which calls the app's financial functions in src/lib/economics.ts.
This file re-implements the random number generator, the copula and the financial formulas from their written
definitions, so that tests can check the TypeScript results independently. Nothing in the app reads this file.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

VARIABLES = ("demand", "aov", "returnRate", "deliveryCost", "cac", "ramp")
HORIZON = 36
M32 = 0xFFFFFFFF


def mulberry32(seed: int):
    a = seed & M32

    def nxt() -> float:
        nonlocal a
        a = (a + 0x6D2B79F5) & M32
        t = ((a ^ (a >> 15)) * (a | 1)) & M32
        t = ((t + (((t ^ (t >> 7)) * (t | 61)) & M32)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return nxt


def normal_stream(seed: int):
    u = mulberry32(seed)
    spare: list[float] = []

    def nxt() -> float:
        if spare:
            return spare.pop()
        u1 = 1 - u()
        u2 = u()
        r = math.sqrt(-2 * math.log(u1))
        spare.append(r * math.sin(2 * math.pi * u2))
        return r * math.cos(2 * math.pi * u2)

    return nxt


def correlation_matrix(pairs: list[dict]) -> np.ndarray:
    c = np.eye(len(VARIABLES))
    for p in pairs:
        i, j = VARIABLES.index(p["a"]), VARIABLES.index(p["b"])
        c[i, j] = c[j, i] = p["rho"]
    return c


def sample_normals(config: dict) -> np.ndarray:
    """Shape (draws, 6). Generated draw by draw, variable by variable, then x = L z."""
    L = np.linalg.cholesky(correlation_matrix(config["correlations"]))
    nxt = normal_stream(config["seed"])
    z = np.array([[nxt() for _ in VARIABLES] for _ in range(config["draws"])])
    return z @ L.T


def to_draws(x: np.ndarray, config: dict, base_return: float) -> dict[str, np.ndarray]:
    out = {}
    for k, v in enumerate(VARIABLES):
        s = config["spreads"][v]
        if v == "returnRate":
            out[v] = np.full(len(x), base_return) if s == 0 else 1 / (1 + np.exp(-(math.log(base_return / (1 - base_return)) + s * x[:, k])))
        else:
            out[v] = np.ones(len(x)) if s == 0 else np.exp(s * x[:, k])
    return out


def clamp01(v):
    return np.minimum(1, np.maximum(0, v))


@dataclass
class Result:
    contribution: np.ndarray
    net_revenue: np.ndarray
    steady_profit: np.ndarray
    payback: np.ndarray  # 0 = not within the horizon
    cum36: np.ndarray
    peak_cash: np.ndarray


def evaluate(base: dict, delivery_cost: float, d: dict[str, np.ndarray]) -> Result:
    """Financial formulas written from the documentation (docs/FORMULAS.md), vectorised over draws."""
    daily = base["dailyOrders"] * d["demand"]
    new_cust = base["newCustomersPerMonth"] * d["demand"]
    aov = base["aov"] * d["aov"]
    r = clamp01(d["returnRate"])
    cac = base["cac"] * d["cac"]
    ramp_in = np.where(d["ramp"] == 1, base["rampMonths"], np.minimum(HORIZON, np.maximum(1, base["rampMonths"] * d["ramp"])))
    dc = delivery_cost * d["deliveryCost"]
    forward = dc if base["forwardDelivery"] is None else base["forwardDelivery"] * d["deliveryCost"]

    net_rev = aov * (1 - clamp01(base["discountRate"])) * (1 - r)
    net_cogs = (aov * clamp01(base["cogsPct"])) * (1 - r * clamp01(base["recoveryRate"]))
    rex = r * base["reverseCost"] + clamp01(base["exchangeRate"]) * (base["reverseCost"] + forward)
    c1 = net_rev - net_cogs - base["packaging"] - forward - base["tryAtHomeCost"] - rex

    def op_profit(f):
        contribution = (daily * f * 30) * c1
        return contribution - (new_cust * f) * cac - base["fixedCostsMonthly"]

    ramp = np.maximum(1, np.floor(ramp_in + 0.5))  # JavaScript Math.round
    cum = np.full(len(c1), -float(base["launchInvestment"]))
    lowest = cum.copy()
    payback = np.zeros(len(c1), dtype=int)
    for m in range(1, HORIZON + 1):
        cum = cum + op_profit(np.minimum(1, m / ramp))
        lowest = np.minimum(lowest, cum)
        payback = np.where((payback == 0) & (cum >= 0), m, payback)
    return Result(c1, net_rev, op_profit(1.0), payback, cum, -np.minimum(0, lowest))


def summarise(res: Result) -> dict:
    n = len(res.payback)
    paid = res.payback > 0
    curve = [float(np.sum(paid & (res.payback <= m)) / n) for m in range(HORIZON + 1)]
    months = np.sort(res.payback[paid])
    cum = np.sort(res.cum36)
    tail = max(1, int(np.floor(0.1 * n)))
    return {
        "curve": curve,
        "paid_back": float(paid.mean()),
        "beyond_horizon": float((~paid & (res.steady_profit > 0)).mean()),
        "no_recovery": float((~paid & (res.steady_profit <= 0)).mean()),
        "conditional_payback": None
        if not len(months)
        else {"n": int(len(months)), **{k: float(np.quantile(months, q)) for k, q in (("p10", 0.1), ("p50", 0.5), ("p90", 0.9))}},
        "positive_contribution": float((res.contribution > 0).mean()),
        "operating_profit": float((res.steady_profit > 0).mean()),
        "contribution_mean": float(res.contribution.mean()),
        "loss_at_36": float((res.cum36 < 0).mean()),
        "cum36_p5": float(np.quantile(cum, 0.05)),
        "cvar10": float(cum[:tail].mean()),
        "peak_cash_p90": float(np.quantile(res.peak_cash, 0.9)),
    }
