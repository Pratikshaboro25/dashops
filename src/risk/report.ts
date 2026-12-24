// Builds everything the Financial risk page shows, in one serialisable object. Runs in a Web Worker in the app
// (see risk.worker.ts) and directly in tests and scripts.
import type { EconomicsInputs } from '@/data/types'
import { RISK_VARIABLES, type RiskConfig } from './assumptions'
import { configProblems, sampleNormals, simulate, summarise, toDraws, type RiskSummary } from './montecarlo'
import { breakEvens, globalSensitivity, percentileOf, tornado, type BreakEven, type GlobalSensitivity, type TornadoBar } from './sensitivity'

export interface CityRiskInput {
  id: string
  base: EconomicsInputs
  deliveryCost: number
  presets: Record<'best' | 'base' | 'worst', { payback: number | null; cum36: number }>
}

export interface CityRisk {
  id: string
  summary: RiskSummary
  histogram: number[] // count of draws paying back in month m (index m, 1..36)
  tornado: { baseCum36: number; basePayback: number | null; bars: TornadoBar[] }
  global: GlobalSensitivity
  breakEvens: BreakEven[]
  presetPercentiles: Record<'best' | 'base' | 'worst', number>
}

export type RiskReport = { ok: true; cities: CityRisk[]; ms: number } | { ok: false; problems: string[] }

export function buildRiskReport(config: RiskConfig, cities: CityRiskInput[], targetMonths: number): RiskReport {
  const problems = configProblems(config)
  for (const c of cities) {
    if (config.spreads.returnRate > 0 && !(c.base.returnRate > 0 && c.base.returnRate < 1))
      problems.push(`${c.id}: base return rate must be between 0 and 1 to give it a spread`)
    for (const [k, v] of Object.entries(c.base)) if (typeof v === 'number' && !Number.isFinite(v)) problems.push(`${c.id}: ${k} is not a finite number`)
    if (!(c.deliveryCost >= 0) || !Number.isFinite(c.deliveryCost)) problems.push(`${c.id}: delivery cost must be a finite, non-negative number`)
  }
  if (problems.length) return { ok: false, problems }
  const t0 = performance.now()
  const normals = sampleNormals(config)
  const out = cities.map((c) => {
    const s = simulate(c.base, c.deliveryCost, toDraws(normals, config, c.base.returnRate))
    const summary = summarise(s, c.base.launchInvestment, targetMonths)
    const histogram = new Array<number>(37).fill(0)
    for (const p of s.payback) if (p > 0) histogram[p]++
    return {
      id: c.id,
      summary,
      histogram,
      tornado: tornado(c.base, c.deliveryCost, config),
      global: globalSensitivity(s),
      breakEvens: breakEvens(c.base, c.deliveryCost, targetMonths),
      presetPercentiles: {
        best: percentileOf(s, c.presets.best.cum36),
        base: percentileOf(s, c.presets.base.cum36),
        worst: percentileOf(s, c.presets.worst.cum36),
      },
    }
  })
  return { ok: true, cities: out, ms: performance.now() - t0 }
}

export const VARIABLE_ORDER = RISK_VARIABLES
