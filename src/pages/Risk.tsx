import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART, DecisionBadge, LayerTag, Note, PageHeader, Stat } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Field, NumberInput, Select } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Table, Td, Th } from '@/components/ui/table'
import type { CityId } from '@/data/types'
import { HORIZON } from '@/risk/montecarlo'
import {
  DEFAULT_RISK_CONFIG, DRAW_LIMITS, RISK_VARIABLES, SPREAD_LIMITS, VARIABLE_INFO, Z90,
  type CorrelationPair, type RiskConfig, type RiskVariable,
} from '@/risk/assumptions'
import { DEFAULT_RISK_GATE, riskAdjustedDecision, type RiskGateSettings } from '@/risk/gate'
import type { CityRisk, CityRiskInput } from '@/risk/report'
import { useRiskReport } from '@/risk/useRiskReport'
import { cn, formatINR, formatNum, formatPct } from '@/lib/utils'
import { useModel } from '@/store/useModel'

const TARGETS = [12, 18, 24, 36] as const
const pct = (p: number | null | undefined, d = 1) => (p === null || p === undefined ? '—' : formatPct(p * 100, d))
const mult = (x: number) => `×${x.toFixed(2)}`
const PAIRS = RISK_VARIABLES.flatMap((a, i) => RISK_VARIABLES.slice(i + 1).map((b) => [a, b] as [RiskVariable, RiskVariable]))

/** Where to test each assumption in the real world, mapped to tasks in the 90-day playbook. */
const VALIDATE: Record<RiskVariable, string> = {
  demand: 'Customer interviews and the pincode demand estimate (playbook v1, v3)',
  aov: 'Price points and basket size in the 2–3 pincode soft launch (p1)',
  returnRate: 'Try-at-home and returns during the pilot (p2)',
  deliveryCost: 'Real rider quotes and the delivery feasibility run (v4, s4)',
  cac: 'A small paid-acquisition test before growth spend (g1)',
  ramp: 'The pilot ramp curve in the first pincodes (p1–p3)',
}

const GLOSSARY: [string, string][] = [
  ['Monte Carlo simulation', 'Run the same financial model thousands of times, each time with inputs drawn from the ranges below, and count how often each outcome happens.'],
  ['Unconditional probability', 'Share of all draws, including those that never pay back. Nothing is left out to make the number look better.'],
  ['Conditional P10 / P50 / P90', 'Among draws that do pay back within 36 months only: 10% pay back by P10, half by P50, 90% by P90.'],
  ['Standard error (±)', 'How much the estimate would move with a different random seed. It shrinks with more draws. It says nothing about whether the assumed ranges are right.'],
  ['CVaR 10%', 'Average 36-month cash position across the worst 10% of draws: what a bad outcome looks like on average.'],
  ['Rank regression (SRRC)', 'How strongly each input moves the 36-month cash position when all inputs vary together, from −1 to 1. A pattern inside the model, not proof of cause in a real city.'],
]

export default function Risk() {
  const model = useModel()
  const [config, setConfig] = useState<RiskConfig>(DEFAULT_RISK_CONFIG)
  const [gate, setGate] = useState<RiskGateSettings>(DEFAULT_RISK_GATE)
  const [focus, setFocus] = useState<CityId>('hyderabad')
  // Controls start open on wide screens and folded on phones, where they sit above the results.
  const [controlsOpen, setControlsOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(min-width: 1280px)').matches)
  const target = gate.targetMonths

  const inputs = useMemo<CityRiskInput[]>(
    () =>
      model.cities.map((c) => ({
        id: c.id,
        base: c.economics.base.inputs,
        deliveryCost: c.economics.base.deliveryCost,
        presets: Object.fromEntries(
          (['best', 'base', 'worst'] as const).map((k) => [k, { payback: c.economics[k].launch.paybackMonth, cum36: c.economics[k].launch.months[HORIZON - 1].cumulative }]),
        ) as CityRiskInput['presets'],
      })),
    [model],
  )
  const { report, running } = useRiskReport(config, inputs, target)
  const byId = report?.ok ? Object.fromEntries(report.cities.map((c) => [c.id, c])) : {}
  const cm = model.cities.find((c) => c.id === focus)!
  const r: CityRisk | undefined = byId[focus]
  const det = cm.economics.base
  const setSpread = (v: RiskVariable, s: number) => setConfig((c) => ({ ...c, spreads: { ...c.spreads, [v]: s } }))
  const rhoOf = (a: RiskVariable, b: RiskVariable) => config.correlations.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))?.rho ?? 0
  const setRho = (a: RiskVariable, b: RiskVariable, rho: number) =>
    setConfig((c) => {
      const rest = c.correlations.filter((p) => !((p.a === a && p.b === b) || (p.a === b && p.b === a)))
      const old = c.correlations.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))
      const next: CorrelationPair[] = rho === 0 ? rest : [...rest, { a, b, rho, why: old?.why ?? 'Edited' }]
      return { ...c, correlations: next }
    })
  const isDefault = JSON.stringify(config) === JSON.stringify(DEFAULT_RISK_CONFIG) && JSON.stringify(gate) === JSON.stringify(DEFAULT_RISK_GATE)

  return (
    <>
      <PageHeader
        title="Financial risk"
        description="How likely each city is to pay back its launch investment, and which assumptions drive that, from 10,000 simulated draws of the existing profitability model."
        actions={
          <>
            <Select value={focus} onChange={(e) => setFocus(e.target.value as CityId)} aria-label="City">
              {model.cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.track === 'existing' ? 'existing' : 'candidate'})
                </option>
              ))}
            </Select>
            <Button variant="outline" size="sm" disabled={isDefault} onClick={() => { setConfig(DEFAULT_RISK_CONFIG); setGate(DEFAULT_RISK_GATE) }}>
              Reset to defaults
            </Button>
          </>
        }
      />

      <Note className="mb-4">
        <span className="mr-2 inline-flex gap-1 align-middle"><LayerTag kind="assumption" /><LayerTag kind="synthetic" /></span>
        Statistical simulation, not machine learning. The input ranges are typed-in assumptions around the base case, and the base case itself uses simulated data.
        These results show how uncertain the plan is under those assumptions. They are not forecasts, not calibrated to real data, and not COYU performance.
      </Note>

      {report && !report.ok && (
        <div role="alert" className="mb-4 rounded-md border border-bad/40 bg-bad-soft px-3 py-2 text-sm text-bad">
          <div className="font-medium">The simulation didn't run. Fix these inputs:</div>
          <ul className="mt-1 list-disc pl-5">{report.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          {!r ? (
            <Card><CardBody className="text-sm text-ink-muted">{running ? 'Running 10,000 draws…' : 'No results yet.'}</CardBody></Card>
          ) : (
            <>
              <Headline r={r} target={target} paybackApplies={r.summary.paybackApplies} det={det} running={running} />
              {r.summary.paybackApplies ? <PaybackCharts r={r} target={target} basePayback={det.launch.paybackMonth} /> : (
                <Note>{cm.name} is an existing market with no launch investment in the model, so payback doesn't apply. Profitability risk is shown above and in the comparison below.</Note>
              )}
              <Sensitivity r={r} target={target} />
              <Deterministic r={r} cm={cm} />
            </>
          )}
          <Comparison model={model} byId={byId} gate={gate} target={target} onPick={setFocus} />
          <Methodology r={r} />
        </div>

        <aside className="order-first space-y-4 xl:order-none">
          <Button
            variant="outline"
            className="w-full justify-between xl:hidden"
            aria-expanded={controlsOpen}
            aria-controls="risk-controls"
            onClick={() => setControlsOpen((o) => !o)}
          >
            <span>Assumptions and gate</span>
            <span className="text-xs text-ink-muted">{gate.enabled ? `Gate on (${Math.round(gate.minProbability * 100)}%)` : 'Gate off'} · {formatNum(config.draws)} draws · {controlsOpen ? 'Hide' : 'Show'}</span>
          </Button>
          <div id="risk-controls" className={cn('space-y-4 xl:block', !controlsOpen && 'hidden')}>
          <Card>
            <CardHeader title="Assumptions" description="Spread around the base case. Medians stay at the base values." />
            <CardBody className="space-y-3">
              {RISK_VARIABLES.map((v) => {
                const s = config.spreads[v]
                const base = det.inputs.returnRate
                const lo = v === 'returnRate' ? 1 / (1 + Math.exp(-(Math.log(base / (1 - base)) - s * Z90))) : Math.exp(-s * Z90)
                const hi = v === 'returnRate' ? 1 / (1 + Math.exp(-(Math.log(base / (1 - base)) + s * Z90))) : Math.exp(s * Z90)
                return (
                  <div key={v}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="text-ink">{VARIABLE_INFO[v].label}</span>
                      <span className="text-xs tabular-nums text-ink-muted">{s === 0 ? 'fixed' : v === 'returnRate' ? `${pct(lo)} – ${pct(hi)}` : `${mult(lo)} – ${mult(hi)}`}</span>
                    </div>
                    <Slider value={s} min={0} max={SPREAD_LIMITS[v].max} step={SPREAD_LIMITS[v].step} onChange={(x) => setSpread(v, x)} label={`${VARIABLE_INFO[v].label} spread`} />
                  </div>
                )
              })}
              <p className="text-xs text-ink-muted">Ranges show where 80% of draws fall. {VARIABLE_INFO.demand.label} also moves new customers per month, as in the best/worst scenarios.</p>
              <details className="text-sm">
                <summary className="cursor-pointer text-ink-muted">Correlations between assumptions</summary>
                <p className="mt-2 text-xs text-ink-muted">Between −0.95 and 0.95. Combinations that contradict each other are rejected.</p>
                <div className="mt-1">
                  {PAIRS.map(([a, b]) => (
                    <Field key={`${a}-${b}`} label={`${VARIABLE_INFO[a].label} · ${VARIABLE_INFO[b].label}`}>
                      <NumberInput value={rhoOf(a, b)} min={-0.95} max={0.95} step={0.05} onChange={(x) => setRho(a, b, x)} className="w-20" aria-label={`Correlation ${a} ${b}`} />
                    </Field>
                  ))}
                </div>
              </details>
              <div className="border-t border-line pt-2">
                <Field label="Draws"><NumberInput value={config.draws} min={DRAW_LIMITS.min} max={DRAW_LIMITS.max} step={1000} onChange={(x) => setConfig((c) => ({ ...c, draws: Math.round(x) }))} aria-label="Draws" /></Field>
                <Field label="Random seed"><NumberInput value={config.seed} min={0} max={4294967295} onChange={(x) => setConfig((c) => ({ ...c, seed: Math.round(x) }))} aria-label="Random seed" /></Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Financial-risk gate" description="Off by default. Can add a Hold; can't approve a launch." />
            <CardBody className="space-y-1">
              <Field label="Apply the gate" asDiv>
                <Button variant={gate.enabled ? 'default' : 'outline'} size="sm" aria-pressed={gate.enabled} onClick={() => setGate((g) => ({ ...g, enabled: !g.enabled }))}>
                  {gate.enabled ? 'On' : 'Off'}
                </Button>
              </Field>
              <Field label="Payback target">
                <Select value={gate.targetMonths} onChange={(e) => setGate((g) => ({ ...g, targetMonths: Number(e.target.value) as RiskGateSettings['targetMonths'] }))} aria-label="Payback target">
                  {TARGETS.map((t) => <option key={t} value={t}>{t} months</option>)}
                </Select>
              </Field>
              <Field label="Minimum probability" hint="%">
                <NumberInput value={gate.minProbability} scale={100} min={0} max={100} step={5} onChange={(x) => setGate((g) => ({ ...g, minProbability: x }))} aria-label="Minimum probability" />
              </Field>
              <p className="pt-1 text-xs text-ink-muted">Simulated probabilities never count as market evidence, and Launch still means validation only, decided at the day-15 go/no-go review.</p>
            </CardBody>
          </Card>
          </div>
        </aside>
      </div>
    </>
  )
}

function Headline({ r, target, paybackApplies, det, running }: { r: CityRisk; target: number; paybackApplies: boolean; det: ReturnType<typeof useModel>['cities'][number]['economics']['base']; running: boolean }) {
  const s = r.summary
  const t = s.targets.find((x) => x.months === target)!
  const notBy36 = s.outcomes.beyondHorizon.p + s.outcomes.noRecovery.p
  return (
    <div className={cn('space-y-3', running && 'opacity-60')} aria-busy={running}>
      {paybackApplies && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={`Pays back within ${target} months`} value={pct(t.prob.p)} sub={`± ${pct(t.prob.se, 2)} sampling error · base case: ${det.launch.paybackMonth ? `month ${det.launch.paybackMonth}` : 'not in 36'}`} tone={t.prob.p >= 0.6 ? 'good' : t.prob.p >= 0.3 ? 'warn' : 'bad'} />
          <Stat label="Not paid back by month 36" value={pct(notBy36)} sub={`${pct(s.outcomes.beyondHorizon.p)} would recover later (extrapolated) · ${pct(s.outcomes.noRecovery.p)} not under these assumptions`} tone={notBy36 > 0.2 ? 'bad' : undefined} />
          <Stat label="Payback month, if it pays back" value={s.conditionalPayback ? `${formatNum(s.conditionalPayback.p50)}` : '—'} sub={s.conditionalPayback ? `P10 ${formatNum(s.conditionalPayback.p10)} · P90 ${formatNum(s.conditionalPayback.p90)} · ${pct(s.conditionalPayback.n / s.n, 0)} of draws` : 'No draw pays back'} />
          <Stat label="Loss after 36 months" value={pct(s.downside.lossAt36.p)} sub={`Worst 10% average ${formatINR(s.downside.cvar10, true)}`} tone={s.downside.lossAt36.p > 0.2 ? 'bad' : undefined} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Positive contribution per order" value={pct(s.positiveContribution.p)} sub={`Per order, any volume · ± ${pct(s.positiveContribution.se, 2)}`} />
        <Stat label="Operating profit in a steady-state month" value={pct(s.operatingProfit.p)} sub={`A month after ramp-up · ± ${pct(s.operatingProfit.se, 2)}`} tone={s.operatingProfit.p < 0.5 ? 'bad' : undefined} />
        <Stat label="Any profitable month within 36" value={pct(s.profitableWithin36.p)} sub={`Months 1–36 of the launch ramp · ± ${pct(s.profitableWithin36.se, 2)}`} />
        <Stat label="Expected contribution per order" value={formatINR(s.contributionPerOrder.mean)} sub={`Margin ${formatPct(s.aggregateMarginPct)} of net revenue · P10 ${formatINR(s.contributionPerOrder.p10)} · P90 ${formatINR(s.contributionPerOrder.p90)}`} />
      </div>
      <p className="text-xs text-ink-muted">
        <span className="font-medium text-ink">±</span> figures and the intervals under each payback target are sampling error only: how much the result would move with a different random seed. They don't include uncertainty about the assumed ranges themselves, which is larger and isn't measured here (see “What drives the risk”).
      </p>
    </div>
  )
}

function PaybackCharts({ r, target, basePayback }: { r: CityRisk; target: number; basePayback: number | null }) {
  const s = r.summary
  const hist = [
    ...r.histogram.slice(1).map((c, i) => ({ m: String(i + 1), share: (c / s.n) * 100, kind: 'paid' })),
    { m: '>36', share: s.outcomes.beyondHorizon.p * 100, kind: 'later' },
    { m: 'None', share: s.outcomes.noRecovery.p * 100, kind: 'none' },
  ]
  const curve = s.curve.map((p, m) => ({ m, p: p * 100 }))
  const colour = { paid: CHART.brand, later: CHART.warn, none: CHART.bad } as const
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="When the investment pays back" description="Share of all draws by payback month. Amber: would recover after month 36 if steady state held (extrapolated). Red: no payback under these assumptions." />
        <CardBody>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={hist} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="m" tick={{ fontSize: 10, fill: CHART.axis }} interval={5} />
              <YAxis tick={{ fontSize: 10, fill: CHART.axis }} unit="%" />
              <Tooltip formatter={(v) => `${Number(v).toFixed(1)}% of draws`} labelFormatter={(l) => (l === '>36' ? 'After month 36' : l === 'None' ? 'No payback' : `Month ${l}`)} />
              <Bar dataKey="share" isAnimationActive={false}>
                {hist.map((h) => <Cell key={h.m} fill={colour[h.kind as keyof typeof colour]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Chance of payback by each month" description="Cumulative and unconditional: every draw stays in the denominator." />
        <CardBody>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={curve} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="m" type="number" domain={[0, 36]} ticks={[0, 6, 12, 18, 24, 30, 36]} tick={{ fontSize: 10, fill: CHART.axis }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: CHART.axis }} unit="%" />
              <Tooltip formatter={(v) => `${Number(v).toFixed(1)}%`} labelFormatter={(l) => `By month ${l}`} />
              <ReferenceLine x={target} stroke={CHART.warn} strokeDasharray="4 3" label={{ value: `Target ${target}`, fontSize: 10, fill: CHART.axis, position: 'insideTopRight' }} />
              {basePayback && <ReferenceLine x={basePayback} stroke={CHART.axis} strokeDasharray="2 3" label={{ value: 'Base case', fontSize: 10, fill: CHART.axis, position: 'insideBottomRight' }} />}
              <Line type="stepAfter" dataKey="p" stroke={CHART.brand} dot={false} strokeWidth={2} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
          <div className="mt-2 grid grid-cols-4 gap-2 text-center text-xs">
            {s.targets.map((t) => (
              <div key={t.months} className="rounded-md bg-canvas px-1 py-1.5">
                <div className="text-ink-muted">≤ {t.months} mo</div>
                <div className="font-semibold tabular-nums text-ink">{pct(t.prob.p)}</div>
                <div className="tabular-nums text-ink-faint">{pct(t.prob.lo)}–{pct(t.prob.hi)}</div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  )
}

function Sensitivity({ r, target }: { r: CityRisk; target: number }) {
  const t = r.tornado
  const bars = t.bars.map((b) => ({ name: VARIABLE_INFO[b.variable].label, low: (b.lowCum36 - t.baseCum36) / 1e5, high: (b.highCum36 - t.baseCum36) / 1e5 }))
  const g = r.global
  const ranked = [...RISK_VARIABLES].filter((v) => g.firstOrder[v] !== null).sort((a, b) => (g.firstOrder[b] ?? 0) - (g.firstOrder[a] ?? 0))
  const fmtMult = (v: RiskVariable, x: number | null) => (x === null ? '—' : v === 'returnRate' ? pct(x) : mult(x))
  return (
    <Card>
      <CardHeader title="What drives the risk" description="How the 36-month cash position responds to each assumption. Patterns inside the model, not causes measured in a real city." />
      <CardBody className="grid gap-6 lg:grid-cols-2">
        <div>
          <div className="mb-1 text-xs font-medium text-ink">One at a time (tornado)</div>
          <p className="mb-2 text-xs text-ink-muted">Each assumption moved to its 10th and 90th percentile, others at base. ₹ lakh change vs base ({formatINR(t.baseCum36, true)}).</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={bars} layout="vertical" stackOffset="sign" margin={{ top: 0, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} horizontal={false} />
              <XAxis type="number" tick={{ fontSize: 10, fill: CHART.axis }} />
              <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10, fill: CHART.axis }} />
              <Tooltip formatter={(v, n) => [`${Number(v) >= 0 ? '+' : ''}${Number(v).toFixed(1)} L`, n === 'low' ? 'At P10' : 'At P90']} />
              <ReferenceLine x={0} stroke={CHART.axis} />
              <Bar dataKey="low" stackId="s" fill={CHART.brandLight} isAnimationActive={false} />
              <Bar dataKey="high" stackId="s" fill={CHART.brand} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-1 flex gap-4 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: CHART.brandLight }} />Assumption at P10 (low)</span>
            <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: CHART.brand }} />At P90 (high)</span>
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-ink">All at once (global)</div>
          <p className="mb-2 text-xs text-ink-muted">
            η² is how much the 36-month cash position varies with each assumption on its own. Because assumptions are correlated, these are overlapping associations, not unique contributions: they can add up to more than 100%, and none means “X% of the risk is caused by this”. SRRC is the rank-regression coefficient with the others held fixed (fit R² = {g.r2.toFixed(2)}).
          </p>
          <Table>
            <thead><tr><Th>Assumption</Th><Th className="text-right">η² (overlapping)</Th><Th className="text-right">SRRC</Th></tr></thead>
            <tbody>
              {ranked.map((v) => (
                <tr key={v}>
                  <Td>{VARIABLE_INFO[v].label}</Td>
                  <Td className="text-right tabular-nums">{pct(g.firstOrder[v], 0)}</Td>
                  <Td className="text-right tabular-nums">{g.srrc[v]?.toFixed(2) ?? '—'}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
        <div className="lg:col-span-2">
          <div className="mb-1 text-xs font-medium text-ink">What would need to change</div>
          <p className="mb-2 text-xs text-ink-muted">Each assumption alone, others at base. Multipliers are relative to the base case.</p>
          <Table className="min-w-[640px]">
            <thead>
              <tr><Th>Assumption</Th><Th>Payback within {target} months {r.breakEvens[0]?.paybackMetAtBase ? 'stops when' : 'needs'}</Th><Th>Contribution per order turns negative at</Th><Th>Validate it with</Th></tr>
            </thead>
            <tbody>
              {(ranked.length ? ranked : RISK_VARIABLES).map((v) => {
                const b = r.breakEvens.find((x) => x.variable === v)!
                const dir = ['demand', 'aov'].includes(v) ? (b.paybackMetAtBase ? 'below' : 'at least') : b.paybackMetAtBase ? 'above' : 'at most'
                return (
                  <tr key={v}>
                    <Td>{VARIABLE_INFO[v].label}</Td>
                    <Td className="tabular-nums">{r.summary.paybackApplies ? (b.forPayback === null ? 'Not reached in tested range' : `${dir} ${fmtMult(v, b.forPayback)}`) : 'n/a'}</Td>
                    <Td className="tabular-nums">{b.forContribution === null ? (['demand', 'cac', 'ramp'].includes(v) ? 'No effect per order' : 'Not reached in tested range') : fmtMult(v, b.forContribution)}</Td>
                    <Td className="text-xs text-ink-muted">{VALIDATE[v]}</Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </div>
      </CardBody>
    </Card>
  )
}

function Deterministic({ r, cm }: { r: CityRisk; cm: ReturnType<typeof useModel>['cities'][number] }) {
  return (
    <Card>
      <CardHeader title="Fixed scenarios vs the simulation" description="The best, base and worst presets from Targets & data, and where each sits among the 10,000 draws." />
      <CardBody>
        <Table>
          <thead><tr><Th>Scenario</Th><Th>Payback</Th><Th className="text-right">36-month cash position</Th><Th className="text-right">Share of draws doing worse or equal</Th></tr></thead>
          <tbody>
            {(['best', 'base', 'worst'] as const).map((k) => {
              const e = cm.economics[k]
              return (
                <tr key={k}>
                  <Td className="capitalize">{k}</Td>
                  <Td>{r.summary.paybackApplies ? (e.launch.paybackMonth ? `Month ${e.launch.paybackMonth}` : 'Not in 36 months') : 'n/a'}</Td>
                  <Td className="text-right tabular-nums">{formatINR(e.launch.months[HORIZON - 1].cumulative, true)}</Td>
                  <Td className="text-right tabular-nums">{pct(r.presetPercentiles[k], 0)}</Td>
                </tr>
              )
            })}
            <tr>
              <Td>Simulation median</Td>
              <Td>{r.summary.conditionalPayback ? `Month ${formatNum(r.summary.conditionalPayback.p50)} if it pays back` : '—'}</Td>
              <Td className="text-right tabular-nums">{formatINR(r.summary.downside.cum36P50, true)}</Td>
              <Td className="text-right tabular-nums">50%</Td>
            </tr>
          </tbody>
        </Table>
      </CardBody>
    </Card>
  )
}

function Comparison({ model, byId, gate, target, onPick }: { model: ReturnType<typeof useModel>; byId: Record<string, CityRisk>; gate: RiskGateSettings; target: number; onPick: (c: CityId) => void }) {
  return (
    <Card>
      <CardHeader
        title="City comparison"
        description={`All cities share the same random draws, so differences come from the cities' inputs, not sampling noise. Risk-adjusted decisions use the gate ${gate.enabled ? 'as set' : '(currently off, so they match)'}.`}
      />
      <CardBody>
        <p className="mb-2 text-xs text-ink-muted md:hidden">Scroll sideways for all columns.</p>
        <Table className="min-w-[720px]">
          <thead>
            <tr>
              <Th className="sticky left-0 bg-white">City</Th><Th>Decision</Th><Th>Risk-adjusted</Th>
              {TARGETS.map((t) => <Th key={t} className={cn('text-right', t === target && 'text-ink')}>≤ {t} mo</Th>)}
              <Th className="text-right">Not by 36</Th><Th className="text-right">Profit, steady month</Th><Th className="whitespace-nowrap text-right">Worst 10%</Th>
            </tr>
          </thead>
          <tbody>
            {model.cities.map((c) => {
              const r = byId[c.id]
              const adj = riskAdjustedDecision(c.decision, r?.summary ?? null, gate)
              const s = r?.summary
              const applies = s?.paybackApplies
              return (
                <tr key={c.id}>
                  <Td className="sticky left-0 bg-white"><button type="button" className="whitespace-nowrap text-left text-brand hover:underline" onClick={() => onPick(c.id)}>{c.name}</button></Td>
                  <Td className="whitespace-nowrap"><DecisionBadge decision={c.decision.decision} /></Td>
                  <Td className="whitespace-nowrap">
                    <DecisionBadge decision={adj.adjusted.decision} />
                    {adj.changed && <Badge tone="warn" className="ml-1">gate</Badge>}
                  </Td>
                  {TARGETS.map((t) => <Td key={t} className="text-right tabular-nums">{applies ? pct(s!.targets.find((x) => x.months === t)!.prob.p, 0) : 'n/a'}</Td>)}
                  <Td className="text-right tabular-nums">{applies ? pct(s!.outcomes.beyondHorizon.p + s!.outcomes.noRecovery.p, 0) : 'n/a'}</Td>
                  <Td className="text-right tabular-nums">{s ? pct(s.operatingProfit.p, 0) : '—'}</Td>
                  <Td className="whitespace-nowrap text-right tabular-nums">{applies ? formatINR(s!.downside.cvar10, true) : 'n/a'}</Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        <p className="mt-2 text-xs text-ink-muted">Profit, steady month = share of draws with positive operating profit in a month after ramp-up. Worst 10% = average 36-month cash position in the worst tenth of draws. Existing cities have no launch investment in the model, so payback columns don't apply. Decisions come from the rule engine; the simulation can only add a Hold when the gate is on.</p>
      </CardBody>
    </Card>
  )
}

function Methodology({ r }: { r: CityRisk | undefined }) {
  const c = r?.summary.convergence
  return (
    <Card>
      <CardHeader title="Method, accuracy and terms" />
      <CardBody className="space-y-4 text-sm">
        <details>
          <summary className="cursor-pointer font-medium text-ink">How the simulation works</summary>
          <div className="mt-2 space-y-2 text-ink-muted">
            <p>Each draw picks a value for six assumptions and runs the same profitability functions as the Profitability page (contribution per order, monthly P&amp;L, 36-month launch ramp). There is one set of formulas; the simulation only changes their inputs.</p>
            <Table>
              <thead><tr><Th>Assumption</Th><Th>Distribution</Th><Th>Why</Th></tr></thead>
              <tbody>{RISK_VARIABLES.map((v) => <tr key={v}><Td>{VARIABLE_INFO[v].label}</Td><Td>{VARIABLE_INFO[v].distribution}</Td><Td className="text-xs">{VARIABLE_INFO[v].why}</Td></tr>)}</tbody>
            </Table>
            <p>Related assumptions move together through a Gaussian copula: correlated normal draws are turned into each distribution. A correlation set that contradicts itself is rejected rather than silently fixed.</p>
            <p>Draws that don't pay back by month 36 are split in two. If steady-state monthly operating profit is positive, the model would recover after month 36 (“would recover later”). If it isn't, there is no payback under these assumptions. The model can't say what would happen if the business changed later.</p>
            <p>The “recover later” month is an extrapolation: 36 + ⌈remaining deficit ÷ steady-state monthly operating profit⌉. It assumes that, after month 36, monthly orders, order value, costs, acquisition spend and fixed costs stay at that draw's steady-state values; that there is no further investment, discounting, inflation, churn or competitive response; and that nothing else changes.{r?.summary.outcomes.beyondHorizonMedianMonth ? ` Median extrapolated month for this city: ${formatNum(r.summary.outcomes.beyondHorizonMedianMonth)}.` : ''} It is never counted in any payback probability.</p>
          </div>
        </details>
        <details>
          <summary className="cursor-pointer font-medium text-ink">Two kinds of uncertainty</summary>
          <div className="mt-2 space-y-2 text-ink-muted">
            <p><span className="text-ink">Sampling error</span> comes from using a finite number of draws. It is small and measured: the ± figures and the table below.</p>
            <p><span className="text-ink">Assumption uncertainty</span> comes from not knowing the right ranges. It is usually far larger, isn't measured here, and only real-world validation reduces it.</p>
            {c && (
              <Table>
                <thead><tr><Th>Draws</Th><Th className="text-right">P(payback ≤ {c.targetMonths} mo)</Th><Th className="text-right">± standard error</Th></tr></thead>
                <tbody>
                  {c.checkpoints.map((k) => <tr key={k.n}><Td className="tabular-nums">{formatNum(k.n)}</Td><Td className="text-right tabular-nums">{pct(k.p, 2)}</Td><Td className="text-right tabular-nums">{pct(k.se, 2)}</Td></tr>)}
                  <tr><Td>Batch means (10 × {formatNum(r!.summary.n / 10)})</Td><Td /><Td className="text-right tabular-nums">{pct(c.batchSe, 2)}</Td></tr>
                </tbody>
              </Table>
            )}
          </div>
        </details>
        <details>
          <summary className="cursor-pointer font-medium text-ink">Terms</summary>
          <dl className="mt-2 space-y-2">{GLOSSARY.map(([t, d]) => <div key={t}><dt className="text-ink">{t}</dt><dd className="text-ink-muted">{d}</dd></div>)}</dl>
        </details>
        <p className="text-xs text-ink-muted">Data provenance: base inputs from the Profitability model (simulated operations, assumption costs); ranges and correlations are editable assumptions; random seed {DEFAULT_RISK_CONFIG.seed} by default. Engine checked against an independent Python implementation (docs/ml/MONTE_CARLO.md).</p>
      </CardBody>
    </Card>
  )
}
