// Unit economics and profitability. Formulas match section 07 of the brief.
import type { EconomicsInputs, ScenarioPreset } from '@/data/types'

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/**
 * Applies a best/base/worst preset. New customers move with order volume.
 * The delivery-cost multiplier applies whether the cost comes from the delivery model or a manual override.
 */
export function applyScenario(i: EconomicsInputs, s: ScenarioPreset, deliveryCost: number) {
  const inputs: EconomicsInputs = {
    ...i,
    forwardDelivery: i.forwardDelivery === null ? null : i.forwardDelivery * s.deliveryCostMult,
    dailyOrders: i.dailyOrders * s.ordersMult,
    newCustomersPerMonth: i.newCustomersPerMonth * s.ordersMult,
    returnRate: clamp01(i.returnRate + s.returnRateDelta),
    cac: i.cac * s.cacMult,
  }
  return { inputs, deliveryCost: deliveryCost * s.deliveryCostMult }
}

export interface PerOrder {
  grossSales: number
  netRevenue: number
  netCogs: number
  packaging: number
  forwardDelivery: number
  tryAtHome: number
  returnsAndExchanges: number
  contribution: number // C1
}

/** deliveryCost = cost per delivery from the feasibility model, unless the inputs override it. */
export function perOrder(i: EconomicsInputs, deliveryCost: number): PerOrder {
  const r = clamp01(i.returnRate)
  const forwardDelivery = i.forwardDelivery ?? deliveryCost
  const grossSales = i.aov
  const netRevenue = i.aov * (1 - clamp01(i.discountRate)) * (1 - r)
  const cogs = i.aov * clamp01(i.cogsPct)
  const netCogs = cogs * (1 - r * clamp01(i.recoveryRate))
  const returnsAndExchanges = r * i.reverseCost + clamp01(i.exchangeRate) * (i.reverseCost + forwardDelivery)
  const contribution =
    netRevenue - netCogs - i.packaging - forwardDelivery - i.tryAtHomeCost - returnsAndExchanges
  return {
    grossSales,
    netRevenue,
    netCogs,
    packaging: i.packaging,
    forwardDelivery,
    tryAtHome: i.tryAtHomeCost,
    returnsAndExchanges,
    contribution,
  }
}

export interface Monthly {
  monthlyOrders: number
  grossSales: number
  netRevenue: number
  contribution: number // monthly orders × C1
  contributionMarginPct: number | null // C1 as % of net revenue
  cacSpend: number
  fixedCosts: number
  operatingProfit: number
  breakEvenDailyOrders: number | null // null = no finite break-even (C1 ≤ 0)
}

export function monthly(i: EconomicsInputs, deliveryCost: number): Monthly {
  const p = perOrder(i, deliveryCost)
  const monthlyOrders = i.dailyOrders * 30
  const cacSpend = i.newCustomersPerMonth * i.cac
  const contribution = monthlyOrders * p.contribution
  return {
    monthlyOrders,
    grossSales: monthlyOrders * p.grossSales,
    netRevenue: monthlyOrders * p.netRevenue,
    contribution,
    contributionMarginPct: p.netRevenue > 0 ? (p.contribution / p.netRevenue) * 100 : null,
    cacSpend,
    fixedCosts: i.fixedCostsMonthly,
    operatingProfit: contribution - cacSpend - i.fixedCostsMonthly,
    breakEvenDailyOrders:
      p.contribution > 0 ? Math.ceil((i.fixedCostsMonthly + cacSpend) / (30 * p.contribution)) : null,
  }
}

export interface LaunchMonth {
  month: number
  orders: number
  operatingProfit: number
  cumulative: number // starts at minus the launch investment
}

export interface LaunchProjection {
  months: LaunchMonth[]
  firstProfitableMonth: number | null
  paybackMonth: number | null
  peakCashNeed: number // most negative cumulative position, as a positive number
}

/**
 * Orders ramp linearly to steady state over `rampMonths`. Fixed costs apply from month 1.
 * CAC spend scales with the ramp. Operating break-even and investment payback are kept separate.
 */
export function launchProjection(i: EconomicsInputs, deliveryCost: number, horizon = 36): LaunchProjection {
  const ramp = Math.max(1, Math.round(i.rampMonths))
  const months: LaunchMonth[] = []
  let cumulative = -i.launchInvestment
  let firstProfitableMonth: number | null = null
  let paybackMonth: number | null = null
  let lowest = cumulative
  for (let m = 1; m <= horizon; m++) {
    const f = Math.min(1, m / ramp)
    const res = monthly({ ...i, dailyOrders: i.dailyOrders * f, newCustomersPerMonth: i.newCustomersPerMonth * f }, deliveryCost)
    cumulative += res.operatingProfit
    lowest = Math.min(lowest, cumulative)
    if (firstProfitableMonth === null && res.operatingProfit > 0) firstProfitableMonth = m
    if (paybackMonth === null && cumulative >= 0) paybackMonth = m
    months.push({ month: m, orders: res.monthlyOrders, operatingProfit: res.operatingProfit, cumulative })
  }
  return { months, firstProfitableMonth, paybackMonth, peakCashNeed: -Math.min(0, lowest) }
}

export interface Levers {
  returnRatePts: number // reduction in percentage points
  deliveryCostPct: number // reduction in %
  aovPct: number // increase in %
  ordersPct: number // increase in %
}

/** Monthly profit change from each lever on its own, plus all together. */
export function leverImpacts(i: EconomicsInputs, deliveryCost: number, l: Levers) {
  const base = monthly(i, deliveryCost).operatingProfit
  const forward = i.forwardDelivery ?? deliveryCost
  const withReturns = { ...i, returnRate: clamp01(i.returnRate - l.returnRatePts / 100) }
  const withDelivery = { ...i, forwardDelivery: forward * (1 - l.deliveryCostPct / 100) }
  const withAov = { ...i, aov: i.aov * (1 + l.aovPct / 100) }
  const withOrders = {
    ...i,
    dailyOrders: i.dailyOrders * (1 + l.ordersPct / 100),
    newCustomersPerMonth: i.newCustomersPerMonth * (1 + l.ordersPct / 100),
  }
  const all = {
    ...withOrders,
    returnRate: withReturns.returnRate,
    forwardDelivery: withDelivery.forwardDelivery,
    aov: withAov.aov,
  }
  const delta = (x: EconomicsInputs) => monthly(x, deliveryCost).operatingProfit - base
  return {
    base,
    items: [
      { label: `Return rate −${l.returnRatePts} pts`, delta: delta(withReturns) },
      { label: `Delivery cost −${l.deliveryCostPct}%`, delta: delta(withDelivery) },
      { label: `AOV +${l.aovPct}%`, delta: delta(withAov) },
      { label: `Orders +${l.ordersPct}%`, delta: delta(withOrders) },
    ],
    combined: delta(all),
  }
}

export interface ImprovementValue {
  months: { month: number; gain: number; cumulative: number }[]
  at12: number
  at36: number
  paybackMonth: number | null // first month the cumulative position is ≥ 0
}

/**
 * Value of an operational improvement that costs `oneTimeCost` up front and reaches its full monthly
 * gain linearly over `monthsToFull` months (0 = immediate).
 */
export function improvementValue(monthlyGain: number, oneTimeCost: number, monthsToFull: number, horizon = 36): ImprovementValue {
  const T = Math.max(0, Math.round(monthsToFull))
  let cumulative = -Math.max(0, oneTimeCost)
  let paybackMonth: number | null = cumulative >= 0 ? 0 : null
  const months = []
  for (let m = 1; m <= horizon; m++) {
    const gain = monthlyGain * (T === 0 ? 1 : Math.min(1, m / T))
    cumulative += gain
    if (paybackMonth === null && cumulative >= 0) paybackMonth = m
    months.push({ month: m, gain, cumulative })
  }
  return { months, at12: months[Math.min(11, horizon - 1)].cumulative, at36: months[horizon - 1].cumulative, paybackMonth }
}
