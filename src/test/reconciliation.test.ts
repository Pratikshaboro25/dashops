// Cross-module checks: the same number must agree wherever it appears, and assumptions must move decisions.
import { describe, expect, it } from 'vitest'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import type { CityId, EconomicsInputs } from '@/data/types'
import { monthly } from '@/lib/economics'
import { buildModel, lastNDays, syncFromOps, type ModelInput } from '@/lib/model'
import { contributionFromOps, totals } from '@/lib/ops'

const ops = generateOps()
const economics = Object.fromEntries(
  Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)]),
) as Record<CityId, EconomicsInputs>
const input: ModelInput = {
  presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY,
  economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops,
}
const model = buildModel(input, AS_OF)
const city = (m: ReturnType<typeof buildModel>, id: CityId) => m.cities.find((c) => c.id === id)!
const EXISTING: CityId[] = ['delhi', 'mumbai', 'bengaluru']

describe('reconciliation across modules', () => {
  it('synced daily orders are delivered orders from the last 30 days', () => {
    for (const id of EXISTING) {
      const rows = lastNDays(ops.filter((r) => r.city === id), 30)
      expect(economics[id].dailyOrders).toBe(Math.round(totals(rows).fulfilled / 30))
    }
  })

  it('profitability contribution matches the operations view for the same 30 days (within 1%)', () => {
    for (const id of EXISTING) {
      const c = city(model, id)
      const rows = lastNDays(ops.filter((r) => r.city === id), 30)
      const opsView = contributionFromOps(rows, economics[id], c.delivery.costPerDelivery)!.total
      const econView = c.economics.base.monthly.contribution
      expect(Math.abs(econView - opsView) / opsView).toBeLessThan(0.01)
    }
  })

  it('profitability uses the delivery model cost per delivery', () => {
    for (const c of model.cities) expect(c.economics.base.perOrder.forwardDelivery).toBeCloseTo(c.delivery.costPerDelivery)
  })

  it('base scenario equals the raw inputs, and best ≥ base ≥ worst for every city', () => {
    for (const c of model.cities) {
      const raw = monthly(economics[c.id], c.delivery.costPerDelivery).operatingProfit
      expect(c.economics.base.monthly.operatingProfit).toBeCloseTo(raw)
      expect(c.economics.best.monthly.operatingProfit).toBeGreaterThan(c.economics.base.monthly.operatingProfit)
      expect(c.economics.base.monthly.operatingProfit).toBeGreaterThan(c.economics.worst.monthly.operatingProfit)
    }
  })

  it('the decision engine sees the same profit sign as the profitability page', () => {
    const mumbai = city(model, 'mumbai')
    expect(mumbai.economics.base.monthly.operatingProfit).toBeLessThan(0)
    expect(mumbai.decision.checks.find((x) => x.rule === 'Monthly operating profit')!.pass).toBe(false)
  })

  it('return-rate alert impact equals the profit change from hitting the target', () => {
    const mumbai = city(model, 'mumbai')
    const alert = mumbai.alerts.find((a) => a.kpi === 'returnRate')!
    const base = mumbai.economics.base
    const atValue = monthly({ ...base.inputs, returnRate: alert.value / 100 }, base.deliveryCost).operatingProfit
    const atTarget = monthly({ ...base.inputs, returnRate: 0.15 }, base.deliveryCost).operatingProfit
    expect(alert.impact!.monthly!).toBeCloseTo(atTarget - atValue, 0)
    expect(alert.impact!.monthly!).toBeGreaterThan(0)
  })

  it('delivery alerts are costed only when the delivery model shows a rider gap', () => {
    const blr = city(model, 'bengaluru')
    const sla = blr.alerts.find((a) => a.kpi === 'dashSla')!
    expect(sla.impact!.monthly!).toBeLessThan(0) // a cost to fix
    const fixed = buildModel({ ...input, delivery: { ...SEED_DELIVERY, bengaluru: { ...SEED_DELIVERY.bengaluru, ridersAtPeak: 60 } } }, AS_OF)
    expect(city(fixed, 'bengaluru').alerts.find((a) => a.kpi === 'dashSla')!.impact!.monthly).toBeNull()
  })
})

describe('assumptions change recommendations', () => {
  it('seed decisions', () => {
    expect(model.cities.map((c) => [c.id, c.decision.decision])).toEqual([
      ['delhi', 'Scale'], ['mumbai', 'Fix'], ['bengaluru', 'Fix'], ['hyderabad', 'Launch'], ['pune', 'Hold'], ['kolkata', 'Hold'],
    ])
  })

  it('lowering the confidence bar makes Pune eligible too', () => {
    const m = buildModel({ ...input, thresholds: { ...DEFAULT_THRESHOLDS, launchMinConfidence: 65 } }, AS_OF)
    expect(city(m, 'pune').decision.decision).toBe('Launch')
    expect(m.launchCity!.id).toBe('hyderabad') // still the highest ranked
  })

  it('raising the score bar to 90 removes every launch', () => {
    expect(buildModel({ ...input, thresholds: { ...DEFAULT_THRESHOLDS, launchMinScore: 90 } }, AS_OF).launchCity).toBeNull()
  })

  it('a higher launch investment pushes payback past the limit', () => {
    const e = { ...economics, hyderabad: { ...economics.hyderabad, launchInvestment: 120_000_000 } }
    const h = city(buildModel({ ...input, economics: e }, AS_OF), 'hyderabad')
    expect(h.decision.decision).toBe('Hold')
    expect(h.decision.reason).toMatch(/payback/i)
  })

  it('slower Hyderabad riders make delivery infeasible and the city Holds', () => {
    const d = { ...SEED_DELIVERY, hyderabad: { ...SEED_DELIVERY.hyderabad, peakSpeedKmh: 8 } }
    const h = city(buildModel({ ...input, delivery: d }, AS_OF), 'hyderabad')
    expect(h.decision.decision).toBe('Hold')
    expect(h.decision.reason).toMatch(/delivery/i)
  })

  it('Mumbai moves from Fix when costs and the return threshold change', () => {
    const e = { ...economics, mumbai: { ...economics.mumbai, fixedCostsMonthly: 2_000_000 } }
    const k = DEFAULT_KPIS.map((x) => (x.key === 'returnRate' ? { ...x, target: 25, critical: 30 } : x))
    const m = city(buildModel({ ...input, economics: e, kpis: k }, AS_OF), 'mumbai')
    expect(m.decision.decision).not.toBe('Fix')
  })

  it('reweighting to operating cost only changes the ranking', () => {
    const w = { demand: 0, demographics: 0, purchasingPower: 0, logistics: 0, competition: 0, operatingCost: 100, growth: 0 }
    expect(buildModel({ ...input, weights: w }, AS_OF).ranked[0].id).toBe('kolkata')
  })
})
