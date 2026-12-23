// Guardrails between model outputs and the existing decision engine.
// The engine in src/lib/decisions.ts stays the single source of decisions. This layer can only make a
// decision MORE cautious: a failed model check can turn Launch or Scale into Hold. Nothing here can
// remove a failed check, skip the evidence gate, or turn Hold or Fix into anything else.
import type { DecisionResult, RuleCheck } from '@/lib/decisions'
import { checkValue, type OutputKind } from './artifact'
import type { MethodType } from './taxonomy'

/** Off by default. While false, applyMlSignals returns the engine's decision object untouched. */
export const ML_EXTENSION_ENABLED = false

export interface MlSignal {
  modelId: string
  modelVersion: string
  methodType: MethodType
  rule: string // e.g. "P(payback ≤ 18 months) ≥ 60%"
  value: number
  kind: OutputKind
  /** What the model says about the rule. Only `false` has any effect on the decision. */
  pass: boolean
  detail: string
}

export interface GuardedDecision extends DecisionResult {
  /** Signals that were valid and considered. */
  mlConsidered: MlSignal[]
  /** Signals rejected as invalid (NaN, out of range, malformed), with the reason. */
  mlRejected: { signal: unknown; reason: string }[]
  /** True when a model check changed the decision. */
  mlChanged: boolean
}

function signalProblem(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return 'not an object'
  const x = s as Partial<MlSignal>
  if (typeof x.modelId !== 'string' || !x.modelId) return 'missing modelId'
  if (typeof x.modelVersion !== 'string' || !x.modelVersion) return 'missing modelVersion'
  if (typeof x.rule !== 'string' || !x.rule) return 'missing rule'
  if (typeof x.pass !== 'boolean') return 'pass must be true or false'
  if (!x.kind) return 'missing kind'
  return checkValue(x.value, x.kind)
}

const GO: DecisionResult['decision'][] = ['Launch', 'Scale']

/**
 * Applies model checks to a decision from the rule engine.
 * - A model check that fails is appended to the checks; Launch or Scale becomes Hold.
 * - A model check that passes is appended as information only and changes nothing.
 * - Every original check is kept exactly as it was, so a failed rule can't be hidden.
 */
export function applyMlSignals(base: DecisionResult, signals: unknown[], enabled: boolean = ML_EXTENSION_ENABLED): DecisionResult | GuardedDecision {
  if (!enabled) return base
  const considered: MlSignal[] = []
  const rejected: { signal: unknown; reason: string }[] = []
  for (const s of signals) {
    const problem = signalProblem(s)
    if (problem) rejected.push({ signal: s, reason: problem })
    else considered.push(s as MlSignal)
  }
  const mlChecks: RuleCheck[] = considered.map((s) => ({
    rule: `[${s.methodType}] ${s.rule}`,
    pass: s.pass,
    detail: `${s.detail} (model ${s.modelId} v${s.modelVersion})`,
  }))
  const checks = [...base.checks.map((c) => ({ ...c })), ...mlChecks]
  const blocking = considered.filter((s) => !s.pass)
  if (blocking.length && GO.includes(base.decision)) {
    return {
      decision: 'Hold',
      reason: `Model check failed: ${blocking.map((s) => s.rule).join('; ')}. Rule-engine result was ${base.decision}: ${base.reason}`,
      checks,
      mlConsidered: considered,
      mlRejected: rejected,
      mlChanged: true,
    }
  }
  return { decision: base.decision, reason: base.reason, checks, mlConsidered: considered, mlRejected: rejected, mlChanged: false }
}
