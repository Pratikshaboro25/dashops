// Optional financial-risk gate. Off by default. It produces one model signal and passes it through the Phase 0
// guardrail (applyMlSignals), which can only turn Launch or Scale into Hold. It never reads or writes evidence
// confidence, and it never replaces the day-15 go/no-go gate.
import type { DecisionResult } from '@/lib/decisions'
import { applyMlSignals, type GuardedDecision, type MlSignal } from '@/ml/guardrails'
import type { RiskSummary } from './montecarlo'

export interface RiskGateSettings {
  enabled: boolean
  targetMonths: 12 | 18 | 24 | 36
  minProbability: number // 0–1
}

export const DEFAULT_RISK_GATE: RiskGateSettings = { enabled: false, targetMonths: 18, minProbability: 0.6 }

export function riskSignal(summary: RiskSummary, g: RiskGateSettings): MlSignal | null {
  if (!summary.paybackApplies) return null
  const t = summary.targets.find((x) => x.months === g.targetMonths)
  if (!t) return null
  return {
    modelId: 'payback-monte-carlo',
    modelVersion: '1.0.0',
    methodType: 'statistical-simulation',
    rule: `P(payback ≤ ${g.targetMonths} months) ≥ ${Math.round(g.minProbability * 100)}%`,
    value: t.prob.p,
    kind: 'probability',
    pass: t.prob.p >= g.minProbability,
    detail: `${(t.prob.p * 100).toFixed(1)}% of ${summary.n.toLocaleString('en-IN')} simulated draws (assumption-driven, not market evidence)`,
  }
}

export interface RiskAdjusted {
  original: DecisionResult
  adjusted: DecisionResult | GuardedDecision
  changed: boolean
}

export function riskAdjustedDecision(original: DecisionResult, summary: RiskSummary | null, g: RiskGateSettings): RiskAdjusted {
  const signal = summary ? riskSignal(summary, g) : null
  const adjusted = applyMlSignals(original, signal ? [signal] : [], g.enabled)
  return { original, adjusted, changed: adjusted.decision !== original.decision }
}
