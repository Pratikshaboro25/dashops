// Writes data/verification/montecarlo_ts_reference.json for the Python reference check. Run: npm run export:risk-reference
import { mkdirSync, writeFileSync } from 'node:fs'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from '../src/data/assumptions'
import { SEED_PRESENCE } from '../src/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '../src/data/synthetic'
import type { CityId, EconomicsInputs } from '../src/data/types'
import { buildModel, syncFromOps } from '../src/lib/model'
import { buildReference } from '../src/risk/referenceExport'

const ops = generateOps()
const economics = Object.fromEntries(Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)])) as Record<CityId, EconomicsInputs>
const model = buildModel({ presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY, economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops }, AS_OF)
mkdirSync('data/verification', { recursive: true })
writeFileSync('data/verification/montecarlo_ts_reference.json', JSON.stringify(buildReference(model)) + '\n')
console.log('Wrote data/verification/montecarlo_ts_reference.json')
