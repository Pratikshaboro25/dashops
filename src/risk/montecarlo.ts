// Monte Carlo simulation of launch economics. Statistical simulation over assumed input ranges, not ML.
// Every draw is evaluated with the app's existing functions (perOrder, monthly, launchProjection), so there is
// exactly one implementation of the financial formulas.
import type { EconomicsInputs } from '@/data/types'
import { launchProjection, monthly, perOrder } from '@/lib/economics'
import { DRAW_LIMITS, RISK_VARIABLES, SPREAD_LIMITS, type RiskConfig, type RiskVariable } from './assumptions'
import { buildMatrix, cholesky, correlationProblems } from './correlation'
import { normalStream } from './random'

export const HORIZON = 36
export const TARGET_MONTHS = [12, 18, 24, 36] as const

export function configProblems(c: RiskConfig): string[] {
  const p: string[] = []
  if (!Number.isInteger(c.draws) || c.draws < DRAW_LIMITS.min || c.draws > DRAW_LIMITS.max)
    p.push(`Draws must be a whole number from ${DRAW_LIMITS.min} to ${DRAW_LIMITS.max}`)
  if (!Number.isInteger(c.seed) || c.seed < 0 || c.seed > 4294967295) p.push('Seed must be a whole number from 0 to 4294967295')
  for (const v of RISK_VARIABLES) {
    const s = c.spreads?.[v]
    if (typeof s !== 'number' || !Number.isFinite(s)) p.push(`${v}: spread must be a number`)
    else if (s < 0 || s > SPREAD_LIMITS[v].max) p.push(`${v}: spread must be between 0 and ${SPREAD_LIMITS[v].max}`)
  }
  return [...p, ...correlationProblems(c.correlations ?? [])]
}

/** Per-draw values of each variable: multipliers (1 = base) for all but returnRate, which is the rate itself. */
export type Draws = Record<RiskVariable, Float64Array>

/**
 * Correlated draws through a Gaussian copula. Normals are generated draw by draw, variable by variable
 * (order of RISK_VARIABLES), then multiplied by the Cholesky factor. The same samples are reused for every
 * city (common random numbers), so differences between cities are not sampling noise.
 */
export function sampleNormals(c: RiskConfig): Draws {
  const problems = configProblems(c)
  if (problems.length) throw new Error(problems.join('; '))
  const L = cholesky(buildMatrix(c.correlations))!
  const next = normalStream(c.seed)
  const k = RISK_VARIABLES.length
  const out = Object.fromEntries(RISK_VARIABLES.map((v) => [v, new Float64Array(c.draws)])) as Draws
  const z = new Float64Array(k)
  for (let n = 0; n < c.draws; n++) {
    for (let i = 0; i < k; i++) z[i] = next()
    for (let i = 0; i < k; i++) {
      let x = 0
      for (let j = 0; j <= i; j++) x += L[i][j] * z[j]
      out[RISK_VARIABLES[i]][n] = x
    }
  }
  return out
}

/** Maps correlated standard normals to each variable's distribution for one city. */
export function toDraws(normals: Draws, c: RiskConfig, baseReturnRate: number): Draws {
  if (c.spreads.returnRate > 0 && !(baseReturnRate > 0 && baseReturnRate < 1))
    throw new Error('Base return rate must be strictly between 0 and 1 to give it a spread')
  const n = normals.demand.length
  const out = {} as Draws
  const logitBase = Math.log(baseReturnRate / (1 - baseReturnRate))
  for (const v of RISK_VARIABLES) {
    const s = c.spreads[v]
    const x = normals[v]
    const a = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      if (v === 'returnRate') a[i] = s === 0 ? baseReturnRate : 1 / (1 + Math.exp(-(logitBase + s * x[i])))
      else a[i] = s === 0 ? 1 : Math.exp(s * x[i])
    }
    out[v] = a
  }
  return out
}

export function sampleDraws(c: RiskConfig, baseReturnRate: number): Draws {
  return toDraws(sampleNormals(c), c, baseReturnRate)
}

/** The inputs one draw implies. Mirrors applyScenario: new customers move with orders; delivery overrides scale too. */
export function drawInputs(base: EconomicsInputs, deliveryCost: number, d: Record<RiskVariable, number>) {
  const inputs: EconomicsInputs = {
    ...base,
    dailyOrders: base.dailyOrders * d.demand,
    newCustomersPerMonth: base.newCustomersPerMonth * d.demand,
    aov: base.aov * d.aov,
    returnRate: d.returnRate,
    cac: base.cac * d.cac,
    rampMonths: d.ramp === 1 ? base.rampMonths : Math.min(HORIZON, Math.max(1, base.rampMonths * d.ramp)),
    forwardDelivery: base.forwardDelivery === null ? null : base.forwardDelivery * d.deliveryCost,
  }
  return { inputs, deliveryCost: deliveryCost * d.deliveryCost }
}

export interface DrawResult {
  contribution: number // per order (C1), INR
  netRevenue: number // per order
  steadyProfit: number // monthly operating profit at full ramp
  payback: number | null // month the cumulative position first reaches 0, within the horizon
  firstProfitable: number | null
  cum36: number // cumulative cash position at month 36, after the launch investment
  peakCash: number
}

export function evaluate(base: EconomicsInputs, deliveryCost: number, d: Record<RiskVariable, number>): DrawResult {
  const x = drawInputs(base, deliveryCost, d)
  const p = perOrder(x.inputs, x.deliveryCost)
  const m = monthly(x.inputs, x.deliveryCost)
  const l = launchProjection(x.inputs, x.deliveryCost, HORIZON)
  return {
    contribution: p.contribution,
    netRevenue: p.netRevenue,
    steadyProfit: m.operatingProfit,
    payback: l.paybackMonth,
    firstProfitable: l.firstProfitableMonth,
    cum36: l.months[HORIZON - 1].cumulative,
    peakCash: l.peakCashNeed,
  }
}

export interface Simulation {
  n: number
  draws: Draws
  contribution: Float64Array
  netRevenue: Float64Array
  steadyProfit: Float64Array
  cum36: Float64Array
  peakCash: Float64Array
  payback: Int16Array // 0 = not within the horizon
  firstProfitable: Int16Array // 0 = none within the horizon
  invalid: number // draws with a non-finite result (expected 0)
}

export function simulate(base: EconomicsInputs, deliveryCost: number, draws: Draws): Simulation {
  const n = draws.demand.length
  const s: Simulation = {
    n, draws, invalid: 0,
    contribution: new Float64Array(n), netRevenue: new Float64Array(n), steadyProfit: new Float64Array(n),
    cum36: new Float64Array(n), peakCash: new Float64Array(n), payback: new Int16Array(n), firstProfitable: new Int16Array(n),
  }
  const d = {} as Record<RiskVariable, number>
  for (let i = 0; i < n; i++) {
    for (const v of RISK_VARIABLES) d[v] = draws[v][i]
    const r = evaluate(base, deliveryCost, d)
    if (![r.contribution, r.netRevenue, r.steadyProfit, r.cum36, r.peakCash].every(Number.isFinite)) s.invalid++
    s.contribution[i] = r.contribution
    s.netRevenue[i] = r.netRevenue
    s.steadyProfit[i] = r.steadyProfit
    s.cum36[i] = r.cum36
    s.peakCash[i] = r.peakCash
    s.payback[i] = r.payback ?? 0
    s.firstProfitable[i] = r.firstProfitable ?? 0
  }
  return s
}

// ---------- statistics ----------

/** Linear-interpolation quantile (same as numpy's default, "type 7"). */
export function quantile(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length
  if (n === 0) return Number.NaN
  const h = (n - 1) * q
  const lo = Math.floor(h)
  const hi = Math.min(n - 1, lo + 1)
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo])
}

export interface Proportion {
  p: number
  se: number // Monte Carlo standard error √(p(1−p)/n)
  lo: number // 95% Wilson interval
  hi: number
}

export function proportion(k: number, n: number): Proportion {
  const p = k / n
  const z = 1.959963984540054
  const den = 1 + (z * z) / n
  const centre = (p + (z * z) / (2 * n)) / den
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den
  // Clamp so rounding at k = 0 or k = n can't put the interval just past p.
  return { p, se: Math.sqrt((p * (1 - p)) / n), lo: Math.min(p, Math.max(0, centre - half)), hi: Math.max(p, Math.min(1, centre + half)) }
}

const mean = (a: ArrayLike<number>) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i]
  return s / a.length
}
const sd = (a: ArrayLike<number>, m: number) => {
  let s = 0
  for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2
  return Math.sqrt(s / (a.length - 1))
}

export interface RiskSummary {
  n: number
  invalid: number
  paybackApplies: boolean // false when there is no launch investment (existing cities)
  /** curve[m] = P(payback in month m or earlier), m = 0..36. Unconditional: every draw stays in the denominator. */
  curve: number[]
  targets: { months: number; prob: Proportion }[]
  outcomes: {
    paidBack: Proportion // within 36 months
    beyondHorizon: Proportion // not by month 36, but steady-state profit is positive, so the model would recover later
    noRecovery: Proportion // steady-state operating profit ≤ 0: no payback under the model's assumptions
    beyondHorizonMedianMonth: number | null // extrapolated, assumes steady state holds after month 36
  }
  conditionalPayback: { n: number; p10: number; p50: number; p90: number } | null
  positiveContribution: Proportion
  operatingProfit: Proportion // steady-state monthly operating profit > 0 (a month after ramp-up)
  profitableWithin36: Proportion // at least one month with operating profit > 0 within the 36-month horizon
  contributionPerOrder: { mean: number; se: number; p10: number; p90: number }
  aggregateMarginPct: number | null // Σ contribution ÷ Σ net revenue, per order, across draws
  downside: { lossAt36: Proportion; cum36P5: number; cum36P10: number; cvar10: number; cum36P50: number; peakCashP50: number; peakCashP90: number }
  convergence: { checkpoints: { n: number; p: number; se: number }[]; batchSe: number; targetMonths: number }
}

export function summarise(s: Simulation, launchInvestment: number, convergenceTarget = 18): RiskSummary {
  const n = s.n
  const hist = new Array<number>(HORIZON + 1).fill(0)
  let paid = 0, beyond = 0, none = 0, posC1 = 0, posOp = 0, loss = 0, prof36 = 0
  const extrapolated: number[] = []
  const paidMonths: number[] = []
  for (let i = 0; i < n; i++) {
    const pb = s.payback[i]
    if (pb > 0) {
      hist[pb]++
      paid++
      paidMonths.push(pb)
    } else if (s.steadyProfit[i] > 0) {
      beyond++
      extrapolated.push(HORIZON + Math.ceil(-s.cum36[i] / s.steadyProfit[i]))
    } else none++
    if (s.contribution[i] > 0) posC1++
    if (s.steadyProfit[i] > 0) posOp++
    if (s.cum36[i] < 0) loss++
    if (s.firstProfitable[i] > 0) prof36++
  }
  const curve: number[] = []
  let acc = 0
  for (let m = 0; m <= HORIZON; m++) {
    acc += hist[m]
    curve.push(acc / n)
  }
  paidMonths.sort((a, b) => a - b)
  extrapolated.sort((a, b) => a - b)
  const cum = Float64Array.from(s.cum36).sort()
  const peak = Float64Array.from(s.peakCash).sort()
  const c1 = Float64Array.from(s.contribution).sort()
  const tail = Math.max(1, Math.floor(0.1 * n))
  let tailSum = 0
  for (let i = 0; i < tail; i++) tailSum += cum[i]
  const c1Mean = mean(s.contribution)
  let sumC1 = 0, sumRev = 0
  for (let i = 0; i < n; i++) {
    sumC1 += s.contribution[i]
    sumRev += s.netRevenue[i]
  }

  // Convergence: running estimate at checkpoints, and a batch-means standard error from 10 equal batches.
  const hit = (i: number) => (s.payback[i] > 0 && s.payback[i] <= convergenceTarget ? 1 : 0)
  const checkpoints: { n: number; p: number; se: number }[] = []
  let k = 0
  const marks = [500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].filter((m) => m < n).concat(n)
  let mi = 0
  for (let i = 0; i < n; i++) {
    k += hit(i)
    if (i + 1 === marks[mi]) {
      const p = k / (i + 1)
      checkpoints.push({ n: i + 1, p, se: Math.sqrt((p * (1 - p)) / (i + 1)) })
      mi++
    }
  }
  const B = 10
  const size = Math.floor(n / B)
  const batch: number[] = []
  for (let b = 0; b < B; b++) {
    let h = 0
    for (let i = b * size; i < (b + 1) * size; i++) h += hit(i)
    batch.push(h / size)
  }
  const bm = mean(batch)

  return {
    n,
    invalid: s.invalid,
    paybackApplies: launchInvestment > 0,
    curve,
    targets: TARGET_MONTHS.map((t) => ({ months: t, prob: proportion(Math.round(curve[t] * n), n) })),
    outcomes: {
      paidBack: proportion(paid, n),
      beyondHorizon: proportion(beyond, n),
      noRecovery: proportion(none, n),
      beyondHorizonMedianMonth: extrapolated.length ? quantile(extrapolated, 0.5) : null,
    },
    conditionalPayback: paidMonths.length
      ? { n: paidMonths.length, p10: quantile(paidMonths, 0.1), p50: quantile(paidMonths, 0.5), p90: quantile(paidMonths, 0.9) }
      : null,
    positiveContribution: proportion(posC1, n),
    operatingProfit: proportion(posOp, n),
    profitableWithin36: proportion(prof36, n),
    contributionPerOrder: { mean: c1Mean, se: sd(s.contribution, c1Mean) / Math.sqrt(n), p10: quantile(c1, 0.1), p90: quantile(c1, 0.9) },
    aggregateMarginPct: sumRev > 0 ? (sumC1 / sumRev) * 100 : null,
    downside: {
      lossAt36: proportion(loss, n),
      cum36P5: quantile(cum, 0.05),
      cum36P10: quantile(cum, 0.1),
      cvar10: tailSum / tail,
      cum36P50: quantile(cum, 0.5),
      peakCashP50: quantile(peak, 0.5),
      peakCashP90: quantile(peak, 0.9),
    },
    convergence: { checkpoints, batchSe: sd(batch, bm) / Math.sqrt(B), targetMonths: convergenceTarget },
  }
}
