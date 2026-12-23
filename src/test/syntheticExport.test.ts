// The committed CSVs in data/synthetic/ must equal what the app's generator produces today.
// If this fails, run `npm run export:synthetic` and commit the result.
import { describe, expect, it } from 'vitest'
import { buildSyntheticTables } from '@/ml/syntheticExport'
import { InferenceMonitor } from '@/ml/monitoring'
import dailyOps from '../../data/synthetic/daily_ops.csv?raw'
import cities from '../../data/synthetic/cities.csv?raw'
import reference from '../../data/synthetic/reference_kpis_30d.json?raw'

describe('synthetic data export', () => {
  const t = buildSyntheticTables()
  it('committed files match the generator', () => {
    expect(dailyOps).toBe(t.dailyOpsCsv)
    expect(cities).toBe(t.citiesCsv)
    expect(reference).toBe(t.referenceJson)
  })
  it('every exported row is labelled synthetic', () => {
    const rows = t.dailyOpsCsv.trim().split('\n').slice(1)
    expect(rows).toHaveLength(540)
    expect(rows.every((r) => r.endsWith(',synthetic'))).toBe(true)
  })
})

describe('inference monitor', () => {
  it('counts events by kind and lists model versions', () => {
    const m = new InferenceMonitor(3)
    const e = (kind: 'inference' | 'fallback') => ({ at: '2026-12-07', modelId: 'm', modelVersion: '0.1.0', kind, detail: '' })
    m.record(e('inference'))
    m.record(e('fallback'))
    m.record(e('inference'))
    m.record(e('inference')) // oldest dropped at the limit of 3
    expect(m.summary()).toMatchObject({ inferences: 2, fallbacks: 1, versions: ['m@0.1.0'] })
  })
})
