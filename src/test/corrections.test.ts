// Regression tests for the six corrections from the independent code review.
import { describe, expect, it } from 'vitest'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS, PARAMS } from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import type { CityId, CityPresence, EconomicsInputs, Evidence } from '@/data/types'
import { evidenceConfidence, evidenceStatus, isValidSourceUrl } from '@/lib/confidence'
import { deliveryFeasibility } from '@/lib/delivery'
import { applyScenario, improvementValue, perOrder } from '@/lib/economics'
import { buildModel, syncFromOps, type ModelInput } from '@/lib/model'
import { getPlaybook, gateCriteria, newPlaybook, patchPlaybook, TEMPLATE_TASKS, type PlaybookMap } from '@/lib/playbook'
import { dashState } from '@/lib/presence'

const ops = generateOps()
const economics = Object.fromEntries(
  Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)]),
) as Record<CityId, EconomicsInputs>
const input: ModelInput = {
  presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY,
  economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops,
}
const cityOf = (m: ReturnType<typeof buildModel>, id: CityId) => m.cities.find((c) => c.id === id)!
const real = (over: Partial<Evidence> = {}): Evidence => ({ tier: 'official', date: '2026-06', url: 'https://data.gov.in/report', simulated: false, ...over })
const allEvidence = (e: Evidence) => Object.fromEntries(PARAMS.map((p) => [p.key, e])) as Record<string, Evidence> as never

describe('1. Evidence confidence: demonstration vs verified', () => {
  it('classifies evidence strictly', () => {
    expect(evidenceStatus(real(), AS_OF)).toBe('verified')
    expect(evidenceStatus(real({ simulated: true }), AS_OF)).toBe('simulated')
    expect(evidenceStatus(real({ tier: 'assumption' }), AS_OF)).toBe('assumption')
    expect(evidenceStatus(real({ url: null }), AS_OF)).toBe('invalid-url')
    expect(evidenceStatus(real({ url: 'not a link' }), AS_OF)).toBe('invalid-url')
    expect(evidenceStatus(real({ url: 'ftp://data.gov.in/x' }), AS_OF)).toBe('invalid-url')
    expect(evidenceStatus(real({ date: null }), AS_OF)).toBe('invalid-date')
    expect(evidenceStatus(real({ date: '2027-03' }), AS_OF)).toBe('invalid-date') // future
    expect(evidenceStatus(real({ date: 'March 2026' }), AS_OF)).toBe('invalid-date')
    expect(isValidSourceUrl('https://localhost/x')).toBe(false)
  })
  it('simulated evidence earns nothing on the verified basis', () => {
    const sim = allEvidence(real({ simulated: true }))
    expect(evidenceConfidence(sim, DEFAULT_WEIGHTS, AS_OF, 'verified').confidence).toBe(0)
    expect(evidenceConfidence(sim, DEFAULT_WEIGHTS, AS_OF, 'demonstration').confidence).toBeGreaterThan(90)
    expect(evidenceConfidence(allEvidence(real()), DEFAULT_WEIGHTS, AS_OF, 'verified').verifiedShare).toBe(1)
  })
  it('seed candidates have demo confidence but zero verified confidence', () => {
    const m = buildModel(input, AS_OF)
    for (const c of m.ranked) {
      expect(c.verifiedConfidence!.confidence).toBe(0)
      expect(c.demoConfidence!.confidence).toBeGreaterThan(0)
    }
  })
  it('Launch on the demo basis is labelled as demo, and the verified basis puts every seed city on Hold', () => {
    const demo = cityOf(buildModel(input, AS_OF), 'hyderabad')
    expect(demo.decision.decision).toBe('Launch')
    expect(demo.decision.reason).toMatch(/demo evidence/i)
    expect(demo.decision.checks[0].rule).toMatch(/^Demo/)
    const verified = buildModel({ ...input, thresholds: { ...DEFAULT_THRESHOLDS, confidenceBasis: 'verified' } }, AS_OF)
    expect(verified.launchCity).toBeNull()
    expect(cityOf(verified, 'hyderabad').decision.reason).toMatch(/evidence/i)
  })
  it('real sources for every factor make Hyderabad eligible on the verified basis', () => {
    const hyd = SEED_INDICATORS.find((i) => i.city === 'hyderabad')!
    const indicators = SEED_INDICATORS.map((i) => (i.city === 'hyderabad' ? { ...hyd, evidence: allEvidence(real()) } : i))
    const m = buildModel({ ...input, indicators, thresholds: { ...DEFAULT_THRESHOLDS, confidenceBasis: 'verified' } }, AS_OF)
    expect(cityOf(m, 'hyderabad').decision.decision).toBe('Launch')
  })
  it('the day-15 entry gate uses verified confidence even when the Launch rule uses demo', () => {
    const hyd = cityOf(buildModel(input, AS_OF), 'hyderabad')
    const gate = gateCriteria(hyd, newPlaybook(AS_OF), DEFAULT_THRESHOLDS)
    expect(gate[0].label).toMatch(/^Verified/)
    expect(gate[0].pass).toBe(false)
  })
})

describe('2. Rider utilization', () => {
  const d = SEED_DELIVERY.delhi
  it('at 100% matches the original formulas', () => {
    const r = deliveryFeasibility({ ...d, riderUtilization: 1 })
    expect(r.ridersNeeded).toBe(Math.ceil((75 * r.roundTripPeakMin) / 60))
    expect(r.costPerDelivery).toBeCloseTo((150 * r.roundTripBlendedMin) / 60)
  })
  it('lower utilization raises riders needed and cost, and lowers capacity, consistently', () => {
    const full = deliveryFeasibility({ ...d, riderUtilization: 1 })
    const u80 = deliveryFeasibility({ ...d, riderUtilization: 0.8 })
    expect(u80.ridersNeeded).toBe(Math.ceil((75 * u80.roundTripPeakMin) / 60 / 0.8))
    expect(u80.costPerDelivery).toBeCloseTo(full.costPerDelivery / 0.8)
    expect(u80.maxPeakOrdersSupported).toBeLessThanOrEqual(Math.floor((58 * 0.8 * 60) / u80.roundTripPeakMin))
    expect(u80.maxPeakOrdersSupported).toBeLessThan(full.maxPeakOrdersSupported)
  })
  it('flows into profitability', () => {
    const lo = buildModel({ ...input, delivery: { ...SEED_DELIVERY, mumbai: { ...SEED_DELIVERY.mumbai, riderUtilization: 0.6 } } }, AS_OF)
    const hi = buildModel({ ...input, delivery: { ...SEED_DELIVERY, mumbai: { ...SEED_DELIVERY.mumbai, riderUtilization: 0.95 } } }, AS_OF)
    expect(cityOf(lo, 'mumbai').economics.base.perOrder.forwardDelivery).toBeGreaterThan(cityOf(hi, 'mumbai').economics.base.perOrder.forwardDelivery)
    expect(cityOf(lo, 'mumbai').economics.base.monthly.operatingProfit).toBeLessThan(cityOf(hi, 'mumbai').economics.base.monthly.operatingProfit)
  })
  it('invalid utilization is infeasible, not a crash', () => {
    for (const u of [0, -0.5, 1.5]) {
      const r = deliveryFeasibility({ ...d, riderUtilization: u })
      expect(r.feasible).toBe(false)
      expect(Number.isFinite(r.costPerDelivery)).toBe(true)
    }
  })
})

describe('3. Improvement cost and timeline', () => {
  it('immediate and free equals the old assumption', () => {
    const v = improvementValue(100_000, 0, 0)
    expect(v.at12).toBeCloseTo(1_200_000)
    expect(v.paybackMonth).toBe(0)
  })
  it('subtracts the one-time cost and ramps the gain', () => {
    // ramp over 4 months: 25k, 50k, 75k, then full 100k for months 4–12 (9 × 100k) = 1,050k; minus 500k cost
    const v = improvementValue(100_000, 500_000, 4)
    expect(v.at12).toBeCloseTo(1_050_000 - 500_000)
    expect(v.paybackMonth).toBe(7) // cumulative: −475, −425, −350, −250, −150, −50, +50 (k)
  })
  it('a costly, slow fix can never pay back', () => {
    expect(improvementValue(10_000, 5_000_000, 12).paybackMonth).toBeNull()
  })
})

describe('4. Scenario multiplier with a manual delivery override', () => {
  const i: EconomicsInputs = { ...economics.mumbai, forwardDelivery: 100 }
  it('applies the delivery multiplier to the override', () => {
    expect(applyScenario(i, DEFAULT_SCENARIOS.worst, 50).inputs.forwardDelivery).toBeCloseTo(115)
    expect(applyScenario(i, DEFAULT_SCENARIOS.best, 50).inputs.forwardDelivery).toBeCloseTo(90)
    expect(applyScenario(i, DEFAULT_SCENARIOS.base, 50).inputs.forwardDelivery).toBe(100)
  })
  it('worst-case delivery cost per order is higher than base with an override, as without one', () => {
    const m = buildModel({ ...input, economics: { ...economics, mumbai: i } }, AS_OF)
    const e = cityOf(m, 'mumbai').economics
    expect(e.worst.perOrder.forwardDelivery).toBeGreaterThan(e.base.perOrder.forwardDelivery)
    expect(e.best.perOrder.forwardDelivery).toBeLessThan(e.base.perOrder.forwardDelivery)
    expect(perOrder(e.base.inputs, e.base.deliveryCost).forwardDelivery).toBe(100)
  })
})

describe('5. Retail presence vs confirmed Dash delivery', () => {
  const p = (dash60: CityPresence['dash60'], dashStatus: CityPresence['dashStatus']) => ({ ...SEED_PRESENCE[0], dash60, dashStatus })
  it('only Yes + Verified counts as confirmed', () => {
    expect(dashState(p('Yes', 'Verified'))).toBe('confirmed')
    expect(dashState(p('Yes', 'Reported'))).toBe('reported')
    expect(dashState(p('Yes', 'Unverified'))).toBe('claimed')
    expect(dashState(p('Unknown', 'Verified'))).toBe('none')
  })
  it('seed data: three retail markets, none with confirmed Dash; Delhi reported only', () => {
    const m = buildModel(input, AS_OF)
    expect(m.existing).toHaveLength(3)
    expect(m.existing.filter((c) => dashState(c.presence) === 'confirmed')).toHaveLength(0)
    expect(dashState(cityOf(m, 'delhi').presence)).toBe('reported')
    expect(dashState(cityOf(m, 'mumbai').presence)).toBe('none')
  })
  it('retail status and Dash status are independent fields', () => {
    const delhi = SEED_PRESENCE.find((x) => x.city === 'delhi')!
    expect(delhi.status).toBe('Reported')
    expect(dashState({ ...delhi, status: 'Verified' })).toBe('reported') // verifying stores does not verify Dash
  })
})

describe('6. One playbook per candidate city', () => {
  it('editing one city leaves the others untouched', () => {
    let map: PlaybookMap = {}
    map = patchPlaybook(map, 'hyderabad', AS_OF, (pb) => ({ ...pb, tasks: pb.tasks.map((t) => (t.id === 'v1' ? { ...t, status: 'Done' } : t)) }))
    map = patchPlaybook(map, 'pune', AS_OF, (pb) => ({ ...pb, start: '2027-01-01', risks: [] }))
    expect(getPlaybook(map, 'hyderabad', AS_OF).tasks.find((t) => t.id === 'v1')!.status).toBe('Done')
    expect(getPlaybook(map, 'pune', AS_OF).tasks.find((t) => t.id === 'v1')!.status).toBe('Not started')
    expect(getPlaybook(map, 'pune', AS_OF).start).toBe('2027-01-01')
    expect(getPlaybook(map, 'hyderabad', AS_OF).start).toBe(AS_OF)
    expect(getPlaybook(map, 'hyderabad', AS_OF).risks.length).toBeGreaterThan(0)
    expect(getPlaybook(map, 'kolkata', AS_OF).tasks.every((t) => t.status === 'Not started'))
  })
  it('a fresh playbook never shares objects with the template', () => {
    const a = newPlaybook(AS_OF)
    a.tasks[0].status = 'Done'
    a.tasks[0].dependsOn.push('x')
    expect(TEMPLATE_TASKS[0].status).toBe('Not started')
    expect(TEMPLATE_TASKS[0].dependsOn).not.toContain('x')
  })
  it('gate progress is per city', () => {
    const m = buildModel(input, AS_OF)
    const hyd = cityOf(m, 'hyderabad')
    const done = patchPlaybook({}, 'hyderabad', AS_OF, (pb) => ({ ...pb, tasks: pb.tasks.map((t) => (t.phase === 1 ? { ...t, status: 'Done' } : t)) }))
    const valid = (pb: ReturnType<typeof getPlaybook>) => gateCriteria(hyd, pb, DEFAULT_THRESHOLDS).find((c) => c.label === 'Market validation tasks complete')!.pass
    expect(valid(getPlaybook(done, 'hyderabad', AS_OF))).toBe(true)
    expect(valid(getPlaybook(done, 'pune', AS_OF))).toBe(false)
  })
})
