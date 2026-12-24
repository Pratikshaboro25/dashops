// Correlation matrix for the Gaussian copula: build, validate, factorise.
import { RISK_VARIABLES, type CorrelationPair } from './assumptions'

const K = RISK_VARIABLES.length

export function buildMatrix(pairs: CorrelationPair[]): number[][] {
  const m: number[][] = RISK_VARIABLES.map((_, i) => RISK_VARIABLES.map((__, j) => (i === j ? 1 : 0)))
  for (const p of pairs) {
    const i = RISK_VARIABLES.indexOf(p.a)
    const j = RISK_VARIABLES.indexOf(p.b)
    m[i][j] = p.rho
    m[j][i] = p.rho
  }
  return m
}

/**
 * Cholesky factor L (lower triangular, L·Lᵀ = C). Returns null if C is not positive definite.
 * A tiny tolerance allows matrices that are positive definite up to rounding.
 */
export function cholesky(c: number[][]): number[][] | null {
  const n = c.length
  const L = c.map(() => new Array<number>(n).fill(0))
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = c[i][j]
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]
      if (i === j) {
        if (s <= 1e-10) return null
        L[i][i] = Math.sqrt(s)
      } else {
        L[i][j] = s / L[j][j]
      }
    }
  }
  return L
}

/** Returns a list of problems; empty means the correlations are usable. */
export function correlationProblems(pairs: CorrelationPair[]): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  for (const p of pairs) {
    if (!RISK_VARIABLES.includes(p.a) || !RISK_VARIABLES.includes(p.b)) problems.push(`Unknown variable in ${p.a}–${p.b}`)
    else if (p.a === p.b) problems.push(`${p.a} cannot be correlated with itself`)
    const key = [p.a, p.b].sort().join('|')
    if (seen.has(key)) problems.push(`${p.a}–${p.b} is listed twice`)
    seen.add(key)
    if (typeof p.rho !== 'number' || !Number.isFinite(p.rho)) problems.push(`${p.a}–${p.b}: correlation must be a number`)
    else if (p.rho <= -1 || p.rho >= 1) problems.push(`${p.a}–${p.b}: correlation must be strictly between −1 and 1`)
  }
  if (problems.length) return problems
  if (!cholesky(buildMatrix(pairs)))
    problems.push('These correlations contradict each other (the matrix is not positive definite). Reduce some of them.')
  return problems
}

export const VARIABLE_COUNT = K
