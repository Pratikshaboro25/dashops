// Sensitivity analysis on the simulation. All results describe how the MODEL responds to its assumptions;
// they are associations within the model, not evidence of what causes outcomes in a real city.
import type { EconomicsInputs } from '@/data/types'
import { RISK_VARIABLES, Z90, type RiskConfig, type RiskVariable } from './assumptions'
import { evaluate, quantile, type Simulation } from './montecarlo'

const baseDraw = (baseReturnRate: number): Record<RiskVariable, number> => ({
  demand: 1, aov: 1, returnRate: baseReturnRate, deliveryCost: 1, cac: 1, ramp: 1,
})

/** The 10th or 90th percentile of one variable's marginal distribution. */
export function marginalAt(v: RiskVariable, z: number, c: RiskConfig, baseReturnRate: number): number {
  const s = c.spreads[v]
  if (v === 'returnRate') return s === 0 ? baseReturnRate : 1 / (1 + Math.exp(-(Math.log(baseReturnRate / (1 - baseReturnRate)) + s * z)))
  return s === 0 ? 1 : Math.exp(s * z)
}

export interface TornadoBar {
  variable: RiskVariable
  lowValue: number // variable at its 10th percentile
  highValue: number // at its 90th percentile
  lowCum36: number // 36-month cash position with the variable at P10, everything else at base
  highCum36: number
  lowPayback: number | null
  highPayback: number | null
  swing: number
}

/** One-variable-at-a-time: each variable moved to its P10 and P90 while the others stay at base. */
export function tornado(base: EconomicsInputs, deliveryCost: number, c: RiskConfig): { baseCum36: number; basePayback: number | null; bars: TornadoBar[] } {
  const b = baseDraw(base.returnRate)
  const r0 = evaluate(base, deliveryCost, b)
  const bars = RISK_VARIABLES.map((v) => {
    const lo = marginalAt(v, -Z90, c, base.returnRate)
    const hi = marginalAt(v, Z90, c, base.returnRate)
    const rl = evaluate(base, deliveryCost, { ...b, [v]: lo })
    const rh = evaluate(base, deliveryCost, { ...b, [v]: hi })
    return {
      variable: v, lowValue: lo, highValue: hi, lowCum36: rl.cum36, highCum36: rh.cum36,
      lowPayback: rl.payback, highPayback: rh.payback, swing: Math.abs(rh.cum36 - rl.cum36),
    }
  }).sort((a, b2) => b2.swing - a.swing)
  return { baseCum36: r0.cum36, basePayback: r0.payback, bars }
}

/** Average ranks (ties share the mean rank), 1-based. */
export function ranks(a: ArrayLike<number>): Float64Array {
  const n = a.length
  const idx = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i] - a[j])
  const r = new Float64Array(n)
  let i = 0
  while (i < n) {
    let j = i
    while (j + 1 < n && a[idx[j + 1]] === a[idx[i]]) j++
    const avg = (i + j) / 2 + 1
    for (let k = i; k <= j; k++) r[idx[k]] = avg
    i = j + 1
  }
  return r
}

const standardise = (a: Float64Array) => {
  let m = 0
  for (const x of a) m += x
  m /= a.length
  let v = 0
  for (const x of a) v += (x - m) ** 2
  const s = Math.sqrt(v / a.length) || 1
  return a.map((x) => (x - m) / s)
}

/** Solves A·x = b by Gaussian elimination with partial pivoting. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-12) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = 0; r < n; r++) {
      if (r === c) continue
      const f = M[r][c] / M[c][c]
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  return M.map((row, i) => row[n] / M[i][i])
}

export interface GlobalSensitivity {
  output: 'cum36'
  /** Standardised rank regression coefficients: effect of each input's rank on the output's rank, holding the others fixed. */
  srrc: Record<RiskVariable, number | null>
  r2: number // share of the output's rank variance the rank regression explains; low = interactions or non-monotone effects
  /** First-order "correlation ratio" Var(E[Y|X]) / Var(Y), from 20 quantile bins. Includes effects shared with correlated inputs. */
  firstOrder: Record<RiskVariable, number | null>
}

/**
 * Global sensitivity from the existing sample, with all inputs varying at once.
 * Sobol indices are not used because they assume independent inputs, and these inputs are correlated.
 */
export function globalSensitivity(s: Simulation): GlobalSensitivity {
  const varying = RISK_VARIABLES.filter((v) => {
    const a = s.draws[v]
    for (let i = 1; i < a.length; i++) if (a[i] !== a[0]) return true
    return false
  })
  const y = standardise(ranks(s.cum36))
  const X = varying.map((v) => standardise(ranks(s.draws[v])))
  const k = X.length
  const n = s.n
  const srrc = Object.fromEntries(RISK_VARIABLES.map((v) => [v, null])) as Record<RiskVariable, number | null>
  const firstOrder = { ...srrc }
  let r2 = 0
  if (k > 0) {
    const XtX = X.map((a) => X.map((b) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * b[i]; return t / n }))
    const Xty = X.map((a) => { let t = 0; for (let i = 0; i < n; i++) t += a[i] * y[i]; return t / n })
    const beta = solve(XtX, Xty)
    if (beta) {
      varying.forEach((v, i) => (srrc[v] = beta[i]))
      r2 = beta.reduce((acc, b, i) => acc + b * Xty[i], 0)
    }
  }
  // Correlation ratio on the raw output
  const yr = s.cum36
  let ym = 0
  for (const v of yr) ym += v
  ym /= n
  let vy = 0
  for (const v of yr) vy += (v - ym) ** 2
  vy /= n
  const B = 20
  for (const v of varying) {
    const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => s.draws[v][i] - s.draws[v][j])
    let between = 0
    for (let b = 0; b < B; b++) {
      const from = Math.floor((b * n) / B)
      const to = Math.floor(((b + 1) * n) / B)
      let m = 0
      for (let i = from; i < to; i++) m += yr[order[i]]
      m /= to - from
      between += ((to - from) / n) * (m - ym) ** 2
    }
    firstOrder[v] = vy > 0 ? between / vy : null
  }
  return { output: 'cum36', srrc, r2, firstOrder }
}

export interface BreakEven {
  variable: RiskVariable
  base: number
  /** Value at which payback within the target first holds (or stops holding), others at base. null = not reached in the searched range. */
  forPayback: number | null
  paybackMetAtBase: boolean
  /** Value at which contribution per order reaches zero (only for variables that affect it). */
  forContribution: number | null
  range: [number, number]
}

const BREAK_RANGE: Record<RiskVariable, [number, number]> = {
  demand: [0.1, 5], aov: [0.3, 3], returnRate: [0.001, 0.95], deliveryCost: [0.1, 5], cac: [0.1, 10], ramp: [1 / 12, 6],
}
const AFFECTS_C1: RiskVariable[] = ['aov', 'returnRate', 'deliveryCost']

/** Bisection for the point where a monotone condition flips. Returns null if it doesn't flip in [lo, hi]. */
function flip(f: (x: number) => boolean, lo: number, hi: number, iters = 60): number | null {
  const a = f(lo)
  if (a === f(hi)) return null
  for (let i = 0; i < iters; i++) {
    const mid = (lo + hi) / 2
    if (f(mid) === a) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/**
 * For each variable alone (others at base): the value where payback within `targetMonths` flips, and where
 * contribution per order reaches zero. Multipliers are relative to base; return rate is the rate itself.
 */
export function breakEvens(base: EconomicsInputs, deliveryCost: number, targetMonths: number): BreakEven[] {
  const b = baseDraw(base.returnRate)
  const meets = (d: Record<RiskVariable, number>) => {
    const r = evaluate(base, deliveryCost, d)
    return r.payback !== null && r.payback <= targetMonths
  }
  return RISK_VARIABLES.map((v) => {
    const [lo, hi] = BREAK_RANGE[v]
    return {
      variable: v,
      base: b[v],
      paybackMetAtBase: meets(b),
      forPayback: base.launchInvestment > 0 ? flip((x) => meets({ ...b, [v]: x }), lo, hi) : null,
      forContribution: AFFECTS_C1.includes(v) ? flip((x) => evaluate(base, deliveryCost, { ...b, [v]: x }).contribution > 0, lo, hi) : null,
      range: [lo, hi] as [number, number],
    }
  })
}

/** Where a deterministic preset result sits in the simulated distribution of the 36-month cash position (0–1). */
export function percentileOf(s: Simulation, value: number): number {
  let below = 0
  for (const v of s.cum36) if (v <= value) below++
  return below / s.n
}

export const p10p90 = (sorted: ArrayLike<number>) => [quantile(sorted, 0.1), quantile(sorted, 0.9)]
