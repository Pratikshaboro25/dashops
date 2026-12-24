// Benchmark: 10,000 draws per city through the existing economics engine. Run: npm run bench:risk
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from '../src/data/assumptions'
import { SEED_PRESENCE } from '../src/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '../src/data/synthetic'
import type { CityId, EconomicsInputs } from '../src/data/types'
import { buildModel, syncFromOps } from '../src/lib/model'
import { DEFAULT_RISK_CONFIG } from '../src/risk/assumptions'
import { sampleNormals, simulate, summarise, toDraws } from '../src/risk/montecarlo'

const ops = generateOps()
const economics = Object.fromEntries(Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)])) as Record<CityId, EconomicsInputs>
const model = buildModel({ presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY, economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops }, AS_OF)
const time = (f: () => void, reps = 5) => {
  f()
  const t: number[] = []
  for (let r = 0; r < reps; r++) {
    const s = performance.now()
    f()
    t.push(performance.now() - s)
  }
  t.sort((a, b) => a - b)
  return { median: t[Math.floor(reps / 2)], min: t[0], max: t[reps - 1] }
}
const cfg = DEFAULT_RISK_CONFIG
console.log('node', process.version)
console.log('sample 10k correlated normals (ms)', time(() => sampleNormals(cfg)))
const normals = sampleNormals(cfg)
for (const c of model.cities) {
  const b = c.economics.base
  console.log(c.id, 'simulate + summarise 10k (ms)', time(() => summarise(simulate(b.inputs, b.deliveryCost, toDraws(normals, cfg, b.inputs.returnRate)), b.inputs.launchInvestment)))
}
console.log('all 6 cities incl. sampling (ms)', time(() => {
  const nn = sampleNormals(cfg)
  for (const c of model.cities) { const b = c.economics.base; summarise(simulate(b.inputs, b.deliveryCost, toDraws(nn, cfg, b.inputs.returnRate)), b.inputs.launchInvestment) }
}))
