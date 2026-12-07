import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { AS_OF, ROLES } from '@/data/assumptions'
import type { CityId, PlaybookTask, Risk } from '@/data/types'
import { DecisionBadge, ExportButton, LayerTag, Note, PageHeader, Stat } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Input, Select } from '@/components/ui/input'
import { Table, Td, Th } from '@/components/ui/table'
import { PHASES, blockedBy, gateCriteria, getPlaybook, dayOfPlan, isHighRisk, isOverdue, readiness, riskScore } from '@/lib/playbook'
import { addDays, cn, formatDate } from '@/lib/utils'
import { useModel } from '@/store/useModel'
import { useStore } from '@/store/useStore'

const STATUSES: PlaybookTask['status'][] = ['Not started', 'In progress', 'Done', 'Blocked']

export default function Playbook() {
  const model = useModel()
  const playbooks = useStore((s) => s.playbooks)
  const updateTaskFor = useStore((s) => s.updateTask)
  const updateRiskFor = useStore((s) => s.updateRisk)
  const addRiskFor = useStore((s) => s.addRisk)
  const removeRiskFor = useStore((s) => s.removeRisk)
  const setStartFor = useStore((s) => s.setPlaybookStart)
  const thresholds = useStore((s) => s.thresholds)
  const [previewId, setPreviewId] = useState<CityId | null>(null)

  const city = (previewId && model.ranked.find((c) => c.id === previewId)) || model.launchCity || model.ranked[0] || null
  const isPreview = !!city && city.decision.decision !== 'Launch'
  // Each candidate city has its own plan: tasks, risks, start date and gate are never shared.
  const pb = getPlaybook(playbooks, city?.id ?? '', AS_OF)
  const { tasks, risks, start } = pb
  const updateTask = (id: string, patch: Partial<PlaybookTask>) => city && updateTaskFor(city.id, id, patch)
  const updateRisk = (id: string, patch: Partial<Risk>) => city && updateRiskFor(city.id, id, patch)
  const addRisk = (r: Risk) => city && addRiskFor(city.id, r)
  const removeRisk = (id: string) => city && removeRiskFor(city.id, id)
  const setStart = (d: string) => city && setStartFor(city.id, d)
  const day = dayOfPlan(start, AS_OF)

  if (!city)
    return (
      <>
        <PageHeader title="90-day launch playbook" description="Generated for the highest-ranked candidate marked Launch." />
        <Note>No expansion candidates. Change retail presence on the Market presence page.</Note>
      </>
    )

  const criteria = gateCriteria(city, pb, thresholds)
  const ready = readiness(tasks, criteria)
  const done = tasks.filter((t) => t.status === 'Done').length
  const overdue = tasks.filter((t) => isOverdue(t, day))

  const setStatus = (t: PlaybookTask, status: PlaybookTask['status']) => {
    if ((status === 'Done' || status === 'In progress') && blockedBy(t, tasks).length) return
    updateTask(t.id, { status })
  }

  return (
    <>
      <PageHeader
        title="90-day launch playbook"
        description="A validation-first launch plan for the top eligible candidate. Days 1–15 test the market; the day-15 go/no-go gate decides whether to commit to entry. Template tasks and risks are editable assumptions."
        actions={
          <>
            <Select value={city.id} onChange={(e) => setPreviewId(e.target.value as CityId)} aria-label="City">
              {model.ranked.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.decision.decision})
                </option>
              ))}
            </Select>
            <ExportButton
              filename={`dashops-playbook-${city.id}.csv`}
              rows={() =>
                tasks.map((t) => ({
                  phase: PHASES[t.phase - 1].name, task: t.title, owner: t.owner, start: addDays(start, t.startDay - 1), end: addDays(start, t.endDay - 1),
                  depends_on: t.dependsOn.map((id) => tasks.find((x) => x.id === id)?.title).join(' | '), critical: t.critical, status: t.status,
                }))
              }
            />
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium">{city.name}</span>
        <DecisionBadge decision={city.decision.decision} />
        <LayerTag kind="assumption" />
        {isPreview && <span className="text-xs text-warn">Preview only: this city is not marked Launch ({city.decision.reason.toLowerCase()}).</span>}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink-muted">
          Plan start
          <Input type="date" className="w-36" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} />
        </label>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Launch readiness" value={`${ready.score}%`} sub="50% critical tasks + 50% go/no-go criteria" />
        <Stat label="Day-15 gate: enter market?" value={ready.go ? 'Go' : 'No-go'} tone={ready.go ? 'good' : 'bad'} sub={`${criteria.filter((c) => c.pass).length}/${criteria.length} criteria met`} />
        <Stat label="Plan day" value={day < 1 ? `Starts in ${1 - day}d` : day > 90 ? 'Complete' : `Day ${day} of 90`} sub={`As of ${formatDate(AS_OF)}`} />
        <Stat label="Tasks" value={`${done}/${tasks.length} done`} sub={overdue.length ? `${overdue.length} overdue` : 'None overdue'} tone={overdue.length ? 'warn' : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title="Timeline" description="Bars show planned days; the line marks today. Bold tasks count toward readiness." />
          <CardBody className="space-y-4">
            {PHASES.map((p) => {
              const pt = tasks.filter((t) => t.phase === p.n)
              const pct = Math.round((pt.filter((t) => t.status === 'Done').length / pt.length) * 100)
              return (
                <div key={p.n}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium">
                      Days {p.days[0]}–{p.days[1]} · {p.name}
                    </span>
                    <span className="text-ink-muted">{pct}% done</span>
                  </div>
                  <div className="space-y-1">
                    {pt.map((t) => (
                      <div key={t.id} className="grid grid-cols-[minmax(0,220px)_1fr] items-center gap-2 text-xs">
                        <span className={cn('truncate', t.critical && 'font-medium')} title={t.title}>
                          {t.title}
                        </span>
                        <div className="relative h-3 rounded bg-stone-100">
                          <div
                            className={cn(
                              'absolute h-3 rounded',
                              t.status === 'Done' ? 'bg-good' : isOverdue(t, day) ? 'bg-bad' : t.status === 'In progress' ? 'bg-brand' : 'bg-brand/30',
                            )}
                            style={{ left: `${((t.startDay - 1) / 90) * 100}%`, width: `${Math.max(1.2, ((t.endDay - t.startDay + 1) / 90) * 100)}%` }}
                          />
                          {day >= 1 && day <= 90 && <div className="absolute -top-0.5 h-4 w-px bg-ink" style={{ left: `${((day - 0.5) / 90) * 100}%` }} />}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </CardBody>
        </Card>

        <Card className="h-fit">
          <CardHeader title="Go / no-go criteria" description="Checked at the day-15 gate and again before scaling." />
          <CardBody className="space-y-2">
            {criteria.map((c) => (
              <div key={c.label} className="flex items-start gap-2 text-xs">
                {c.pass ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-good" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bad" />}
                <span>
                  <span className="text-ink">{c.label}</span>
                  <span className="block text-ink-muted">{c.detail}</span>
                </span>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Tasks" description="A task can't start or finish until its dependencies are done." />
        <Table>
          <thead>
            <tr>
              <Th>Task</Th>
              <Th>Owner</Th>
              <Th>Dates</Th>
              <Th>Depends on</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => {
              const blockers = blockedBy(t, tasks)
              return (
                <tr key={t.id}>
                  <Td className="max-w-xs">
                    <div className={cn('text-sm', t.critical && 'font-medium')}>{t.title}</div>
                    <div className="text-xs text-ink-muted">
                      {PHASES[t.phase - 1].name}
                      {t.critical && ' · critical'}
                    </div>
                  </Td>
                  <Td>
                    <Select value={t.owner} onChange={(e) => updateTask(t.id, { owner: e.target.value })} aria-label="Owner">
                      {ROLES.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </Select>
                  </Td>
                  <Td className="whitespace-nowrap text-xs">
                    Day {t.startDay}–{t.endDay}
                    <div className="text-ink-muted">
                      {formatDate(addDays(start, t.startDay - 1))} – {formatDate(addDays(start, t.endDay - 1))}
                    </div>
                    {isOverdue(t, day) && <Badge tone="bad">Overdue</Badge>}
                  </Td>
                  <Td className="text-xs text-ink-muted">
                    {t.dependsOn.length ? t.dependsOn.map((id) => tasks.find((x) => x.id === id)?.title).join('; ') : '—'}
                    {blockers.length > 0 && <div className="mt-0.5 text-warn">Waiting on {blockers.length}</div>}
                  </Td>
                  <Td>
                    <Select value={t.status} onChange={(e) => setStatus(t, e.target.value as PlaybookTask['status'])} aria-label="Status">
                      {STATUSES.map((s) => (
                        <option key={s} value={s} disabled={(s === 'Done' || s === 'In progress') && blockers.length > 0}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title="Risk register"
          description="Score = likelihood × impact (1–9). Scores of 6 or more are high and need a mitigation."
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => addRisk({ id: `r${Date.now()}`, risk: 'New risk', likelihood: 2, impact: 2, mitigation: '', owner: 'Program Manager' })}
            >
              Add risk
            </Button>
          }
        />
        <Table>
          <thead>
            <tr>
              <Th>Risk</Th>
              <Th>Likelihood</Th>
              <Th>Impact</Th>
              <Th>Score</Th>
              <Th>Mitigation</Th>
              <Th>Owner</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {risks.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Input className="min-w-[220px]" value={r.risk} onChange={(e) => updateRisk(r.id, { risk: e.target.value })} />
                </Td>
                {(['likelihood', 'impact'] as const).map((k) => (
                  <Td key={k}>
                    <Select value={r[k]} onChange={(e) => updateRisk(r.id, { [k]: Number(e.target.value) as Risk['impact'] })} aria-label={k}>
                      <option value={1}>Low</option>
                      <option value={2}>Medium</option>
                      <option value={3}>High</option>
                    </Select>
                  </Td>
                ))}
                <Td>
                  <Badge tone={riskScore(r) >= 6 ? 'bad' : riskScore(r) >= 3 ? 'warn' : 'neutral'}>{riskScore(r)}</Badge>
                </Td>
                <Td>
                  <Input
                    className={cn('min-w-[220px]', isHighRisk(r) && !r.mitigation.trim() && 'border-bad')}
                    placeholder="Add a mitigation"
                    value={r.mitigation}
                    onChange={(e) => updateRisk(r.id, { mitigation: e.target.value })}
                  />
                </Td>
                <Td>
                  <Select value={r.owner} onChange={(e) => updateRisk(r.id, { owner: e.target.value })} aria-label="Owner">
                    {ROLES.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </Select>
                </Td>
                <Td>
                  <Button variant="ghost" size="sm" onClick={() => removeRisk(r.id)}>
                    Remove
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  )
}
