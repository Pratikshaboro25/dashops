// Phase 1.1 corrections. Earlier test files are untouched.
import { describe, expect, it } from 'vitest'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import type { CityId, EconomicsInputs } from '@/data/types'
import { buildModel, syncFromOps } from '@/lib/model'
import { DEFAULT_RISK_CONFIG, RISK_VARIABLES, type RiskConfig, type RiskVariable } from '@/risk/assumptions'
import { DEFAULT_RISK_GATE, riskAdjustedDecision } from '@/risk/gate'
import { HORIZON, sampleDraws, simulate, summarise } from '@/risk/montecarlo'

const ops = generateOps()
const economics = Object.fromEntries(Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)])) as Record<CityId, EconomicsInputs>
const model = buildModel({ presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY, economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops }, AS_OF)
const city = (id: CityId) => model.cities.find((c) => c.id === id)!
const run = (id: CityId, cfg: RiskConfig) => {
  const b = city(id).economics.base
  const s = simulate(b.inputs, b.deliveryCost, sampleDraws(cfg, b.inputs.returnRate))
  return { s, sum: summarise(s, b.inputs.launchInvestment), b }
}

describe('profitability outputs with explicit horizons', () => {
  it('"any profitable month within 36" counts every draw and matches the engine', () => {
    for (const id of ['hyderabad', 'kolkata', 'mumbai'] as CityId[]) {
      const { s, sum } = run(id, { ...DEFAULT_RISK_CONFIG, draws: 3000 })
      let k = 0
      for (let i = 0; i < s.n; i++) if (s.firstProfitable[i] > 0) k++
      expect(sum.profitableWithin36.p).toBe(k / s.n)
      expect(sum.profitableWithin36.p).toBeGreaterThanOrEqual(0)
      expect(sum.profitableWithin36.p).toBeLessThanOrEqual(1)
    }
  })
  it('at zero spread it equals the deterministic first profitable month', () => {
    const zero = { ...DEFAULT_RISK_CONFIG, draws: 1000, spreads: Object.fromEntries(RISK_VARIABLES.map((v) => [v, 0])) as Record<RiskVariable, number> }
    for (const c of model.cities) {
      const { sum, b } = run(c.id, zero)
      expect(sum.profitableWithin36.p).toBe(b.launch.firstProfitableMonth !== null ? 1 : 0)
      expect(sum.operatingProfit.p).toBe(b.monthly.operatingProfit > 0 ? 1 : 0)
      expect(sum.positiveContribution.p).toBe(b.perOrder.contribution > 0 ? 1 : 0)
      // a mean of 1,000 identical values differs from the value only by summation rounding
      expect(Math.abs(sum.contributionPerOrder.mean - b.perOrder.contribution) / Math.abs(b.perOrder.contribution)).toBeLessThan(1e-12)
    }
  })
})

describe('extrapolation beyond the horizon', () => {
  it('uses 36 + ceil(deficit / steady-state profit) and only for draws with positive steady-state profit', () => {
    const { s, sum } = run('kolkata', DEFAULT_RISK_CONFIG)
    const months: number[] = []
    for (let i = 0; i < s.n; i++) if (s.payback[i] === 0 && s.steadyProfit[i] > 0) months.push(HORIZON + Math.ceil(-s.cum36[i] / s.steadyProfit[i]))
    months.sort((a, b) => a - b)
    expect(months.length / s.n).toBe(sum.outcomes.beyondHorizon.p)
    expect(months.every((m) => m > HORIZON)).toBe(true)
    expect(sum.outcomes.beyondHorizonMedianMonth).toBe(months.length % 2 ? months[(months.length - 1) / 2] : (months[months.length / 2 - 1] + months[months.length / 2]) / 2)
    // the extrapolation never enters a payback probability
    expect(sum.targets.find((t) => t.months === 36)!.prob.p).toBe(sum.outcomes.paidBack.p)
  })
})

describe('financial-risk gate at its default 60% threshold', () => {
  const on = { ...DEFAULT_RISK_GATE, enabled: true }
  const summaries = Object.fromEntries(model.cities.map((c) => [c.id, run(c.id, DEFAULT_RISK_CONFIG).sum]))
  it('uses 18 months and 60% by default', () => {
    expect(DEFAULT_RISK_GATE).toEqual({ enabled: false, targetMonths: 18, minProbability: 0.6 })
  })
  it('with default assumptions, Hyderabad (57.8% < 60%) moves to Hold; the rule-engine decision is kept separately', () => {
    const p = summaries.hyderabad.targets.find((t) => t.months === 18)!.prob.p
    expect(p).toBeCloseTo(0.578, 3)
    const r = riskAdjustedDecision(city('hyderabad').decision, summaries.hyderabad, on)
    expect(r.original.decision).toBe('Launch')
    expect(r.adjusted.decision).toBe('Hold')
    expect(r.adjusted.reason).toContain('P(payback ≤ 18 months) ≥ 60%')
    expect(r.adjusted.reason).toContain(city('hyderabad').decision.reason)
  })
  it('Pune and Kolkata stay Hold; existing cities are unchanged', () => {
    for (const c of model.cities) {
      const r = riskAdjustedDecision(c.decision, summaries[c.id], on)
      if (c.track === 'existing') expect(r.adjusted.decision).toBe(c.decision.decision)
      if (c.id === 'pune' || c.id === 'kolkata') expect(r.adjusted.decision).toBe('Hold')
    }
  })
  it('the Hyderabad result is not an artefact of one seed', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const sum = run('hyderabad', { ...DEFAULT_RISK_CONFIG, seed }).sum
      const p = sum.targets.find((t) => t.months === 18)!.prob.p
      expect(p).toBeGreaterThan(0.55)
      expect(p).toBeLessThan(0.6)
      expect(riskAdjustedDecision(city('hyderabad').decision, sum, on).adjusted.decision).toBe('Hold')
    }
  })
})
