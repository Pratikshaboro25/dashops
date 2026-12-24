// Live inference: 14-day P10/P50/P90 forecast from any valid 28+ day history, with input monitoring.
import { validateArtifact, type ArtifactResult, type ModelArtifact } from '@/ml/artifact'
import { checkInputs, type InputCheck } from '@/ml/monitoring'
import { addDays, featureRow } from './features'
import { postprocess, predictTrees, type DemandModel } from './gbm'

export interface ForecastDay {
  date: string
  horizon: number
  p10: number
  p50: number
  p90: number
  monitor: InputCheck
}

export function validateHistory(history: unknown[], lags: number): string | null {
  if (history.length < lags) return `Enter at least ${lags} days of demand`
  for (const v of history) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'Every day needs a number'
    if (v < 0) return 'Demand cannot be negative'
  }
  return null
}

export function forecast(model: DemandModel, artifact: ModelArtifact, history: number[], cutoff: string): ForecastDay[] {
  const problem = validateHistory(history, model.lags)
  if (problem) throw new Error(problem)
  const hol = new Set(model.bank_holidays)
  return Array.from({ length: model.horizon }, (_, i) => {
    const h = i + 1
    const x = featureRow(history, cutoff, h, hol, model.lags)
    const raw: [number, number, number] = [predictTrees(model.quantiles.p10, x), predictTrees(model.quantiles.p50, x), predictTrees(model.quantiles.p90, x)]
    const { q } = postprocess(raw)
    const monitor = checkInputs(Object.fromEntries(model.features.map((f, j) => [f, x[j]])), artifact.feature_stats ?? [])
    return { date: addDays(cutoff, h), horizon: h, p10: q[0], p50: q[1], p90: q[2], monitor }
  })
}

/**
 * The model here was NOT promoted, so the app's decision paths never use it (validateArtifact falls back).
 * The demonstration panel may still run it, provided every other check passes, and must label it as a candidate.
 */
export function validateForDemonstration(raw: unknown, asOf: string): ArtifactResult & { demonstrationOnly?: boolean } {
  const r = validateArtifact(raw, asOf)
  if (r.ok || r.reason !== 'not-promoted') return r
  const again = validateArtifact({ ...(raw as object), status: 'promoted' }, asOf)
  return again.ok ? { ...again, demonstrationOnly: true } : again
}
