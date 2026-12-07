import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS } from '@/data/assumptions'
import { SOURCES } from '@/data/sourced'
import type { ScenarioKey } from '@/data/types'
import { LayerTag, Note, PageHeader } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Field, NumberInput, Select } from '@/components/ui/input'
import { Table, Td, Th } from '@/components/ui/table'
import { formatDate } from '@/lib/utils'
import { useStore } from '@/store/useStore'

export default function Settings() {
  const kpis = useStore((s) => s.kpis)
  const setKpi = useStore((s) => s.setKpi)
  const thresholds = useStore((s) => s.thresholds)
  const setThresholds = useStore((s) => s.setThresholds)
  const scenarios = useStore((s) => s.scenarios)
  const setScenario = useStore((s) => s.setScenario)

  return (
    <>
      <PageHeader title="Targets & data" description="Every threshold the rules use, the scenario presets, and where each piece of data comes from." />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="KPI targets"
            description="Breaching the target raises a warning; passing the critical line raises a critical alert."
            action={
              <Button variant="ghost" size="sm" onClick={() => DEFAULT_KPIS.forEach((k) => setKpi(k.key, k))}>
                Reset
              </Button>
            }
          />
          <Table>
            <thead>
              <tr>
                <Th>KPI</Th>
                <Th>Direction</Th>
                <Th>Target</Th>
                <Th>Critical</Th>
              </tr>
            </thead>
            <tbody>
              {kpis.map((k) => (
                <tr key={k.key}>
                  <Td>{k.label}</Td>
                  <Td className="text-xs text-ink-muted">{k.direction === 'above' ? 'Higher is better' : 'Lower is better'}</Td>
                  <Td>
                    <NumberInput className="w-20" value={k.target} step={k.format === 'score' ? 0.1 : 0.5} onChange={(v) => setKpi(k.key, { target: v })} />
                  </Td>
                  <Td>
                    <NumberInput className="w-20" value={k.critical} step={k.format === 'score' ? 0.1 : 0.5} onChange={(v) => setKpi(k.key, { critical: v })} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {kpis.some((k) => (k.direction === 'above' ? k.critical > k.target : k.critical < k.target)) && (
            <CardBody>
              <Note className="bg-bad-soft text-bad">A critical line is on the wrong side of its target. Critical should be worse than the target.</Note>
            </CardBody>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Decision thresholds"
              action={
                <Button variant="ghost" size="sm" onClick={() => setThresholds(DEFAULT_THRESHOLDS)}>
                  Reset
                </Button>
              }
            />
            <CardBody className="divide-y divide-line/60 py-2">
              <Field label="Minimum opportunity score to launch">
                <NumberInput value={thresholds.launchMinScore} min={0} max={100} onChange={(v) => setThresholds({ launchMinScore: v })} />
              </Field>
              <Field label="Minimum evidence confidence to launch" hint="%">
                <NumberInput value={thresholds.launchMinConfidence} min={0} max={100} onChange={(v) => setThresholds({ launchMinConfidence: v })} />
              </Field>
              <Field label="Launch rule uses" hint="demo counts simulated evidence">
                <Select
                  value={thresholds.confidenceBasis}
                  onChange={(e) => setThresholds({ confidenceBasis: e.target.value as 'verified' | 'demonstration' })}
                  aria-label="Evidence basis for the Launch rule"
                >
                  <option value="demonstration">Demo evidence</option>
                  <option value="verified">Verified only</option>
                </Select>
              </Field>
              <Field label="Maximum payback period" hint="months">
                <NumberInput value={thresholds.maxPaybackMonths} min={1} max={36} onChange={(v) => setThresholds({ maxPaybackMonths: v })} />
              </Field>
              <Field label="Alert window for decisions" hint="days">
                <NumberInput value={thresholds.alertWindowDays} min={7} max={90} onChange={(v) => setThresholds({ alertWindowDays: v })} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Scenario presets"
              description="Applied to every city's inputs in the profitability simulator."
              action={
                <Button variant="ghost" size="sm" onClick={() => (['best', 'base', 'worst'] as ScenarioKey[]).forEach((k) => setScenario(k, DEFAULT_SCENARIOS[k]))}>
                  Reset
                </Button>
              }
            />
            <Table>
              <thead>
                <tr>
                  <Th />
                  <Th>Orders ×</Th>
                  <Th>Return rate ± pts</Th>
                  <Th>Delivery cost ×</Th>
                  <Th>CAC ×</Th>
                </tr>
              </thead>
              <tbody>
                {(['best', 'base', 'worst'] as ScenarioKey[]).map((k) => (
                  <tr key={k}>
                    <Td className="capitalize">{k}</Td>
                    <Td>
                      <NumberInput className="w-16" value={scenarios[k].ordersMult} step={0.05} min={0} onChange={(v) => setScenario(k, { ordersMult: v })} />
                    </Td>
                    <Td>
                      <NumberInput className="w-16" value={scenarios[k].returnRateDelta} scale={100} step={0.5} onChange={(v) => setScenario(k, { returnRateDelta: v })} />
                    </Td>
                    <Td>
                      <NumberInput className="w-16" value={scenarios[k].deliveryCostMult} step={0.05} min={0} onChange={(v) => setScenario(k, { deliveryCostMult: v })} />
                    </Td>
                    <Td>
                      <NumberInput className="w-16" value={scenarios[k].cacMult} step={0.05} min={0} onChange={(v) => setScenario(k, { cacMult: v })} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      </div>

      <Card className="mt-4">
        <CardHeader title="Data layers" />
        <CardBody className="grid gap-4 text-sm md:grid-cols-3">
          <div>
            <LayerTag kind="sourced" />
            <p className="mt-2 text-ink-muted">Public facts with a link: COYU's reported city presence and competitor information. Accessed {formatDate(AS_OF)}. Not confirmed by COYU.</p>
          </div>
          <div>
            <LayerTag kind="assumption" />
            <p className="mt-2 text-ink-muted">Settings chosen for this project: weights, KPI targets, thresholds, benchmark ranges, cost inputs. All editable and illustrative.</p>
          </div>
          <div>
            <LayerTag kind="synthetic" />
            <p className="mt-2 text-ink-muted">
              Simulated data: daily operations for existing cities, size availability, candidate indicators and their evidence profiles. Designed to exercise every decision path.
            </p>
          </div>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Sources" />
        <Table>
          <thead>
            <tr>
              <Th>Publisher</Th>
              <Th>Title</Th>
              <Th>Reported</Th>
              <Th>Link</Th>
            </tr>
          </thead>
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.id}>
                <Td>{s.publisher}</Td>
                <Td className="text-xs">{s.title}</Td>
                <Td className="text-xs text-ink-muted">{s.reportedDate ?? 'Not shown'}</Td>
                <Td>
                  <a href={s.url} target="_blank" rel="noreferrer" className="break-all text-xs text-brand hover:underline">
                    {s.url}
                  </a>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Note className="mt-4">
        DashOps is an independent portfolio project, not an official COYU assignment. KPI targets, weights, decision outputs and operational data are illustrative and
        are not COYU information.
      </Note>
    </>
  )
}
