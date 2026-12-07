// Operations KPIs, threshold alerts and the alert → root cause → action workflow.
import type { DailyOps, EconomicsInputs, KpiKey, KpiTarget, SizeKey } from '@/data/types'
import type { DeliveryResult } from './delivery'
import { perOrder } from './economics'

export type KpiValues = Record<KpiKey, number | null>

const sum = (rows: DailyOps[], f: (r: DailyOps) => number) => rows.reduce((a, r) => a + f(r), 0)
const ratio = (a: number, b: number) => (b > 0 ? a / b : null)
const pct = (v: number | null) => (v === null ? null : v * 100)

export interface OpsTotals {
  orders: number
  revenue: number
  fulfilled: number
  returns: number
  exchanges: number
  aov: number | null
  returnRate: number | null // share of fulfilled orders
  exchangeRate: number | null
  tryAtHomeConversion: number | null
}

export function totals(rows: DailyOps[]): OpsTotals {
  const orders = sum(rows, (r) => r.orders)
  const fulfilled = sum(rows, (r) => r.fulfilled)
  const returns = sum(rows, (r) => r.returns)
  const exchanges = sum(rows, (r) => r.exchanges)
  const revenue = sum(rows, (r) => r.revenue)
  return {
    orders,
    revenue,
    fulfilled,
    returns,
    exchanges,
    aov: ratio(revenue, orders),
    returnRate: ratio(returns, fulfilled),
    exchangeRate: ratio(exchanges, fulfilled),
    tryAtHomeConversion: ratio(sum(rows, (r) => r.tryAtHomeConverted), sum(rows, (r) => r.tryAtHomeOrders)),
  }
}

/** Contribution margin for a set of rows: actual volume, AOV and return mix, with the city's cost inputs. */
export function contributionFromOps(rows: DailyOps[], econ: EconomicsInputs, deliveryCost: number) {
  const t = totals(rows)
  if (!t.aov || t.returnRate === null) return null
  const p = perOrder(
    { ...econ, aov: t.aov, returnRate: t.returnRate, exchangeRate: t.exchangeRate ?? econ.exchangeRate },
    deliveryCost,
  )
  return {
    perOrder: p.contribution,
    total: p.contribution * t.fulfilled,
    netRevenue: p.netRevenue * t.fulfilled,
    marginPct: p.netRevenue > 0 ? (p.contribution / p.netRevenue) * 100 : null,
  }
}

export const CORE_SIZES: SizeKey[] = ['S', 'M', 'L']

export function computeKpis(
  rows: DailyOps[],
  sizes: Record<SizeKey, number>,
  econ: EconomicsInputs,
  deliveryCost: number,
): KpiValues {
  const orders = sum(rows, (r) => r.orders)
  const fulfilled = sum(rows, (r) => r.fulfilled)
  const n = rows.length
  const contribution = contributionFromOps(rows, econ, deliveryCost)
  return {
    onTime: pct(ratio(sum(rows, (r) => r.onTime), fulfilled)),
    cancellation: pct(ratio(sum(rows, (r) => r.cancelled), orders)),
    returnRate: pct(ratio(sum(rows, (r) => r.returns), fulfilled)),
    fulfilment: pct(ratio(fulfilled, orders)), // fulfilled ÷ orders placed
    csat: ratio(sum(rows, (r) => r.csatSum), sum(rows, (r) => r.csatCount)),
    inventory: n ? (sum(rows, (r) => r.inventoryAvailability) / n) * 100 : null,
    contribution: contribution?.marginPct ?? null,
    dashSla: pct(ratio(sum(rows, (r) => r.dashWithinSla), sum(rows, (r) => r.dashOrders))),
    inventoryAccuracy: n ? (sum(rows, (r) => r.inventoryAccuracy) / n) * 100 : null,
    coreSizeAvailability: n ? (CORE_SIZES.reduce((a, s) => a + sizes[s], 0) / CORE_SIZES.length) * 100 : null,
  }
}

export type KpiStatus = 'ok' | 'warning' | 'critical' | 'no data'

export function kpiStatus(value: number | null, t: KpiTarget): KpiStatus {
  if (value === null) return 'no data'
  if (t.direction === 'above') {
    if (value >= t.target) return 'ok'
    return value < t.critical ? 'critical' : 'warning'
  }
  if (value <= t.target) return 'ok'
  return value > t.critical ? 'critical' : 'warning'
}

// ---------- Root causes and actions ----------

export interface RootCause {
  cause: string
  signal: string // the data point that makes this cause likely
  action: string
  owner: string
}

export interface Alert {
  kpi: KpiKey
  label: string
  status: 'warning' | 'critical'
  value: number
  target: number
  priority: 'P1' | 'P2'
  dueInHours: number
  causes: RootCause[]
  impact?: AlertImpact
}

interface CauseContext {
  kpis: KpiValues
  targets: Record<KpiKey, KpiTarget>
  delivery: DeliveryResult | null
  deliveryPeakOrders: number
  ridersAtPeak: number
  tryAtHomeConversion: number | null
  deliveryShareOfNetRevenue: number | null
}

const breached = (c: CauseContext, k: KpiKey) => {
  const v = c.kpis[k]
  return v !== null && kpiStatus(v, c.targets[k]) !== 'ok'
}

function causesFor(kpi: KpiKey, c: CauseContext): RootCause[] {
  const out: RootCause[] = []
  const d = c.delivery
  const deliveryCauses = () => {
    if (d && c.ridersAtPeak < d.ridersNeeded)
      out.push({
        cause: 'Rider shortfall at peak hours',
        signal: `Model needs ${d.ridersNeeded} riders at peak, ${c.ridersAtPeak} available`,
        action: 'Compare peak-hour demand with rider rosters; add peak-shift riders or a backup fleet partner',
        owner: 'Ops Manager',
      })
    if (d && d.packCapacityPerHour < c.deliveryPeakOrders)
      out.push({
        cause: 'Pick-pack capacity below peak demand',
        signal: `Packing ${d.packCapacityPerHour}/hour against ${c.deliveryPeakOrders} peak orders`,
        action: 'Add a packing shift at peak; pre-pack top-selling styles',
        owner: 'Supply Chain Lead',
      })
    if (d && d.radiusPeakKm < (d.avgDistanceKm * 3) / 2)
      out.push({
        cause: 'Service area too large for peak traffic',
        signal: `Peak reach ${d.radiusPeakKm.toFixed(1)} km is below the target service radius`,
        action: 'Shrink the 60-minute zone at peak hours or add a fulfilment location',
        owner: 'City Lead',
      })
  }
  switch (kpi) {
    case 'onTime':
    case 'dashSla':
      deliveryCauses()
      break
    case 'csat':
      if (breached(c, 'onTime') || breached(c, 'dashSla')) deliveryCauses()
      out.push({
        cause: 'Customer experience issues',
        signal: 'Satisfaction below target',
        action: 'Review low-rated orders and tag the top three complaint reasons',
        owner: 'CX Lead',
      })
      break
    case 'returnRate':
      if (c.tryAtHomeConversion !== null && c.tryAtHomeConversion < 0.65)
        out.push({
          cause: 'Fit or expectation mismatch',
          signal: `Try-at-home conversion is ${(c.tryAtHomeConversion * 100).toFixed(0)}%`,
          action: 'Audit the most-returned styles for size and fit issues; update size guides',
          owner: 'Category Manager',
        })
      if (breached(c, 'coreSizeAvailability'))
        out.push({
          cause: 'Customers ordering substitute sizes',
          signal: 'Core size availability below target',
          action: 'Rebalance S/M/L stock for top styles',
          owner: 'Supply Chain Lead',
        })
      out.push({
        cause: 'Product or listing quality',
        signal: 'Return rate above target',
        action: 'Check return reasons by brand and style; flag listings with wrong images or descriptions',
        owner: 'Category Manager',
      })
      break
    case 'cancellation':
      if (breached(c, 'inventory') || breached(c, 'inventoryAccuracy'))
        out.push({
          cause: 'Stockouts after the order is placed',
          signal: 'Inventory availability or accuracy below target',
          action: 'Reconcile system and physical stock daily for fast movers',
          owner: 'Supply Chain Lead',
        })
      if (breached(c, 'onTime'))
        out.push({
          cause: 'Customers cancelling delayed orders',
          signal: 'On-time delivery also below target',
          action: 'Send proactive delay updates; fix the delivery bottleneck first',
          owner: 'CX Lead',
        })
      break
    case 'fulfilment':
    case 'inventory':
    case 'inventoryAccuracy':
      out.push({
        cause: 'Stock record errors or replenishment gaps',
        signal: 'Inventory metrics below target',
        action: 'Run a cycle count at each hub and check replenishment lead times',
        owner: 'Supply Chain Lead',
      })
      break
    case 'coreSizeAvailability':
      out.push({
        cause: 'Size curve does not match local demand',
        signal: 'S/M/L availability below target',
        action: "Re-plan the size curve using the city's last 60 days of sales by size",
        owner: 'Category Manager',
      })
      break
    case 'contribution':
      if (c.deliveryShareOfNetRevenue !== null && c.deliveryShareOfNetRevenue > 3)
        out.push({
          cause: 'High delivery cost per order',
          signal: `Delivery is ${c.deliveryShareOfNetRevenue.toFixed(1)}% of net revenue per order`,
          action: 'Test order batching and tighter peak-hour zones; review rider pay model',
          owner: 'Ops Manager',
        })
      if (breached(c, 'returnRate'))
        out.push({
          cause: 'Returns eroding revenue',
          signal: 'Return rate above target',
          action: 'Prioritise the return-rate actions; they lift margin directly',
          owner: 'Category Manager',
        })
      out.push({
        cause: 'Pricing or discount depth',
        signal: 'Contribution margin below target',
        action: 'Review discount depth and AOV by category with Finance',
        owner: 'Finance Partner',
      })
      break
  }
  if (out.length === 0)
    out.push({ cause: 'Needs investigation', signal: 'No clear signal in the data', action: 'Investigate with the city team', owner: 'City Lead' })
  return out
}

export function buildAlerts(
  kpis: KpiValues,
  targets: KpiTarget[],
  ctx: Omit<CauseContext, 'kpis' | 'targets'>,
): Alert[] {
  const byKey = Object.fromEntries(targets.map((t) => [t.key, t])) as Record<KpiKey, KpiTarget>
  const full: CauseContext = { ...ctx, kpis, targets: byKey }
  const alerts: Alert[] = []
  for (const t of targets) {
    const value = kpis[t.key]
    const status = kpiStatus(value, t)
    if (status !== 'warning' && status !== 'critical') continue
    alerts.push({
      kpi: t.key,
      label: t.label,
      status,
      value: value!,
      target: t.target,
      priority: status === 'critical' ? 'P1' : 'P2',
      dueInHours: status === 'critical' ? 48 : 168,
      causes: causesFor(t.key, full),
    })
  }
  return alerts.sort((a, b) => (a.status === b.status ? 0 : a.status === 'critical' ? -1 : 1))
}

// ---------- Financial impact of fixing an alert ----------

export interface AlertImpact {
  monthly: number | null // + = profit gained per month, − = monthly cost to fix; null = not quantifiable
  basis: string
}

interface ImpactContext {
  econ: EconomicsInputs // base-case inputs for the city
  deliveryCost: number
  contributionPerOrder: number
  ridersShortfall: number
  riderCostPerHour: number
  peakHoursPerDay: number
}

/**
 * Estimates what closing the gap to target is worth, only where the data supports it.
 * Uses the alert's measured value as the starting point.
 */
export function alertImpact(a: Alert, target: KpiTarget, c: ImpactContext): AlertImpact {
  const delivered = c.econ.dailyOrders * 30
  const gap = Math.abs(a.value - target.target) / 100
  switch (a.kpi) {
    case 'returnRate': {
      const now = { ...c.econ, returnRate: a.value / 100 }
      const fixed = { ...c.econ, returnRate: target.target / 100 }
      const gain = monthlyContribution(fixed, c.deliveryCost) - monthlyContribution(now, c.deliveryCost)
      return { monthly: gain, basis: `Return rate ${a.value.toFixed(1)}% → ${target.target}%: more revenue kept, fewer reverse trips` }
    }
    case 'cancellation':
    case 'fulfilment': {
      const placed = delivered / (1 - Math.min(0.99, a.kpi === 'cancellation' ? a.value / 100 : 1 - a.value / 100))
      const recovered = placed * gap
      return {
        monthly: recovered * c.contributionPerOrder,
        basis: `${Math.round(recovered).toLocaleString('en-IN')} more delivered orders/month × ₹${Math.round(c.contributionPerOrder)} contribution`,
      }
    }
    case 'onTime':
    case 'dashSla':
      if (c.ridersShortfall > 0)
        return {
          monthly: -c.ridersShortfall * c.riderCostPerHour * c.peakHoursPerDay * 30,
          basis: `Cost to close: ${c.ridersShortfall} extra riders × ₹${c.riderCostPerHour}/h × ${c.peakHoursPerDay} peak hours × 30 days`,
        }
      return { monthly: null, basis: 'Not quantified: no capacity gap in the delivery model' }
    default:
      return { monthly: null, basis: 'Not quantified: no data linking this KPI to revenue or cost' }
  }
}

function monthlyContribution(i: EconomicsInputs, deliveryCost: number) {
  return perOrder(i, deliveryCost).contribution * i.dailyOrders * 30
}
