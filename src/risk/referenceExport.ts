// Exports engine inputs and outputs for the independent Python check (ml/dashops_ml/reference_mc.py).
// The TypeScript engine stays the single source of truth; this file only records what it produced.
import type { EconomicsInputs } from '@/data/types'
import type { Model } from '@/lib/model'
import { DEFAULT_RISK_CONFIG, RISK_VARIABLES, SPREAD_LIMITS, type RiskConfig, type RiskVariable } from './assumptions'
import { HORIZON, sampleNormals, simulate, summarise, toDraws } from './montecarlo'
import { normalStream } from './random'

const zeroSpreads = Object.fromEntries(RISK_VARIABLES.map((v) => [v, 0])) as Record<RiskVariable, number>

export const REFERENCE_SCENARIOS: { name: string; config: RiskConfig }[] = [
  { name: 'defaults', config: DEFAULT_RISK_CONFIG },
  {
    name: 'stress',
    config: {
      draws: 10_000,
      seed: 99,
      spreads: Object.fromEntries(RISK_VARIABLES.map((v) => [v, SPREAD_LIMITS[v].max * 0.8])) as Record<RiskVariable, number>,
      correlations: [
        { a: 'demand', b: 'ramp', rho: -0.6, why: 'stress test' },
        { a: 'deliveryCost', b: 'returnRate', rho: 0.4, why: 'stress test' },
        { a: 'cac', b: 'ramp', rho: 0.35, why: 'stress test' },
      ],
    },
  },
  { name: 'zero-spread', config: { ...DEFAULT_RISK_CONFIG, draws: 1_000, spreads: zeroSpreads } },
]

const PER_DRAW = 300

export function buildReference(model: Model) {
  const cities = model.cities.map((c) => {
    const b = c.economics.base
    return {
      id: c.id,
      base_inputs: b.inputs as EconomicsInputs,
      delivery_cost: b.deliveryCost,
      deterministic: {
        contribution: b.perOrder.contribution,
        steady_profit: b.monthly.operatingProfit,
        payback: b.launch.paybackMonth,
        cum36: b.launch.months[HORIZON - 1].cumulative,
        peak_cash: b.launch.peakCashNeed,
      },
    }
  })
  const first = normalStream(DEFAULT_RISK_CONFIG.seed)
  const results = REFERENCE_SCENARIOS.map(({ name, config }) => {
    const normals = sampleNormals(config)
    return {
      name,
      config,
      cities: Object.fromEntries(
        model.cities.map((c) => {
          const b = c.economics.base
          const s = simulate(b.inputs, b.deliveryCost, toDraws(normals, config, b.inputs.returnRate))
          const sum = summarise(s, b.inputs.launchInvestment)
          return [c.id, {
            summary: {
              curve: sum.curve,
              paid_back: sum.outcomes.paidBack.p,
              beyond_horizon: sum.outcomes.beyondHorizon.p,
              no_recovery: sum.outcomes.noRecovery.p,
              conditional_payback: sum.conditionalPayback,
              positive_contribution: sum.positiveContribution.p,
              operating_profit: sum.operatingProfit.p,
              contribution_mean: sum.contributionPerOrder.mean,
              loss_at_36: sum.downside.lossAt36.p,
              cum36_p5: sum.downside.cum36P5,
              cvar10: sum.downside.cvar10,
              peak_cash_p90: sum.downside.peakCashP90,
            },
            first_draws: {
              payback: Array.from(s.payback.slice(0, PER_DRAW)),
              cum36: Array.from(s.cum36.slice(0, PER_DRAW)),
              contribution: Array.from(s.contribution.slice(0, PER_DRAW)),
            },
          }]
        }),
      ),
    }
  })
  return {
    generated_by: 'src/risk/referenceExport.ts (npm run export:risk-reference)',
    note: 'Outputs of the production TypeScript engine, compared against an independent Python reference in ml/tests/test_reference_mc.py.',
    first_normals: Array.from({ length: 12 }, () => first()),
    cities,
    scenarios: results,
  }
}
