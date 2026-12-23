// Phase 2: demand forecasting in the browser. Parity with LightGBM, genuine inference, monitoring, rider simulation.
import { describe, expect, it } from 'vitest'
import { SEED_DELIVERY } from '@/data/synthetic'
import { validateArtifact, type ModelArtifact } from '@/ml/artifact'
import { featureRow } from '@/forecast/features'
import { postprocess, predictTrees, type DemandModel } from '@/forecast/gbm'
import { forecast, validateForDemonstration, validateHistory } from '@/forecast/inference'
import { simulateStaffing } from '@/forecast/riders'
import modelText from '../../public/models/demand-forecast/1.0.0/model.json?raw'
import artifactText from '../../public/models/demand-forecast/1.0.0/artifact.json?raw'
import dashText from '../../public/models/demand-forecast/1.0.0/dashboard.json?raw'
import parityText from '../../ml/reports/demand-forecast/1.0.0/parity.json?raw'

const model = JSON.parse(modelText) as DemandModel
const artifact = JSON.parse(artifactText) as ModelArtifact
const dash = JSON.parse(dashText)
const parity = JSON.parse(parityText)
const series: { date: string; orders: number }[] = dash.series
const hol = new Set(model.bank_holidays)
const upTo = (d: string) => series.filter((r) => r.date <= d).map((r) => r.orders)
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(1, Math.abs(b))

describe('parity with LightGBM (Python)', () => {
  it('tree evaluation matches LightGBM predictions on the final test inputs', () => {
    for (const q of ['p10', 'p50', 'p90'] as const)
      parity.X.forEach((x: number[], i: number) => expect(rel(predictTrees(model.quantiles[q], x), parity.raw[q][i])).toBeLessThan(1e-9))
  })
  it('features built in TypeScript match the Python features', () => {
    const hist = upTo(parity.cutoff)
    parity.X.forEach((x: number[], i: number) => {
      const ts = featureRow(hist, parity.cutoff, i + 1, hol)
      expect(ts).toHaveLength(x.length)
      ts.forEach((v, j) => expect(rel(v, x[j])).toBeLessThan(1e-9))
    })
  })
  it('end-to-end browser forecast equals the published test predictions for the last origin', () => {
    const f = forecast(model, artifact, upTo(parity.cutoff), parity.cutoff)
    f.forEach((d, i) => {
      expect(rel(d.p10, parity.sorted[i][0])).toBeLessThan(1e-9)
      expect(rel(d.p50, parity.sorted[i][1])).toBeLessThan(1e-9)
      expect(rel(d.p90, parity.sorted[i][2])).toBeLessThan(1e-9)
    })
  })
})

describe('genuine inference on inputs the model has never seen', () => {
  const last = series.at(-1)!.date // 2011-12-09: no actuals exist after this
  it('forecasts the 14 days after the end of the data: finite, non-negative and ordered', () => {
    const f = forecast(model, artifact, upTo(last), last)
    expect(f).toHaveLength(14)
    expect(f[0].date).toBe('2011-12-10')
    for (const d of f) expect(Number.isFinite(d.p50) && d.p10 >= 0 && d.p10 <= d.p50 && d.p50 <= d.p90).toBe(true)
  })
  it('responds to a user-edited history, and flags inputs outside the training range', () => {
    const h = upTo(last)
    const base = forecast(model, artifact, h, last)
    const busier = forecast(model, artifact, h.map((v, i) => (i >= h.length - 28 ? v * 1.3 : v)), last)
    expect(busier.reduce((s, d) => s + d.p50, 0)).toBeGreaterThan(base.reduce((s, d) => s + d.p50, 0))
    const extreme = forecast(model, artifact, h.map((v) => v * 6), last)
    expect(extreme.some((d) => d.monitor.outOfRange.length > 0)).toBe(true)
  })
  it('rejects invalid histories', () => {
    expect(validateHistory([1, 2, 3], 28)).toMatch(/at least 28/)
    expect(validateHistory([...Array(27).fill(5), Number.NaN], 28)).toMatch(/number/)
    expect(validateHistory([...Array(27).fill(5), -1], 28)).toMatch(/negative/)
    expect(() => forecast(model, artifact, [1, 2], last)).toThrow()
  })
  it('post-processing clips negatives and removes quantile crossing', () => {
    expect(postprocess([-2, 5, 3])).toEqual({ q: [0, 3, 5], clipped: true, crossed: true })
  })
})

describe('promotion status is respected', () => {
  it('the artifact is valid but not promoted, so decision paths fall back; the demo panel is labelled', () => {
    const prod = validateArtifact(artifact, '2026-12-23')
    expect(prod.ok).toBe(false)
    expect(!prod.ok && prod.reason).toBe('not-promoted')
    const demo = validateForDemonstration(artifact, '2026-12-23')
    expect(demo.ok && demo.demonstrationOnly).toBe(true)
    expect(validateForDemonstration({ ...artifact, predictions: [{ key: 'x', value: -1 }] }, '2026-12-23').ok).toBe(false)
  })
  it('evaluation file records the pre-registered decision', () => {
    expect(dash.evaluation.selected_model).toBe('seasonal_naive')
    expect(dash.evaluation.promotion.lgbm.promote).toBe(false)
  })
})

describe('rider-capacity simulation (public proxy demand)', () => {
  const d = SEED_DELIVERY.hyderabad
  const hours = (dash.hour_share_pretest as [number, number][]).filter(([, s]) => s > 0).map(([h]) => h)
  const share = Object.fromEntries(dash.hour_share_pretest) as Record<number, number>
  const actualHourly = Object.fromEntries((dash.test_hourly as [string, number, number][]).map(([day, h, o]) => [`${day}|${h}`, o]))
  const days = [...new Set((dash.test_forecasts as { date: string }[]).map((r) => r.date))]
  const daily = (col: string) => Object.fromEntries(dash.test_forecasts.map((r: Record<string, number | string>) => [r.date, r[col] as number]))
  const input = { days, hours, share, actualHourly, scale: d.peakOrdersPerHour / dash.max_hourly_pretest }
  const res = simulateStaffing(d, input, [{ name: 'Fixed', daily: null }, { name: 'P50', daily: daily('lgbm_p50') }, { name: 'P90', daily: daily('lgbm_p90') }])
  it('covers the 70 test days and keeps the accounting consistent', () => {
    expect(days).toHaveLength(70)
    for (const r of res) {
      expect(r.plannedRiderHours - r.neededRiderHours).toBeCloseTo(r.excessRiderHours - r.shortfallRiderHours, 9)
      expect(r.serviceLevel >= 0 && r.serviceLevel <= 1 && r.peakCoverage >= 0 && r.peakCoverage <= 1).toBe(true)
    }
  })
  it('P90 staffing plans more rider-hours and has no more shortfall than P50; fixed has the most excess', () => {
    const [fixed, p50, p90] = res
    expect(p90.plannedRiderHours).toBeGreaterThanOrEqual(p50.plannedRiderHours)
    expect(p90.shortfallRiderHours).toBeLessThanOrEqual(p50.shortfallRiderHours)
    expect(fixed.excessRiderHours).toBeGreaterThan(p90.excessRiderHours)
  })
})
