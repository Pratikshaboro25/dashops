// Assumption distributions for the financial risk simulation. Every value here is an editable assumption,
// not an estimate from data. Medians equal the deterministic base case, so zero spread reproduces it exactly.

export const RISK_VARIABLES = ['demand', 'aov', 'returnRate', 'deliveryCost', 'cac', 'ramp'] as const
export type RiskVariable = (typeof RISK_VARIABLES)[number]

export const VARIABLE_INFO: Record<RiskVariable, { label: string; distribution: string; why: string }> = {
  demand: {
    label: 'Order volume',
    distribution: 'Log-normal multiplier, median 1',
    why: 'Demand is positive and right-skewed: a new city can surprise upward more than it can fall below zero. New customers per month move with it, as in the existing scenarios.',
  },
  aov: {
    label: 'Average order value',
    distribution: 'Log-normal multiplier, median 1',
    why: 'Positive, with roughly symmetric percentage changes either way.',
  },
  returnRate: {
    label: 'Return rate',
    distribution: 'Logit-normal, median = base rate',
    why: 'A rate must stay between 0 and 1. A normal draw on the log-odds scale keeps it there without clipping.',
  },
  deliveryCost: {
    label: 'Delivery cost per order',
    distribution: 'Log-normal multiplier, median 1',
    why: 'Costs are positive and tend to overrun more than they underrun.',
  },
  cac: {
    label: 'Customer acquisition cost',
    distribution: 'Log-normal multiplier, median 1',
    why: 'Positive and right-skewed: paid acquisition in a new city can cost far more than planned.',
  },
  ramp: {
    label: 'Ramp-up time',
    distribution: 'Log-normal multiplier on months, rounded, kept between 1 and 36',
    why: 'Months to reach steady state are positive and skewed towards delays.',
  },
}

/** Spread of each variable. Multipliers and ramp: standard deviation of the log. Return rate: standard deviation of the log-odds. */
export type Spreads = Record<RiskVariable, number>

/** One pairwise correlation between the underlying normal draws (Gaussian copula). */
export interface CorrelationPair {
  a: RiskVariable
  b: RiskVariable
  rho: number
  why: string
}

export interface RiskConfig {
  draws: number
  seed: number
  spreads: Spreads
  correlations: CorrelationPair[]
}

export const SPREAD_LIMITS: Record<RiskVariable, { max: number; step: number }> = {
  demand: { max: 1, step: 0.01 },
  aov: { max: 0.5, step: 0.01 },
  returnRate: { max: 1, step: 0.01 },
  deliveryCost: { max: 0.6, step: 0.01 },
  cac: { max: 1, step: 0.01 },
  ramp: { max: 1, step: 0.01 },
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  draws: 10_000,
  seed: 2026,
  spreads: { demand: 0.25, aov: 0.08, returnRate: 0.25, deliveryCost: 0.15, cac: 0.3, ramp: 0.3 },
  correlations: [
    { a: 'demand', b: 'deliveryCost', rho: -0.3, why: 'More orders per area means shorter, batched trips' },
    { a: 'demand', b: 'ramp', rho: -0.4, why: 'Strong demand reaches steady state sooner' },
    { a: 'demand', b: 'cac', rho: -0.2, why: 'Strong organic demand lowers paid acquisition cost' },
    { a: 'aov', b: 'returnRate', rho: 0.3, why: 'Larger baskets with more sizes are returned more often' },
  ],
}

export const DRAW_LIMITS = { min: 1_000, max: 100_000 }

/** z-score of the 10th and 90th percentiles of a standard normal. */
export const Z90 = 1.2815515655446004
