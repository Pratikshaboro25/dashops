"""Independent numerical check of the TypeScript Monte Carlo engine.

Tolerances (documented in docs/ml/MONTE_CARLO.md):
- Random numbers: the integer generator must match exactly; normals within 1e-12 relative (log, sin and cos may
  differ by one unit in the last place between JavaScript and Python maths libraries).
- Deterministic cases (zero spread): contribution, profit and cash within 1e-9 relative; payback months equal.
- Per-draw values: within 1e-9 relative; payback months equal for every compared draw.
- Probabilities: equal within 1/n (one draw), since a draw sitting exactly on a boundary could flip.
- Means and quantiles: within 1e-9 relative.
"""

import json

import numpy as np
import pytest

from dashops_ml.config import DATA_DIR
from dashops_ml.reference_mc import evaluate, mulberry32, normal_stream, sample_normals, summarise, to_draws

REF = json.loads((DATA_DIR / "verification" / "montecarlo_ts_reference.json").read_text())
CITIES = {c["id"]: c for c in REF["cities"]}


def rel_close(a, b, tol=1e-9):
    return np.allclose(np.asarray(a, dtype=float), np.asarray(b, dtype=float), rtol=tol, atol=tol * 1e3)


def test_generator_matches_javascript_bit_for_bit():
    # First three outputs of src/risk/random.ts mulberry32(2026), printed by Node.
    u = mulberry32(2026)
    assert [u(), u(), u()] == [0.45540769933722913, 0.30849614599719644, 0.6611574492417276]


def test_normals_match_typescript():
    nxt = normal_stream(2026)
    py = [nxt() for _ in range(12)]
    assert np.allclose(py, REF["first_normals"], rtol=1e-12, atol=0)


@pytest.mark.parametrize("city", sorted(CITIES))
def test_zero_spread_matches_deterministic_engine(city):
    c = CITIES[city]
    scen = next(s for s in REF["scenarios"] if s["name"] == "zero-spread")
    d = to_draws(np.zeros((5, 6)), scen["config"], c["base_inputs"]["returnRate"])
    r = evaluate(c["base_inputs"], c["delivery_cost"], d)
    det = c["deterministic"]
    assert rel_close(r.contribution, det["contribution"])
    assert rel_close(r.steady_profit, det["steady_profit"])
    assert rel_close(r.cum36, det["cum36"])
    assert rel_close(r.peak_cash, det["peak_cash"])
    assert set(r.payback.tolist()) == {det["payback"] or 0}


@pytest.fixture(scope="module", params=[s["name"] for s in REF["scenarios"]])
def scenario(request):
    scen = next(s for s in REF["scenarios"] if s["name"] == request.param)
    return scen, sample_normals(scen["config"])


@pytest.mark.parametrize("city", sorted(CITIES))
def test_seeded_scenarios_match_per_draw_and_in_summary(scenario, city):
    scen, x = scenario
    c = CITIES[city]
    res = evaluate(c["base_inputs"], c["delivery_cost"], to_draws(x, scen["config"], c["base_inputs"]["returnRate"]))
    ts = scen["cities"][city]
    k = len(ts["first_draws"]["payback"])
    assert res.payback[:k].tolist() == ts["first_draws"]["payback"]
    assert rel_close(res.cum36[:k], ts["first_draws"]["cum36"])
    assert rel_close(res.contribution[:k], ts["first_draws"]["contribution"])

    py, t = summarise(res), ts["summary"]
    n = scen["config"]["draws"]
    for key in ("paid_back", "beyond_horizon", "no_recovery", "positive_contribution", "operating_profit", "loss_at_36"):
        assert abs(py[key] - t[key]) <= 1 / n, key
    assert np.max(np.abs(np.array(py["curve"]) - np.array(t["curve"]))) <= 1 / n
    for key in ("contribution_mean", "cum36_p5", "cvar10", "peak_cash_p90"):
        assert rel_close(py[key], t[key]), key
    if t["conditional_payback"] is None:
        assert py["conditional_payback"] is None
    else:
        assert py["conditional_payback"]["n"] == t["conditional_payback"]["n"]
        for q in ("p10", "p50", "p90"):
            assert py["conditional_payback"][q] == pytest.approx(t["conditional_payback"][q], abs=1e-12)


def test_unsuccessful_draws_stay_in_the_denominator():
    scen = next(s for s in REF["scenarios"] if s["name"] == "stress")
    for city in ("hyderabad", "pune", "kolkata"):
        s = scen["cities"][city]["summary"]
        assert s["paid_back"] + s["beyond_horizon"] + s["no_recovery"] == pytest.approx(1, abs=1e-12)
        assert all(b >= a for a, b in zip(s["curve"], s["curve"][1:], strict=False))
