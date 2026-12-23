// The committed engine outputs used by the Python check must equal what the engine produces today.
// If this fails after an intended change, run `npm run export:risk-reference` and commit the result.
import { describe, expect, it } from 'vitest'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import type { CityId, EconomicsInputs } from '@/data/types'
import { buildModel, syncFromOps } from '@/lib/model'
import { buildReference } from '@/risk/referenceExport'
import committed from '../../data/verification/montecarlo_ts_reference.json?raw'

describe('Monte Carlo reference export', () => {
  it('committed reference matches the current engine', () => {
    const ops = generateOps()
    const economics = Object.fromEntries(Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)])) as Record<CityId, EconomicsInputs>
    const model = buildModel({ presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY, economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops }, AS_OF)
    expect(committed).toBe(JSON.stringify(buildReference(model)) + '\n')
  })
})
