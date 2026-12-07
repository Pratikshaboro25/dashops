// 90-day launch playbook: template tasks, progress, risks, readiness and go/no-go.
import type { Thresholds } from '@/data/assumptions'
import type { PlaybookTask, Risk } from '@/data/types'
import type { CityModel } from './model'

export const PHASES = [
  { n: 1, name: 'Market validation', days: [1, 15] },
  { n: 2, name: 'Operational setup', days: [16, 30] },
  { n: 3, name: 'Pilot', days: [31, 45] },
  { n: 4, name: 'Growth', days: [46, 60] },
  { n: 5, name: 'Optimization', days: [61, 90] },
] as const

const t = (
  id: string,
  phase: number,
  title: string,
  owner: string,
  startDay: number,
  endDay: number,
  dependsOn: string[] = [],
  critical = false,
): PlaybookTask => ({ id, phase, title, owner, startDay, endDay, dependsOn, critical, status: 'Not started' })

export const TEMPLATE_TASKS: PlaybookTask[] = [
  t('v1', 1, 'Customer research: 30 interviews with target shoppers', 'Program Manager', 1, 8, [], true),
  t('v2', 1, 'Competitor mapping: delivery promise, assortment, pricing', 'Program Manager', 1, 7),
  t('v3', 1, 'Demand estimate by pincode', 'Program Manager', 9, 12, ['v1'], true),
  t('v4', 1, 'Shortlist fulfilment locations and run the delivery feasibility model', 'City Lead', 8, 14, ['v2'], true),
  t('v5', 1, 'Day-15 go/no-go review', 'Program Manager', 15, 15, ['v3', 'v4'], true),
  t('s1', 2, 'Sign fulfilment location lease', 'City Lead', 16, 22, ['v5'], true),
  t('s2', 2, 'Onboard brands and vendors for the city', 'Category Manager', 16, 24, ['v5']),
  t('s3', 2, 'Plan opening inventory by size curve', 'Supply Chain Lead', 25, 30, ['s2'], true),
  t('s4', 2, 'Sign delivery partner and set peak rider roster', 'Ops Manager', 16, 26, ['v5'], true),
  t('s5', 2, 'Hire hub staff and stylists', 'HR Partner', 23, 30, ['s1']),
  t('p1', 3, 'Soft launch in 2–3 pincodes', 'City Lead', 31, 32, ['s1', 's3', 's4'], true),
  t('p2', 3, 'Test 60-minute SLA and try-at-home flow', 'Ops Manager', 33, 42, ['p1'], true),
  t('p3', 3, 'Collect customer feedback and resolve top issues', 'CX Lead', 33, 45, ['p1']),
  t('g1', 4, 'Launch acquisition campaigns', 'Marketing Lead', 46, 60, ['p2']),
  t('g2', 4, 'Local partnerships (stylists, events, corporates)', 'Marketing Lead', 46, 60, ['p2']),
  t('g3', 4, 'Retention: repeat-order offers and styling follow-ups', 'CX Lead', 50, 60, ['p3']),
  t('g4', 4, 'Expand service area if SLA holds', 'City Lead', 52, 60, ['p2']),
  t('o1', 5, 'Reduce delivery cost per order (batching, zones)', 'Ops Manager', 61, 80, ['g4']),
  t('o2', 5, 'Improve SLA compliance to target', 'Ops Manager', 61, 80, ['p2']),
  t('o3', 5, 'City P&L review against the base case', 'Finance Partner', 75, 85, ['g1'], true),
  t('o4', 5, 'Day-90 Scale / Fix / Hold decision', 'Program Manager', 86, 90, ['o3'], true),
]

export const TEMPLATE_RISKS: Risk[] = [
  { id: 'r1', risk: 'Peak-hour traffic breaks the 60-minute promise', likelihood: 3, impact: 3, mitigation: 'Smaller peak-hour zones; buffer riders', owner: 'Ops Manager' },
  { id: 'r2', risk: 'Wrong size curve leads to stockouts and returns', likelihood: 2, impact: 3, mitigation: 'Use sales by size from similar cities; weekly rebalancing', owner: 'Supply Chain Lead' },
  { id: 'r3', risk: 'Low brand awareness slows the order ramp', likelihood: 2, impact: 2, mitigation: '', owner: 'Marketing Lead' },
  { id: 'r4', risk: 'Delivery partner unable to supply peak riders', likelihood: 2, impact: 3, mitigation: 'Sign a backup fleet partner', owner: 'Ops Manager' },
  { id: 'r5', risk: 'Fulfilment location lease delayed', likelihood: 1, impact: 2, mitigation: 'Keep two shortlisted sites', owner: 'City Lead' },
]

export const riskScore = (r: Risk) => r.likelihood * r.impact // 1–9
export const isHighRisk = (r: Risk) => riskScore(r) >= 6

export function dayOfPlan(startDate: string, asOf: string): number {
  const ms = new Date(asOf + 'T00:00:00Z').getTime() - new Date(startDate + 'T00:00:00Z').getTime()
  return Math.floor(ms / 86_400_000) + 1 // start date is day 1
}

export function blockedBy(task: PlaybookTask, all: PlaybookTask[]): PlaybookTask[] {
  return task.dependsOn
    .map((id) => all.find((x) => x.id === id))
    .filter((x): x is PlaybookTask => !!x && x.status !== 'Done')
}

export function isOverdue(task: PlaybookTask, day: number) {
  return task.status !== 'Done' && task.endDay < day
}

/** A task should start only after each dependency has ended. Lists any task scheduled too early. */
export function scheduleConflicts(tasks: PlaybookTask[]): string[] {
  const out: string[] = []
  for (const task of tasks)
    for (const id of task.dependsOn) {
      const dep = tasks.find((x) => x.id === id)
      if (dep && dep.endDay >= task.startDay)
        out.push(`"${task.title}" starts on day ${task.startDay} but depends on "${dep.title}" ending day ${dep.endDay}`)
    }
  return out
}

export interface GateCriterion {
  label: string
  pass: boolean
  detail: string
}

/** Readiness = 50% critical-task completion + 50% share of go/no-go criteria met. */
export function readiness(tasks: PlaybookTask[], criteria: GateCriterion[]) {
  const critical = tasks.filter((x) => x.critical)
  const taskShare = critical.length ? critical.filter((x) => x.status === 'Done').length / critical.length : 0
  const criteriaShare = criteria.length ? criteria.filter((c) => c.pass).length / criteria.length : 0
  return {
    score: Math.round(100 * (0.5 * taskShare + 0.5 * criteriaShare)),
    taskShare,
    criteriaShare,
    go: criteria.every((c) => c.pass),
  }
}

// ---------- One playbook per candidate city ----------

export interface CityPlaybook {
  start: string
  tasks: PlaybookTask[]
  risks: Risk[]
}

/** A fresh copy of the template, so cities never share task or risk objects. */
export const newPlaybook = (start: string): CityPlaybook => ({
  start,
  tasks: TEMPLATE_TASKS.map((t) => ({ ...t, dependsOn: [...t.dependsOn] })),
  risks: TEMPLATE_RISKS.map((r) => ({ ...r })),
})

export type PlaybookMap = Partial<Record<string, CityPlaybook>>

/** Returns the city's saved playbook, or a fresh template if it has none yet. */
export const getPlaybook = (map: PlaybookMap, city: string, start: string) => map[city] ?? newPlaybook(start)

/** Applies a change to one city's playbook only, creating it from the template on first edit. */
export function patchPlaybook(map: PlaybookMap, city: string, start: string, f: (p: CityPlaybook) => CityPlaybook): PlaybookMap {
  return { ...map, [city]: f(getPlaybook(map, city, start)) }
}

/**
 * Day-15 go/no-go criteria for one city's playbook. Market entry must rest on real sources,
 * so the evidence criterion always uses verified confidence, whatever basis the Launch rule uses.
 */
export function gateCriteria(city: CityModel, pb: CityPlaybook, t: Thresholds): GateCriterion[] {
  const base = city.economics.base
  const phase1Critical = pb.tasks.filter((x) => x.phase === 1 && x.critical)
  const openHighRisks = pb.risks.filter((r) => isHighRisk(r) && !r.mitigation.trim())
  return [
    {
      label: `Verified evidence confidence ≥ ${t.launchMinConfidence}%`,
      pass: (city.verifiedConfidence?.confidence ?? 0) >= t.launchMinConfidence,
      detail: `${city.verifiedConfidence?.confidence.toFixed(0) ?? '—'}% verified (demo: ${city.demoConfidence?.confidence.toFixed(0) ?? '—'}%)`,
    },
    { label: `Opportunity score ≥ ${t.launchMinScore}`, pass: (city.score?.score ?? 0) >= t.launchMinScore, detail: `${city.score?.score.toFixed(0) ?? '—'}/100` },
    { label: '60-minute delivery feasible', pass: city.delivery.feasible, detail: city.delivery.bottleneck ? `Fails: ${city.delivery.bottleneck}` : 'All checks pass' },
    { label: 'Positive contribution per order', pass: base.perOrder.contribution > 0, detail: `₹${Math.round(base.perOrder.contribution)}` },
    {
      label: `Payback within ${t.maxPaybackMonths} months`,
      pass: base.launch.paybackMonth !== null && base.launch.paybackMonth <= t.maxPaybackMonths,
      detail: base.launch.paybackMonth ? `Month ${base.launch.paybackMonth}` : 'Not within 36 months',
    },
    {
      label: 'Market validation tasks complete',
      pass: phase1Critical.every((x) => x.status === 'Done'),
      detail: `${phase1Critical.filter((x) => x.status === 'Done').length}/${phase1Critical.length} critical tasks done`,
    },
    { label: 'No high risks without mitigation', pass: openHighRisks.length === 0, detail: openHighRisks.length ? openHighRisks.map((r) => r.risk).join('; ') : 'None' },
  ]
}
