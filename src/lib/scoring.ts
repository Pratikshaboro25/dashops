// City expansion engine: weighted opportunity score out of 100.
import { PARAMS } from '@/data/assumptions'
import type { ParamDef, ParamKey, Weights } from '@/data/types'

export const weightsTotal = (w: Weights) => Object.values(w).reduce((a, b) => a + b, 0)
export const weightsValid = (w: Weights) =>
  Math.abs(weightsTotal(w) - 100) < 1e-9 && Object.values(w).every((v) => v >= 0)

/** Scores one indicator 0–100 against its fixed benchmark range. Lower-is-better factors are reversed. */
export function normalize(value: number, def: ParamDef): number {
  if (def.max === def.min) return 0
  const share = Math.min(1, Math.max(0, (value - def.min) / (def.max - def.min)))
  return (def.higherIsBetter ? share : 1 - share) * 100
}

export interface ScoreBreakdown {
  key: ParamKey
  label: string
  raw: number
  normalized: number // 0-100
  weight: number // %
  points: number // contribution to the final score
}

export interface ScoreResult {
  score: number
  breakdown: ScoreBreakdown[]
}

/** Returns null when weights don't total 100%, so an invalid ranking is never shown. */
export function opportunityScore(values: Record<ParamKey, number>, weights: Weights): ScoreResult | null {
  if (!weightsValid(weights)) return null
  const breakdown = PARAMS.map((def) => {
    const normalized = normalize(values[def.key], def)
    return {
      key: def.key,
      label: def.label,
      raw: values[def.key],
      normalized,
      weight: weights[def.key],
      points: (normalized * weights[def.key]) / 100,
    }
  })
  return { score: breakdown.reduce((a, b) => a + b.points, 0), breakdown }
}

/** Plain-language explanation: strongest and weakest drivers. */
export function explainScore(r: ScoreResult): { strengths: string[]; weaknesses: string[] } {
  const sorted = [...r.breakdown].filter((b) => b.weight > 0).sort((a, b) => b.normalized - a.normalized)
  return {
    strengths: sorted.slice(0, 2).map((b) => `${b.label} (${Math.round(b.normalized)}/100)`),
    weaknesses: sorted.slice(-2).reverse().map((b) => `${b.label} (${Math.round(b.normalized)}/100)`),
  }
}
