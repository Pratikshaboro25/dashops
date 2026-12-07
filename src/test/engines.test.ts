import { describe, expect, it } from 'vitest'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS, PARAMS } from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import type { CityId, EconomicsInputs, Weights } from '@/data/types'
import { evidenceConfidence, monthsBetween, recencyScore } from '@/lib/confidence'
import { decideCandidate, decideExisting } from '@/lib/decisions'
import { deliveryFeasibility } from '@/lib/delivery'
import { applyScenario, launchProjection, leverImpacts, monthly, perOrder } from '@/lib/economics'
import { buildModel, syncFromOps } from '@/lib/model'
import { kpiStatus } from '@/lib/ops'
import { readiness, scheduleConflicts, TEMPLATE_TASKS } from '@/lib/playbook'
import { normalize, opportunityScore, weightsValid } from '@/lib/scoring'

const def = (k: string) => PARAMS.find((p) => p.key === k)!

describe('scoring', () => {
  it('normalizes against the benchmark range and clamps', () => {
    expect(normalize(55, def('demand'))).toBeCloseTo(50) // (55-20)/(90-20)
    expect(normalize(10, def('demand'))).toBe(0)
    expect(normalize(200, def('demand'))).toBe(100)
  })
  it('reverse-scores unfavourable factors', () => {
    expect(normalize(0, def('competition'))).toBe(100)
    expect(normalize(5, def('competition'))).toBe(0)
    expect(normalize(130, def('operatingCost'))).toBe(0)
  })
  it('refuses to score when weights do not total 100', () => {
    const bad: Weights = { ...DEFAULT_WEIGHTS, demand: 30 }
    expect(weightsValid(bad)).toBe(false)
    expect(opportunityScore(SEED_INDICATORS[0].values, bad)).toBeNull()
  })
  it('gives 100 when every factor is at its best and 0 at its worst', () => {
    const best = Object.fromEntries(PARAMS.map((p) => [p.key, p.higherIsBetter ? p.max : p.min])) as any
    const worst = Object.fromEntries(PARAMS.map((p) => [p.key, p.higherIsBetter ? p.min : p.max])) as any
    expect(opportunityScore(best, DEFAULT_WEIGHTS)!.score).toBeCloseTo(100)
    expect(opportunityScore(worst, DEFAULT_WEIGHTS)!.score).toBeCloseTo(0)
  })
  it('ranking changes when weights change', () => {
    const [hyd, pune] = SEED_INDICATORS
    const cheapFirst: Weights = { demand: 0, demographics: 0, purchasingPower: 0, logistics: 0, competition: 0, operatingCost: 100, growth: 0 }
    expect(opportunityScore(hyd.values, DEFAULT_WEIGHTS)!.score).toBeGreaterThan(opportunityScore(pune.values, DEFAULT_WEIGHTS)!.score)
    const kol = SEED_INDICATORS[2]
    expect(opportunityScore(kol.values, cheapFirst)!.score).toBeGreaterThan(opportunityScore(hyd.values, cheapFirst)!.score)
  })
})

describe('evidence confidence', () => {
  it('handles dates and recency decay', () => {
    expect(monthsBetween('2026-12-07', '2026-12-07')).toBeCloseTo(0)
    expect(recencyScore(6)).toBe(1)
    expect(recencyScore(24)).toBeCloseTo(0.5)
    expect(recencyScore(40)).toBe(0)
    expect(recencyScore(null)).toBe(0)
  })
  it('is 100 for recent official data and 0 for assumptions only', () => {
    const all = (tier: any, date: string | null, simulated = true, url: string | null = null) =>
      Object.fromEntries(PARAMS.map((p) => [p.key, { tier, date, url, simulated }])) as any
    // Demonstration basis scores simulated evidence as if real; verified basis needs real, linked sources
    expect(evidenceConfidence(all('official', '2026-10'), DEFAULT_WEIGHTS, AS_OF, 'demonstration').confidence).toBeCloseTo(100)
    expect(evidenceConfidence(all('official', '2026-10'), DEFAULT_WEIGHTS, AS_OF, 'verified').confidence).toBe(0)
    expect(evidenceConfidence(all('official', '2026-10', false, 'https://data.gov.in/x'), DEFAULT_WEIGHTS, AS_OF, 'verified').confidence).toBeCloseTo(100)
    const none = evidenceConfidence(all('assumption', null), DEFAULT_WEIGHTS, AS_OF)
    expect(none.confidence).toBe(0)
    expect(none.gaps).toHaveLength(7)
  })
})

describe('delivery feasibility', () => {
  const d = SEED_DELIVERY.delhi
  it('computes the last-mile budget and radius', () => {
    const r = deliveryFeasibility(d)
    expect(r.lastMileBudgetMin).toBe(30) // 60 - (5+10+5+10)
    expect(r.radiusPeakKm).toBeCloseTo(9) // 30/60 × 18
  })
  it('computes riders needed from round-trip time', () => {
    const r = deliveryFeasibility(d)
    // avg distance 4 km; round trip at 18 km/h = 26.67 + 3 handover + 0.2×15 try-at-home = 32.67 min
    expect(r.roundTripPeakMin).toBeCloseTo(32.667, 2)
    expect(r.ridersNeeded).toBe(Math.ceil((75 * 32.667) / 60 / 0.8)) // 80% utilization
  })
  it('fails safely when stages use up the whole SLA', () => {
    const r = deliveryFeasibility({ ...d, bufferMin: 50 })
    expect(r.lastMileBudgetMin).toBe(-10)
    expect(r.radiusPeakKm).toBe(0)
    expect(r.feasible).toBe(false)
    expect(r.bottleneck).toBe('Time budget')
  })
  it('fails safely with zero speed', () => {
    const r = deliveryFeasibility({ ...d, peakSpeedKmh: 0 })
    expect(r.feasible).toBe(false)
    expect(Number.isFinite(r.costPerDelivery)).toBe(true)
  })
})

describe('economics', () => {
  const i: EconomicsInputs = {
    dailyOrders: 100, aov: 1000, discountRate: 0.1, cogsPct: 0.5, packaging: 20, forwardDelivery: null,
    tryAtHomeCost: 10, returnRate: 0.2, exchangeRate: 0.1, reverseCost: 100, recoveryRate: 0.5, cac: 500,
    newCustomersPerMonth: 100, fixedCostsMonthly: 500_000, launchInvestment: 1_000_000, rampMonths: 1,
  }
  it('matches a hand calculation per order', () => {
    const p = perOrder(i, 50)
    expect(p.netRevenue).toBeCloseTo(720) // 1000 × 0.9 × 0.8
    expect(p.netCogs).toBeCloseTo(450) // 500 × (1 − 0.2 × 0.5)
    expect(p.returnsAndExchanges).toBeCloseTo(35) // 0.2×100 + 0.1×(100+50)
    expect(p.contribution).toBeCloseTo(155) // 720 − 450 − 20 − 50 − 10 − 35
  })
  it('matches a hand calculation per month, incl. break-even', () => {
    const m = monthly(i, 50)
    expect(m.monthlyOrders).toBe(3000)
    expect(m.grossSales).toBe(3_000_000)
    expect(m.cacSpend).toBe(50_000)
    expect(m.operatingProfit).toBeCloseTo(3000 * 155 - 50_000 - 500_000) // −85,000
    expect(m.breakEvenDailyOrders).toBe(Math.ceil(550_000 / (30 * 155))) // 119
  })
  it('has no finite break-even when contribution is not positive', () => {
    expect(monthly({ ...i, aov: 100 }, 50).breakEvenDailyOrders).toBeNull()
  })
  it('uses the override delivery cost when given', () => {
    expect(perOrder({ ...i, forwardDelivery: 80 }, 50).forwardDelivery).toBe(80)
  })
  it('keeps operating break-even and investment payback separate', () => {
    const good = { ...i, dailyOrders: 200 } // profit 200×30×155 − 550k = 380k / month
    const p = launchProjection(good, 50)
    expect(p.firstProfitableMonth).toBe(1)
    expect(p.paybackMonth).toBe(3) // −1M + 3×380k ≥ 0
    expect(p.peakCashNeed).toBe(1_000_000)
  })
  it('reports no payback when the city never becomes profitable', () => {
    const p = launchProjection({ ...i, dailyOrders: 50 }, 50)
    expect(p.paybackMonth).toBeNull()
    expect(p.firstProfitableMonth).toBeNull()
  })
  it('scenarios move inputs in the expected direction', () => {
    const worst = applyScenario(i, DEFAULT_SCENARIOS.worst, 50)
    expect(worst.inputs.dailyOrders).toBeLessThan(i.dailyOrders)
    expect(worst.inputs.returnRate).toBeGreaterThan(i.returnRate)
    expect(worst.deliveryCost).toBeGreaterThan(50)
    expect(applyScenario({ ...i, returnRate: 0.99 }, DEFAULT_SCENARIOS.worst, 50).inputs.returnRate).toBe(1)
  })
  it('levers all improve profit', () => {
    const l = leverImpacts(i, 50, { returnRatePts: 3, deliveryCostPct: 10, aovPct: 5, ordersPct: 10 })
    l.items.forEach((x) => expect(x.delta).toBeGreaterThan(0))
  })
})

describe('KPI status', () => {
  const onTime = DEFAULT_KPIS.find((k) => k.key === 'onTime')!
  const returns = DEFAULT_KPIS.find((k) => k.key === 'returnRate')!
  it('classifies above-target KPIs', () => {
    expect(kpiStatus(96, onTime)).toBe('ok')
    expect(kpiStatus(92, onTime)).toBe('warning')
    expect(kpiStatus(82, onTime)).toBe('critical')
    expect(kpiStatus(null, onTime)).toBe('no data')
  })
  it('classifies below-target KPIs', () => {
    expect(kpiStatus(14, returns)).toBe('ok')
    expect(kpiStatus(17, returns)).toBe('warning')
    expect(kpiStatus(21, returns)).toBe('critical')
  })
})

describe('decision rules', () => {
  const alert = (status: 'warning' | 'critical') =>
    ({ kpi: 'onTime', label: 'On-time delivery', status, value: 0, target: 95, priority: 'P1', dueInHours: 48, causes: [] }) as any
  it('existing: critical breach beats profit', () => {
    expect(decideExisting({ hasOpsData: true, alerts: [alert('critical')], operatingProfit: 1e6 }).decision).toBe('Fix')
  })
  it('existing: loss means Fix even without alerts', () => {
    expect(decideExisting({ hasOpsData: true, alerts: [], operatingProfit: -1 }).decision).toBe('Fix')
  })
  it('existing: warnings only means Hold; clean means Scale', () => {
    expect(decideExisting({ hasOpsData: true, alerts: [alert('warning')], operatingProfit: 1 }).decision).toBe('Hold')
    expect(decideExisting({ hasOpsData: true, alerts: [], operatingProfit: 1 }).decision).toBe('Scale')
  })
  const pass = { score: 90, confidence: 90, contributionPerOrder: 100, paybackMonth: 10, deliveryFeasible: true, deliveryBottleneck: null }
  it('candidate: all checks pass means Launch', () => {
    expect(decideCandidate(pass, DEFAULT_THRESHOLDS).decision).toBe('Launch')
  })
  it('candidate: evidence is checked before score', () => {
    const r = decideCandidate({ ...pass, confidence: 50, score: 50 }, DEFAULT_THRESHOLDS)
    expect(r.decision).toBe('Hold')
    expect(r.reason).toMatch(/evidence/i)
  })
  it('candidate: slow payback or infeasible delivery means Hold', () => {
    expect(decideCandidate({ ...pass, paybackMonth: 30 }, DEFAULT_THRESHOLDS).decision).toBe('Hold')
    expect(decideCandidate({ ...pass, paybackMonth: null }, DEFAULT_THRESHOLDS).decision).toBe('Hold')
    expect(decideCandidate({ ...pass, deliveryFeasible: false, deliveryBottleneck: 'x' }, DEFAULT_THRESHOLDS).decision).toBe('Hold')
  })
})

describe('playbook', () => {
  it('template has no dependency scheduling conflicts', () => {
    expect(scheduleConflicts(TEMPLATE_TASKS)).toEqual([])
  })
  it('readiness combines tasks and criteria 50/50', () => {
    const tasks = TEMPLATE_TASKS.map((t) => ({ ...t, status: 'Done' as const }))
    const r = readiness(tasks, [{ label: 'a', pass: true, detail: '' }, { label: 'b', pass: false, detail: '' }])
    expect(r.score).toBe(75)
    expect(r.go).toBe(false)
  })
})

describe('integrated model with seed data', () => {
  const ops = generateOps()
  const economics = Object.fromEntries(
    Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)]),
  ) as Record<CityId, EconomicsInputs>
  const input = {
    presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY,
    economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops,
  }
  it('classifies cities by retail presence', () => {
    const m = buildModel(input, AS_OF)
    expect(m.existing.map((c) => c.id).sort()).toEqual(['bengaluru', 'delhi', 'mumbai'])
    expect(m.ranked).toHaveLength(3)
  })
  it('decisions come from the rules, and change when inputs change', () => {
    const m = buildModel(input, AS_OF)
    expect(m.launchCity?.id).toBe('hyderabad')
    // Make Bengaluru's riders sufficient: the delivery bottleneck clears in the model
    const more = buildModel({ ...input, delivery: { ...SEED_DELIVERY, bengaluru: { ...SEED_DELIVERY.bengaluru, ridersAtPeak: 60 } } }, AS_OF)
    expect(more.cities.find((c) => c.id === 'bengaluru')!.delivery.feasible).toBe(true)
    // Raising the confidence bar puts Hyderabad on Hold
    const strict = buildModel({ ...input, thresholds: { ...DEFAULT_THRESHOLDS, launchMinConfidence: 95 } }, AS_OF)
    expect(strict.launchCity).toBeNull()
  })
  it('reclassifies a city when its presence changes', () => {
    const presence = SEED_PRESENCE.map((p) => (p.city === 'pune' ? { ...p, retail: 'Yes' as const } : p))
    const m = buildModel({ ...input, presence }, AS_OF)
    const pune = m.cities.find((c) => c.id === 'pune')!
    expect(pune.track).toBe('existing')
    expect(pune.decision.decision).toBe('Hold') // no operations data yet
  })
})
