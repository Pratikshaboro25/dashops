// The model ties every module together. All pages read from this one computed object,
// so a change anywhere (a weight, a rider speed, a presence status) flows through to decisions.
import { CITIES, PARAMS, PEAK_HOURS_PER_DAY, type Thresholds } from '@/data/assumptions'
import { COMPETITORS } from '@/data/sourced'
import { SIZE_AVAILABILITY } from '@/data/synthetic'
import type {
  CityId,
  CityIndicators,
  CityPresence,
  DailyOps,
  DeliveryInputs,
  EconomicsInputs,
  KpiTarget,
  ScenarioKey,
  ScenarioPreset,
  Track,
  Weights,
} from '@/data/types'
import { evidenceConfidence, type ConfidenceResult } from './confidence'
import { decideCandidate, decideExisting, type DecisionResult } from './decisions'
import { deliveryFeasibility, type DeliveryResult } from './delivery'
import { applyScenario, launchProjection, monthly, perOrder, type LaunchProjection, type Monthly, type PerOrder } from './economics'
import { alertImpact, buildAlerts, computeKpis, totals, type Alert, type KpiValues } from './ops'
import { opportunityScore, type ScoreResult } from './scoring'

export function blankIndicators(city: CityId): CityIndicators {
  const values = Object.fromEntries(PARAMS.map((p) => [p.key, (p.min + p.max) / 2])) as CityIndicators['values']
  const evidence = Object.fromEntries(
    PARAMS.map((p) => [p.key, { tier: 'assumption', date: null, url: null, simulated: true }]),
  ) as CityIndicators['evidence']
  return { city, values, evidence }
}

export interface ModelInput {
  presence: CityPresence[]
  weights: Weights
  indicators: CityIndicators[]
  delivery: Record<CityId, DeliveryInputs>
  economics: Record<CityId, EconomicsInputs>
  scenarios: Record<ScenarioKey, ScenarioPreset>
  kpis: KpiTarget[]
  thresholds: Thresholds
  ops: DailyOps[]
}

export interface ScenarioEconomics {
  inputs: EconomicsInputs
  deliveryCost: number
  perOrder: PerOrder
  monthly: Monthly
  launch: LaunchProjection
}

export interface CityModel {
  id: CityId
  name: string
  track: Track
  presence: CityPresence
  delivery: DeliveryResult
  economics: Record<ScenarioKey, ScenarioEconomics>
  // candidates
  indicators: CityIndicators | null
  score: ScoreResult | null
  confidence: ConfidenceResult | null // the one the Launch rule uses (basis set in thresholds)
  demoConfidence: ConfidenceResult | null // simulated evidence counted, for demonstrating the method
  verifiedConfidence: ConfidenceResult | null // only validated, source-backed evidence counts
  competitorSignals: string[]
  risks: string[]
  rank: number | null
  // existing
  hasOps: boolean
  recentKpis: KpiValues | null
  alerts: Alert[]
  decision: DecisionResult
}

/**
 * Copies the last 30 days of actuals into a city's economics inputs.
 * Daily orders = delivered (fulfilled) orders, because only delivered orders earn revenue.
 * Cancelled or failed orders are excluded so profitability reconciles with the operations view.
 */
export function syncFromOps(city: CityId, econ: EconomicsInputs, ops: DailyOps[]): EconomicsInputs {
  const rows = lastNDays(ops.filter((r) => r.city === city), 30)
  if (!rows.length) return econ
  const days = new Set(rows.map((r) => r.date)).size
  const t = totals(rows)
  return {
    ...econ,
    dailyOrders: Math.round(t.fulfilled / days),
    aov: Math.round(t.aov ?? econ.aov),
    returnRate: Number((t.returnRate ?? econ.returnRate).toFixed(3)),
    exchangeRate: Number((t.exchangeRate ?? econ.exchangeRate).toFixed(3)),
  }
}

/**
 * KPIs and alerts (with root causes and estimated financial impact) for one city over a set of rows.
 * Used by the decision engine (fixed window) and the Operations page (user-selected window).
 */
export function cityAlerts(
  rows: DailyOps[],
  city: CityId,
  econBase: ScenarioEconomics,
  econInputs: EconomicsInputs,
  dInputs: DeliveryInputs,
  delivery: DeliveryResult,
  targets: KpiTarget[],
) {
  const kpis = computeKpis(rows, SIZE_AVAILABILITY[city], econInputs, delivery.costPerDelivery)
  const t = totals(rows)
  const alerts = buildAlerts(kpis, targets, {
    delivery,
    deliveryPeakOrders: dInputs.peakOrdersPerHour,
    ridersAtPeak: dInputs.ridersAtPeak,
    tryAtHomeConversion: t.tryAtHomeConversion,
    deliveryShareOfNetRevenue:
      econBase.perOrder.netRevenue > 0 ? (econBase.perOrder.forwardDelivery / econBase.perOrder.netRevenue) * 100 : null,
  }).map((a) => ({
    ...a,
    impact: alertImpact(a, targets.find((x) => x.key === a.kpi)!, {
      econ: econBase.inputs,
      deliveryCost: econBase.deliveryCost,
      contributionPerOrder: econBase.perOrder.contribution,
      ridersShortfall: Math.max(0, delivery.ridersNeeded - dInputs.ridersAtPeak),
      riderCostPerHour: dInputs.riderCostPerHour,
      peakHoursPerDay: PEAK_HOURS_PER_DAY,
    }),
  }))
  return { kpis, alerts, totals: t }
}

/** Candidate-level risks shown next to the ranking. */
function candidateRisks(c: {
  score: ScoreResult | null
  confidence: ConfidenceResult | null
  delivery: DeliveryResult
  economics: Record<ScenarioKey, ScenarioEconomics>
  competitorSignals: string[]
}, maxPayback: number): string[] {
  const out: string[] = []
  c.score?.breakdown.filter((b) => b.weight > 0 && b.normalized < 50).forEach((b) => out.push(`Weak ${b.label.toLowerCase()} (${Math.round(b.normalized)}/100)`))
  if (c.confidence && c.confidence.gaps.length) out.push(`${c.confidence.gaps.length} evidence gap${c.confidence.gaps.length > 1 ? 's' : ''}`)
  if (!c.delivery.feasible) out.push(`Delivery: ${c.delivery.bottleneck?.toLowerCase()}`)
  const worst = c.economics.worst.launch.paybackMonth
  if (worst === null || worst > maxPayback) out.push(`Worst case: payback ${worst === null ? 'beyond 36 months' : `in month ${worst}`}`)
  if (c.competitorSignals.length) out.push(`Competition: ${c.competitorSignals.join(', ')}`)
  return out
}

export function lastNDays(rows: DailyOps[], n: number) {
  const dates = [...new Set(rows.map((r) => r.date))].sort().slice(-n)
  const set = new Set(dates)
  return rows.filter((r) => set.has(r.date))
}

export function buildModel(m: ModelInput, asOf: string) {
  const cities: CityModel[] = CITIES.map((c) => {
    const presence = m.presence.find((p) => p.city === c.id)!
    const track: Track = presence.retail === 'Yes' ? 'existing' : 'candidate'
    const dInputs = m.delivery[c.id]
    const delivery = deliveryFeasibility(dInputs)

    const economics = Object.fromEntries(
      (['best', 'base', 'worst'] as ScenarioKey[]).map((k) => {
        const s = applyScenario(m.economics[c.id], m.scenarios[k], delivery.costPerDelivery)
        return [
          k,
          {
            inputs: s.inputs,
            deliveryCost: s.deliveryCost,
            perOrder: perOrder(s.inputs, s.deliveryCost),
            monthly: monthly(s.inputs, s.deliveryCost),
            launch: launchProjection(s.inputs, s.deliveryCost),
          },
        ]
      }),
    ) as Record<ScenarioKey, ScenarioEconomics>
    const base = economics.base

    const competitorSignals = COMPETITORS.filter((x) => x.player !== 'COYU Dash')
      .filter((x) => x.cities.includes(c.id) || x.plannedCities.includes(c.id))
      .map((x) => `${x.player} (${x.cities.includes(c.id) ? 'live' : 'planned'})`)

    if (track === 'candidate') {
      const indicators = m.indicators.find((i) => i.city === c.id) ?? null
      const score = indicators ? opportunityScore(indicators.values, m.weights) : null
      const demoConfidence = indicators ? evidenceConfidence(indicators.evidence, m.weights, asOf, 'demonstration') : null
      const verifiedConfidence = indicators ? evidenceConfidence(indicators.evidence, m.weights, asOf, 'verified') : null
      const confidence = m.thresholds.confidenceBasis === 'verified' ? verifiedConfidence : demoConfidence
      const decision = decideCandidate(
        {
          score: score?.score ?? null,
          confidence: confidence?.confidence ?? null,
          confidenceBasis: m.thresholds.confidenceBasis,
          contributionPerOrder: base.perOrder.contribution,
          paybackMonth: base.launch.paybackMonth,
          deliveryFeasible: delivery.feasible,
          deliveryBottleneck: delivery.bottleneck,
        },
        m.thresholds,
      )
      const risks = candidateRisks({ score, confidence, delivery, economics, competitorSignals }, m.thresholds.maxPaybackMonths)
      return {
        id: c.id, name: c.name, track, presence, delivery, economics, indicators, score, confidence, demoConfidence, verifiedConfidence,
        competitorSignals, risks, rank: null, hasOps: false, recentKpis: null, alerts: [], decision,
      }
    }

    const cityRows = m.ops.filter((r) => r.city === c.id)
    const hasOps = cityRows.length > 0
    const recent = lastNDays(cityRows, m.thresholds.alertWindowDays)
    const res = hasOps ? cityAlerts(recent, c.id, base, m.economics[c.id], dInputs, delivery, m.kpis) : null
    const recentKpis = res?.kpis ?? null
    const alerts = res?.alerts ?? []
    const decision = decideExisting({ hasOpsData: hasOps, alerts, operatingProfit: hasOps ? base.monthly.operatingProfit : null })
    return {
      id: c.id, name: c.name, track, presence, delivery, economics, indicators: null, score: null, confidence: null,
      demoConfidence: null, verifiedConfidence: null, competitorSignals, risks: [], rank: null, hasOps, recentKpis, alerts, decision,
    }
  })

  // Rank candidates by opportunity score (unscored cities go last).
  const ranked = cities
    .filter((c) => c.track === 'candidate')
    .sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1))
  ranked.forEach((c, i) => (c.rank = i + 1))

  const launchCity = ranked.find((c) => c.decision.decision === 'Launch') ?? null
  return { cities, ranked, launchCity, existing: cities.filter((c) => c.track === 'existing') }
}

export type Model = ReturnType<typeof buildModel>
