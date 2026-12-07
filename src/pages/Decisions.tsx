import { Check, X } from 'lucide-react'
import { DecisionBadge, ExportButton, Note, PageHeader } from '@/components/shared'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { formatINR } from '@/lib/utils'
import { useModel } from '@/store/useModel'
import { useStore } from '@/store/useStore'
import { dashState } from '@/lib/presence'

export default function Decisions() {
  const model = useModel()
  const thresholds = useStore((s) => s.thresholds)
  const groups = [
    {
      title: `Existing retail markets (Dash confirmed live in ${model.existing.filter((c) => dashState(c.presence) === 'confirmed').length} of ${model.existing.length})`,
      cities: model.existing,
    },
    { title: 'Expansion candidates', cities: model.ranked },
  ]
  return (
    <>
      <PageHeader
        title="Scale, Fix, Launch or Hold"
        description="One decision per city, produced by rules applied to the latest data. Nothing here is typed in by hand. Change an input anywhere in the app and the decisions update."
        actions={
          <ExportButton
            filename="dashops-decisions.csv"
            rows={() =>
              model.cities.map((c) => ({
                city: c.name,
                track: c.track,
                decision: c.decision.decision,
                reason: c.decision.reason,
                checks: c.decision.checks.map((x) => `${x.pass ? 'PASS' : 'FAIL'} ${x.rule} (${x.detail})`).join('; '),
              }))
            }
          />
        }
      />

      {groups.map((g) => (
        <section key={g.title} className="mb-6">
          <h2 className="mb-2 text-sm font-semibold text-ink-muted">{g.title}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {g.cities.map((c) => (
              <Card key={c.id}>
                <CardHeader
                  title={c.name}
                  description={
                    c.track === 'existing'
                      ? `Base-case profit ${formatINR(c.economics.base.monthly.operatingProfit, true)}/month`
                      : `Rank ${c.rank} · score ${c.score?.score.toFixed(0) ?? '—'} · demo confidence ${c.demoConfidence?.confidence.toFixed(0) ?? '—'}% · verified ${c.verifiedConfidence?.confidence.toFixed(0) ?? '—'}%`
                  }
                  action={<DecisionBadge decision={c.decision.decision} />}
                />
                <CardBody className="space-y-2">
                  <p className="text-sm">{c.decision.reason}</p>
                  <ul className="space-y-1">
                    {c.decision.checks.map((x) => (
                      <li key={x.rule} className="flex items-start gap-2 text-xs">
                        {x.pass ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-good" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bad" />}
                        <span>
                          <span className="text-ink">{x.rule}</span>
                          <span className="text-ink-muted"> · {x.detail}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      ))}

      <Card>
        <CardHeader title="Rule precedence" description="When rules conflict, the first matching rule wins." />
        <CardBody className="grid gap-4 text-sm md:grid-cols-2">
          <div>
            <div className="font-medium">Existing retail markets</div>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-ink-muted">
              <li>
                <b className="text-ink">Fix</b> if any KPI is in critical breach or the base case makes a monthly operating loss. Fixing comes before
                growing.
              </li>
              <li>
                <b className="text-ink">Scale</b> if every KPI is on target and the city is profitable.
              </li>
              <li>
                <b className="text-ink">Hold</b> otherwise (profitable with warning-level breaches): maintain and monitor, no new investment.
              </li>
            </ol>
            <p className="mt-2 text-xs text-ink-muted">Alerts use the last {thresholds.alertWindowDays} days of operations data.</p>
          </div>
          <div>
            <div className="font-medium">Expansion candidates</div>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-ink-muted">
              <li>
                Evidence confidence ≥ {thresholds.launchMinConfidence}%, using {thresholds.confidenceBasis === 'verified' ? 'verified sources only' : 'demo evidence (simulated evidence counted)'}{' '}
                (change under Targets & data). Checked first: a score built on weak evidence shouldn't drive a launch. The day-15 entry gate
                always requires verified confidence.
              </li>
              <li>Opportunity score ≥ {thresholds.launchMinScore}.</li>
              <li>Positive contribution per order and payback within {thresholds.maxPaybackMonths} months (base case).</li>
              <li>60-minute delivery feasible.</li>
            </ol>
            <p className="mt-2 text-xs text-ink-muted">
              The first failed check gives <b>Hold</b>. All passing gives <b>Launch</b>, which means the city is eligible for launch validation, not a
              confirmed market entry. The 90-day playbook starts with market validation, and the day-15 go/no-go gate decides whether to commit
              operational spend.
            </p>
          </div>
        </CardBody>
      </Card>
      <Note className="mt-4">Outputs are based on simulated data and illustrative thresholds. They show how the tool works and are not recommendations for COYU.</Note>
    </>
  )
}
