// Phase 1: Monte Carlo financial risk. Unit, property and integration tests. Earlier test files are untouched.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import type { CityId, EconomicsInputs } from '@/data/types'
import { buildModel, syncFromOps } from '@/lib/model'
import { gateCriteria, newPlaybook } from '@/lib/playbook'
import { DEFAULT_RISK_CONFIG, RISK_VARIABLES, SPREAD_LIMITS, type RiskConfig, type RiskVariable } from '@/risk/assumptions'
import { buildMatrix, cholesky, correlationProblems } from '@/risk/correlation'
import { DEFAULT_RISK_GATE, riskAdjustedDecision } from '@/risk/gate'
import { configProblems, evaluate, HORIZON, sampleDraws, sampleNormals, simulate, summarise, toDraws } from '@/risk/montecarlo'
import { breakEvens, globalSensitivity, ranks, tornado } from '@/risk/sensitivity'

fc.configureGlobal({ seed: 2026, numRuns: 25 })

const ops = generateOps()
const economics = Object.fromEntries(Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)])) as Record<CityId, EconomicsInputs>
const input = { presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY, economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops }
const model = buildModel(input, AS_OF)
const city = (id: CityId) => model.cities.find((c) => c.id === id)!
const run = (id: CityId, cfg: RiskConfig) => {
  const b = city(id).economics.base
  const s = simulate(b.inputs, b.deliveryCost, sampleDraws(cfg, b.inputs.returnRate))
  return { s, sum: summarise(s, b.inputs.launchInvestment), b }
}
const small: RiskConfig = { ...DEFAULT_RISK_CONFIG, draws: 2000 }
const zero: RiskConfig = { ...small, spreads: Object.fromEntries(RISK_VARIABLES.map((v) => [v, 0])) as Record<RiskVariable, number> }
const arbSpreads = fc.record(Object.fromEntries(RISK_VARIABLES.map((v) => [v, fc.double({ min: 0, max: SPREAD_LIMITS[v].max, noNaN: true })])) as Record<RiskVariable, fc.Arbitrary<number>>)
const arbConfig = fc.record({ seed: fc.integer({ min: 0, max: 2 ** 32 - 1 }), spreads: arbSpreads }).map((x) => ({ ...small, draws: 1000, ...x }))

describe('zero spread reproduces the deterministic model', () => {
  it('every draw equals the base case exactly, for every city', () => {
    for (const c of model.cities) {
      const { s, b } = run(c.id, zero)
      for (let i = 0; i < s.n; i += 97) {
        expect(s.contribution[i]).toBe(b.perOrder.contribution)
        expect(s.steadyProfit[i]).toBe(b.monthly.operatingProfit)
        expect(s.cum36[i]).toBe(b.launch.months[HORIZON - 1].cumulative)
        expect(s.payback[i]).toBe(b.launch.paybackMonth ?? 0)
        expect(s.peakCash[i]).toBe(b.launch.peakCashNeed)
      }
    }
  })
  it('the tornado has no swing and its base matches the deterministic result', () => {
    const b = city('hyderabad').economics.base
    const t = tornado(b.inputs, b.deliveryCost, zero)
    expect(t.bars.every((x) => x.swing === 0)).toBe(true)
    expect(t.basePayback).toBe(b.launch.paybackMonth)
  })
})

describe('reproducibility', () => {
  it('same seed and inputs give identical results; a different seed gives different draws', () => {
    const a = run('pune', small).s
    const b = run('pune', small).s
    expect(Array.from(a.cum36)).toEqual(Array.from(b.cum36))
    expect(Array.from(a.payback)).toEqual(Array.from(b.payback))
    const c = run('pune', { ...small, seed: 7 }).s
    expect(Array.from(c.cum36)).not.toEqual(Array.from(a.cum36))
  })
})

describe('probabilities', () => {
  it('unsuccessful draws stay in the denominator and the outcome shares add up to 1', () => {
    fc.assert(
      fc.property(arbConfig, fc.constantFrom<CityId>('hyderabad', 'pune', 'kolkata'), (cfg, id) => {
        const { s, sum } = run(id, cfg)
        const o = sum.outcomes
        expect(o.paidBack.p + o.beyondHorizon.p + o.noRecovery.p).toBeCloseTo(1, 12)
        for (const t of sum.targets) {
          let k = 0
          for (let i = 0; i < s.n; i++) if (s.payback[i] > 0 && s.payback[i] <= t.months) k++
          expect(t.prob.p).toBe(k / s.n) // denominator is every draw, including those that never pay back
        }
        expect(sum.curve[HORIZON]).toBeCloseTo(o.paidBack.p, 12)
      }),
    )
  })
  it('the cumulative payback curve is non-decreasing and every probability is in [0, 1]', () => {
    fc.assert(
      fc.property(arbConfig, (cfg) => {
        const { sum } = run('kolkata', cfg)
        for (let m = 1; m < sum.curve.length; m++) expect(sum.curve[m]).toBeGreaterThanOrEqual(sum.curve[m - 1])
        const ps = [...sum.curve, ...sum.targets.map((t) => t.prob.p), sum.positiveContribution.p, sum.operatingProfit.p, sum.downside.lossAt36.p]
        expect(ps.every((p) => p >= 0 && p <= 1)).toBe(true)
        for (const t of sum.targets) expect(t.prob.lo <= t.prob.p && t.prob.p <= t.prob.hi).toBe(true)
      }),
    )
  })
  it('conditional percentiles use only draws that paid back, and are labelled by their count', () => {
    const { s, sum } = run('hyderabad', DEFAULT_RISK_CONFIG)
    const paid = Array.from(s.payback).filter((x) => x > 0)
    expect(sum.conditionalPayback!.n).toBe(paid.length)
    expect(sum.conditionalPayback!.p10).toBeLessThanOrEqual(sum.conditionalPayback!.p50)
    expect(sum.conditionalPayback!.p50).toBeLessThanOrEqual(sum.conditionalPayback!.p90)
  })
})

describe('input validation', () => {
  const bad: [string, RiskConfig][] = [
    ['NaN spread', { ...small, spreads: { ...small.spreads, demand: Number.NaN } }],
    ['negative spread', { ...small, spreads: { ...small.spreads, cac: -0.1 } }],
    ['spread above limit', { ...small, spreads: { ...small.spreads, aov: 0.9 } }],
    ['too few draws', { ...small, draws: 10 }],
    ['fractional draws', { ...small, draws: 1500.5 }],
    ['negative seed', { ...small, seed: -1 }],
    ['correlation of 1', { ...small, correlations: [{ a: 'demand', b: 'aov', rho: 1, why: '' }] }],
    ['correlation NaN', { ...small, correlations: [{ a: 'demand', b: 'aov', rho: Number.NaN, why: '' }] }],
    ['self-correlation', { ...small, correlations: [{ a: 'demand', b: 'demand', rho: 0.5, why: '' }] }],
    ['duplicate pair', { ...small, correlations: [{ a: 'demand', b: 'aov', rho: 0.2, why: '' }, { a: 'aov', b: 'demand', rho: 0.3, why: '' }] }],
    ['unknown variable', { ...small, correlations: [{ a: 'weather' as RiskVariable, b: 'aov', rho: 0.2, why: '' }] }],
    ['contradictory correlations', { ...small, correlations: [
      { a: 'demand', b: 'aov', rho: 0.9, why: '' }, { a: 'aov', b: 'cac', rho: 0.9, why: '' }, { a: 'demand', b: 'cac', rho: -0.9, why: '' },
    ] }],
  ]
  it.each(bad)('rejects %s', (_, cfg) => {
    expect(configProblems(cfg).length).toBeGreaterThan(0)
    expect(() => sampleNormals(cfg)).toThrow()
  })
  it('accepts the defaults', () => expect(configProblems(DEFAULT_RISK_CONFIG)).toEqual([]))
  it('a correlation set is accepted exactly when its matrix is positive definite', () => {
    const pairs = RISK_VARIABLES.flatMap((a, i) => RISK_VARIABLES.slice(i + 1).map((b) => [a, b] as const))
    fc.assert(
      fc.property(fc.array(fc.double({ min: -0.95, max: 0.95, noNaN: true }), { minLength: pairs.length, maxLength: pairs.length }), (rhos) => {
        const corr = pairs.map(([a, b], i) => ({ a, b, rho: rhos[i], why: '' }))
        expect(correlationProblems(corr).length === 0).toBe(cholesky(buildMatrix(corr)) !== null)
      }),
      { numRuns: 200 },
    )
  })
  it('sampled normals carry the requested correlations', () => {
    const x = sampleNormals({ ...DEFAULT_RISK_CONFIG, draws: 20000 })
    const corr = (a: Float64Array, b: Float64Array) => {
      const n = a.length
      let sa = 0, sb = 0, sab = 0, saa = 0, sbb = 0
      for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; sab += a[i] * b[i]; saa += a[i] ** 2; sbb += b[i] ** 2 }
      return (sab / n - (sa / n) * (sb / n)) / Math.sqrt((saa / n - (sa / n) ** 2) * (sbb / n - (sb / n) ** 2))
    }
    for (const p of DEFAULT_RISK_CONFIG.correlations) expect(corr(x[p.a], x[p.b])).toBeCloseTo(p.rho, 1)
    expect(Math.abs(corr(x.aov, x.cac))).toBeLessThan(0.03)
  })
})

describe('physically possible values only', () => {
  it('extreme spreads still give positive quantities, rates in (0, 1), ramp within 1–36 and finite results', () => {
    const extreme: RiskConfig = { ...small, spreads: Object.fromEntries(RISK_VARIABLES.map((v) => [v, SPREAD_LIMITS[v].max])) as Record<RiskVariable, number> }
    for (const id of ['hyderabad', 'mumbai'] as CityId[]) {
      const b = city(id).economics.base
      const d = sampleDraws(extreme, b.inputs.returnRate)
      for (let i = 0; i < extreme.draws; i++) {
        expect(d.demand[i] > 0 && d.aov[i] > 0 && d.deliveryCost[i] > 0 && d.cac[i] > 0 && d.ramp[i] > 0).toBe(true)
        expect(d.returnRate[i] > 0 && d.returnRate[i] < 1).toBe(true)
      }
      expect(simulate(b.inputs, b.deliveryCost, d).invalid).toBe(0)
    }
  })
  it('marginals have the stated medians and spreads', () => {
    const d = sampleDraws({ ...DEFAULT_RISK_CONFIG, draws: 20000 }, 0.16)
    const logs = Array.from(d.demand, Math.log).sort((a, b) => a - b)
    expect(logs[10000]).toBeCloseTo(0, 1)
    const m = logs.reduce((a, b) => a + b, 0) / logs.length
    const sd = Math.sqrt(logs.reduce((a, b) => a + (b - m) ** 2, 0) / (logs.length - 1))
    expect(sd).toBeCloseTo(DEFAULT_RISK_CONFIG.spreads.demand, 2)
    expect(Array.from(d.returnRate).sort((a, b) => a - b)[10000]).toBeCloseTo(0.16, 2)
  })
  it('refuses a return-rate spread when the base rate is 0 or 1', () => {
    expect(() => toDraws(sampleNormals(small), small, 0)).toThrow()
    expect(() => toDraws(sampleNormals(small), small, 1)).toThrow()
  })
})

describe('sensitivity', () => {
  const { s, b } = run('hyderabad', DEFAULT_RISK_CONFIG)
  it('global sensitivity has the expected signs and valid ranges', () => {
    const g = globalSensitivity(s)
    expect(g.srrc.demand!).toBeGreaterThan(0)
    expect(g.srrc.aov!).toBeGreaterThan(0)
    expect(g.srrc.returnRate!).toBeLessThan(0)
    expect(g.srrc.deliveryCost!).toBeLessThan(0)
    expect(g.srrc.cac!).toBeLessThan(0)
    expect(g.r2 > 0 && g.r2 <= 1).toBe(true)
    for (const v of RISK_VARIABLES) expect(g.firstOrder[v]! >= 0 && g.firstOrder[v]! <= 1).toBe(true)
  })
  it('average ranks handle ties', () => expect(Array.from(ranks([3, 1, 3, 2]))).toEqual([3.5, 1, 3.5, 2]))
  it('tornado bars are sorted by swing', () => {
    const t = tornado(b.inputs, b.deliveryCost, DEFAULT_RISK_CONFIG)
    for (let i = 1; i < t.bars.length; i++) expect(t.bars[i - 1].swing).toBeGreaterThanOrEqual(t.bars[i].swing)
  })
  it('break-even points are where the outcome actually flips', () => {
    const base1 = { demand: 1, aov: 1, returnRate: b.inputs.returnRate, deliveryCost: 1, cac: 1, ramp: 1 }
    const be = breakEvens(b.inputs, b.deliveryCost, 18)
    const ret = be.find((x) => x.variable === 'returnRate')!
    expect(evaluate(b.inputs, b.deliveryCost, { ...base1, returnRate: ret.forContribution! - 1e-6 }).contribution).toBeGreaterThan(0)
    expect(evaluate(b.inputs, b.deliveryCost, { ...base1, returnRate: ret.forContribution! + 1e-6 }).contribution).toBeLessThanOrEqual(0)
    const dem = be.find((x) => x.variable === 'demand')!
    if (dem.forPayback !== null) {
      const ok = (m: number) => { const r = evaluate(b.inputs, b.deliveryCost, { ...base1, demand: m }); return r.payback !== null && r.payback <= 18 }
      expect(ok(dem.forPayback * 1.001)).toBe(true)
      expect(ok(dem.forPayback * 0.999)).toBe(false)
    }
    expect(be.find((x) => x.variable === 'cac')!.forContribution).toBeNull() // CAC doesn't change per-order contribution
  })
})

describe('convergence diagnostics', () => {
  it('the last checkpoint equals the reported estimate and the batch-means error agrees with the binomial error', () => {
    const { sum } = run('hyderabad', DEFAULT_RISK_CONFIG)
    const last = sum.convergence.checkpoints.at(-1)!
    expect(last.n).toBe(10000)
    expect(last.p).toBe(sum.targets.find((t) => t.months === 18)!.prob.p)
    const binom = last.se
    expect(sum.convergence.batchSe).toBeGreaterThan(binom / 3)
    expect(sum.convergence.batchSe).toBeLessThan(binom * 3)
  })
})

describe('financial-risk gate', () => {
  const summaries = Object.fromEntries(model.cities.map((c) => [c.id, run(c.id, small).sum]))
  it('is off by default and then leaves every decision unchanged', () => {
    expect(DEFAULT_RISK_GATE.enabled).toBe(false)
    for (const c of model.cities) {
      const r = riskAdjustedDecision(c.decision, summaries[c.id], DEFAULT_RISK_GATE)
      expect(r.adjusted).toBe(c.decision)
      expect(r.changed).toBe(false)
    }
  })
  it('Pune can never become Launch, whatever the simulation says', () => {
    fc.assert(
      fc.property(arbConfig, fc.constantFrom(12, 18, 24, 36) as fc.Arbitrary<12 | 18 | 24 | 36>, fc.double({ min: 0, max: 1, noNaN: true }), fc.boolean(), (cfg, t, minP, enabled) => {
        const r = riskAdjustedDecision(city('pune').decision, run('pune', cfg).sum, { enabled, targetMonths: t, minProbability: minP })
        expect(r.adjusted.decision).toBe('Hold')
        expect(r.adjusted.checks[0].pass).toBe(false) // the evidence failure is still there
      }),
    )
  })
  it('Hyderabad stays eligible for validation only: Launch keeps its meaning or falls to Hold', () => {
    fc.assert(
      fc.property(fc.constantFrom(12, 18, 24, 36) as fc.Arbitrary<12 | 18 | 24 | 36>, fc.double({ min: 0, max: 1, noNaN: true }), (t, minP) => {
        const r = riskAdjustedDecision(city('hyderabad').decision, summaries.hyderabad, { enabled: true, targetMonths: t, minProbability: minP })
        expect(['Launch', 'Hold']).toContain(r.adjusted.decision)
        if (r.adjusted.decision === 'Launch') expect(r.adjusted.reason).toMatch(/eligible for launch validation.*go\/no-go/i)
        else expect(r.adjusted.reason).toContain(city('hyderabad').decision.reason)
      }),
    )
  })
  it('a strict gate puts Hyderabad on Hold and shows the original decision separately', () => {
    const r = riskAdjustedDecision(city('hyderabad').decision, summaries.hyderabad, { enabled: true, targetMonths: 12, minProbability: 0.99 })
    expect(r.original.decision).toBe('Launch')
    expect(r.adjusted.decision).toBe('Hold')
    expect(r.changed).toBe(true)
  })
  it('never touches evidence confidence or the day-15 gate', () => {
    const hyd = city('hyderabad')
    const before = { demo: hyd.demoConfidence!.confidence, verified: hyd.verifiedConfidence!.confidence, gate: gateCriteria(hyd, newPlaybook(AS_OF), DEFAULT_THRESHOLDS) }
    riskAdjustedDecision(hyd.decision, summaries.hyderabad, { enabled: true, targetMonths: 36, minProbability: 0 })
    expect(hyd.demoConfidence!.confidence).toBe(before.demo)
    expect(hyd.verifiedConfidence!.confidence).toBe(0)
    expect(gateCriteria(hyd, newPlaybook(AS_OF), DEFAULT_THRESHOLDS)).toEqual(before.gate)
  })
  it('existing cities have no payback check, so the gate never changes them', () => {
    for (const id of ['delhi', 'mumbai', 'bengaluru'] as CityId[]) {
      expect(summaries[id].paybackApplies).toBe(false)
      const r = riskAdjustedDecision(city(id).decision, summaries[id], { enabled: true, targetMonths: 12, minProbability: 1 })
      expect(r.adjusted.decision).toBe(city(id).decision.decision)
    }
  })
})
