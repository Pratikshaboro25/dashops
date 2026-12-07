// Scale, Fix, Launch or Hold. Rules are checked in a fixed order; the first rule that applies wins.
import type { Thresholds } from '@/data/assumptions'
import type { Decision } from '@/data/types'
import type { Alert } from './ops'

const lower = (s: string) => s.toLowerCase().replace('sla', 'SLA').replace('s/m/l', 'S/M/L')

export interface RuleCheck {
  rule: string
  pass: boolean
  detail: string
}

export interface DecisionResult {
  decision: Decision
  reason: string
  checks: RuleCheck[]
}

/**
 * Existing markets. Precedence:
 * 1. Fix   – any critical KPI alert, or a monthly operating loss
 * 2. Scale – no open alerts and a monthly operating profit
 * 3. Hold  – only warning-level alerts: maintain and monitor, no new investment
 */
export function decideExisting(input: {
  hasOpsData: boolean
  alerts: Alert[]
  operatingProfit: number | null
}): DecisionResult {
  if (!input.hasOpsData || input.operatingProfit === null)
    return {
      decision: 'Hold',
      reason: 'No operations data for this city yet',
      checks: [{ rule: 'Operations data available', pass: false, detail: 'Add data before deciding' }],
    }
  const critical = input.alerts.filter((a) => a.status === 'critical')
  const warnings = input.alerts.filter((a) => a.status === 'warning')
  const profitable = input.operatingProfit > 0
  const checks: RuleCheck[] = [
    {
      rule: 'No critical KPI breaches',
      pass: critical.length === 0,
      detail: critical.length ? critical.map((a) => a.label).join(', ') : 'None',
    },
    {
      rule: 'Monthly operating profit',
      pass: profitable,
      detail: profitable ? 'Profitable in base case' : 'Loss-making in base case',
    },
    {
      rule: 'No warning-level breaches',
      pass: warnings.length === 0,
      detail: warnings.length ? warnings.map((a) => a.label).join(', ') : 'None',
    },
  ]
  if (critical.length || !profitable) {
    const parts = []
    if (critical.length) parts.push(`critical breach in ${critical.map((a) => lower(a.label)).join(', ')}`)
    if (!profitable) parts.push('operating loss in the base case')
    return { decision: 'Fix', reason: `Fix first: ${parts.join('; ')}`, checks }
  }
  if (warnings.length === 0)
    return { decision: 'Scale', reason: 'All KPIs on target and profitable', checks }
  return {
    decision: 'Hold',
    reason: `Profitable, but ${warnings.length} KPI${warnings.length > 1 ? 's' : ''} below target. Maintain and monitor`,
    checks,
  }
}

/**
 * Expansion candidates. Precedence (first failure gives Hold):
 * 1. Evidence confidence – a score we can't trust shouldn't drive a launch
 * 2. Opportunity score
 * 3. Unit economics – positive contribution per order and payback within the limit
 * 4. 60-minute delivery feasibility
 * All pass → Launch, meaning eligible for launch validation: start the 90-day playbook, whose day-15
 * go/no-go gate decides actual market entry. It is not a confirmed market entry.
 */
export function decideCandidate(
  input: {
    score: number | null
    confidence: number | null
    confidenceBasis?: 'verified' | 'demonstration'
    contributionPerOrder: number
    paybackMonth: number | null
    deliveryFeasible: boolean
    deliveryBottleneck: string | null
  },
  t: Thresholds,
): DecisionResult {
  const checks: RuleCheck[] = [
    {
      rule: `${input.confidenceBasis === 'demonstration' ? 'Demo' : 'Verified'} evidence confidence ≥ ${t.launchMinConfidence}%`,
      pass: input.confidence !== null && input.confidence >= t.launchMinConfidence,
      detail:
        input.confidence === null
          ? 'No evidence data'
          : `${input.confidence.toFixed(0)}%${input.confidenceBasis === 'demonstration' ? ' (simulated evidence counted, not verified)' : ''}`,
    },
    {
      rule: `Opportunity score ≥ ${t.launchMinScore}`,
      pass: input.score !== null && input.score >= t.launchMinScore,
      detail: input.score === null ? 'Not scored (check weights and indicators)' : `${input.score.toFixed(0)}/100`,
    },
    {
      rule: 'Positive contribution per order',
      pass: input.contributionPerOrder > 0,
      detail: `₹${Math.round(input.contributionPerOrder).toLocaleString('en-IN')} per order (base case)`,
    },
    {
      rule: `Payback within ${t.maxPaybackMonths} months`,
      pass: input.paybackMonth !== null && input.paybackMonth <= t.maxPaybackMonths,
      detail: input.paybackMonth === null ? 'No payback within 36 months' : `Month ${input.paybackMonth}`,
    },
    {
      rule: '60-minute delivery feasible',
      pass: input.deliveryFeasible,
      detail: input.deliveryFeasible ? 'All checks pass' : `Fails: ${input.deliveryBottleneck}`,
    },
  ]
  const reasons: Record<number, string> = {
    0: 'Not enough reliable evidence yet. Close the evidence gaps first',
    1: 'Opportunity score below the launch threshold',
    2: 'Unit economics negative in the base case',
    3: 'Investment payback too slow',
    4: '60-minute delivery not feasible with current assumptions',
  }
  const firstFail = checks.findIndex((c) => !c.pass)
  if (firstFail === -1)
    return {
      decision: 'Launch',
      reason:
        input.confidenceBasis === 'demonstration'
          ? 'Eligible for launch validation on demo evidence only. Sources must be verified, and the day-15 go/no-go gate passed, before any market entry'
          : 'Eligible for launch validation: passes verified evidence, score, economics and delivery checks. Market entry still depends on the day-15 go/no-go gate',
      checks,
    }
  return { decision: 'Hold', reason: reasons[firstFail], checks }
}
