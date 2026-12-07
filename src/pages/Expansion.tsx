import { MapContainer, CircleMarker, TileLayer, Tooltip as MapTooltip } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AS_OF, CITIES, DEFAULT_WEIGHTS, PARAMS, TIER_LABEL } from '@/data/assumptions'
import type { CityId, Evidence, ParamKey, SourceTier } from '@/data/types'
import { CHART, DecisionBadge, ExportButton, LayerTag, Note, PageHeader } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Input, NumberInput, Select } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Table, Td, Th } from '@/components/ui/table'
import { explainScore, weightsTotal } from '@/lib/scoring'
import { STATUS_LABEL, evidenceStatus } from '@/lib/confidence'
import { useModel } from '@/store/useModel'
import { useStore } from '@/store/useStore'
import { blankIndicators } from '@/lib/model'
import { useState } from 'react'

const decisionColor = { Launch: CHART.brand, Hold: CHART.warn, Scale: CHART.good, Fix: CHART.bad }

export default function Expansion() {
  const model = useModel()
  const weights = useStore((s) => s.weights)
  const setWeight = useStore((s) => s.setWeight)
  const setWeights = useStore((s) => s.setWeights)
  const indicators = useStore((s) => s.indicators)
  const setIndicator = useStore((s) => s.setIndicator)
  const thresholds = useStore((s) => s.thresholds)
  const total = weightsTotal(weights)
  const valid = Math.abs(total - 100) < 1e-9
  const candidates = model.ranked
  const [chosenCity, setEditCity] = useState<CityId | null>(null)
  // Fall back to the top candidate if the chosen city is no longer a candidate
  const editCity = candidates.some((c) => c.id === chosenCity) ? chosenCity : (candidates[0]?.id ?? null)

  const chartData = PARAMS.map((p) => {
    const short: Record<string, string> = { demand: 'Demand', demographics: 'Demographics', purchasingPower: 'Purchasing power', logistics: 'Logistics', competition: 'Competition', operatingCost: 'Operating cost', growth: 'Growth' }
    const row: Record<string, string | number> = { param: short[p.key] }
    candidates.forEach((c) => (row[c.name] = Math.round(c.score?.breakdown.find((b) => b.key === p.key)?.normalized ?? 0)))
    return row
  })
  const editing = editCity ? indicators.find((i) => i.city === editCity) ?? blankIndicators(editCity) : null

  return (
    <>
      <PageHeader
        title="City expansion engine"
        description="Ranks expansion candidates on a weighted opportunity score, then checks how much evidence stands behind each score. Existing retail markets are excluded."
        actions={
          <ExportButton
            filename="dashops-expansion-ranking.csv"
            rows={() =>
              candidates.map((c) => ({
                rank: c.rank,
                city: c.name,
                opportunity_score: c.score?.score.toFixed(1) ?? '',
                demo_confidence: c.demoConfidence?.confidence.toFixed(1) ?? '',
                verified_confidence: c.verifiedConfidence?.confidence.toFixed(1) ?? '',
                decision_uses: thresholds.confidenceBasis,
                decision: c.decision.decision,
                reason: c.decision.reason,
                risks: c.risks.join('; '),
                ...Object.fromEntries((c.score?.breakdown ?? []).map((b) => [`${b.key}_score`, b.normalized.toFixed(1)])),
              }))
            }
          />
        }
      />

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader
            title="Weights"
            description="Must total 100%."
            action={
              <div className="flex items-center gap-1">
              <LayerTag kind="assumption" />
              <Button variant="ghost" size="sm" onClick={() => setWeights(DEFAULT_WEIGHTS)}>
                Reset
              </Button>
              </div>
            }
          />
          <CardBody className="space-y-3">
            {PARAMS.map((p) => (
              <div key={p.key}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-ink-muted">
                    {p.label}
                    {!p.higherIsBetter && <span className="ml-1 text-ink-faint">(reversed)</span>}
                  </span>
                  <span className="tabular-nums font-medium">{weights[p.key]}%</span>
                </div>
                <Slider value={weights[p.key]} onChange={(v) => setWeight(p.key, v)} label={`${p.label} weight`} />
              </div>
            ))}
            <div className={`rounded-md px-3 py-2 text-sm ${valid ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad'}`}>
              Total {total}% {valid ? '' : `— adjust by ${100 - total > 0 ? '+' : ''}${100 - total}% to see rankings`}
            </div>
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Ranking" description={`Launch (eligible for validation) needs a score ≥ ${thresholds.launchMinScore}, ${thresholds.confidenceBasis === 'verified' ? 'verified' : 'demo'} confidence ≥ ${thresholds.launchMinConfidence}%, viable economics and feasible delivery. Demo confidence counts simulated evidence; verified counts only real, validated sources.`} action={<LayerTag kind="synthetic" />} />
            <Table>
              <thead>
                <tr>
                  <Th>#</Th>
                  <Th>City</Th>
                  <Th className="text-right">Opportunity</Th>
                  <Th className="text-right">Confidence: demo</Th>
                  <Th className="text-right">Confidence: verified</Th>
                  <Th>Why</Th>
                  <Th>Risks</Th>
                  <Th>Decision</Th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c) => {
                  const ex = c.score ? explainScore(c.score) : null
                  return (
                    <tr key={c.id}>
                      <Td className="tabular-nums text-ink-muted">{c.rank}</Td>
                      <Td className="font-medium">{c.name}</Td>
                      <Td className="text-right tabular-nums">{c.score ? `${c.score.score.toFixed(0)}/100` : '—'}</Td>
                      <Td className={`text-right tabular-nums ${thresholds.confidenceBasis === 'demonstration' ? 'font-medium' : 'text-ink-muted'}`}>
                        {c.demoConfidence ? `${c.demoConfidence.confidence.toFixed(0)}%` : '—'}
                      </Td>
                      <Td className={`text-right tabular-nums ${thresholds.confidenceBasis === 'verified' ? 'font-medium' : 'text-ink-muted'}`}>
                        {c.verifiedConfidence ? `${c.verifiedConfidence.confidence.toFixed(0)}%` : '—'}
                      </Td>
                      <Td className="text-xs text-ink-muted">
                        {ex ? (
                          <>
                            <div>Strong: {ex.strengths.join(', ')}</div>
                            <div>Weak: {ex.weaknesses.join(', ')}</div>
                          </>
                        ) : (
                          'Fix weights to score'
                        )}
                      </Td>
                      <Td className="text-xs text-ink-muted">
                        {c.risks.length ? (
                          <ul className="space-y-0.5">
                            {c.risks.map((r) => (
                              <li key={r}>{r}</li>
                            ))}
                          </ul>
                        ) : (
                          'None flagged'
                        )}
                      </Td>
                      <Td>
                        <DecisionBadge decision={c.decision.decision} />
                        <div className="mt-1 max-w-[200px] text-xs text-ink-muted">{c.decision.reason}</div>
                      </Td>
                    </tr>
                  )
                })}
                {!candidates.length && (
                  <tr>
                    <Td colSpan={8} className="text-ink-muted">No expansion candidates. Change retail presence on the Market presence page.</Td>
                  </tr>
                )}
              </tbody>
            </Table>
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Factor scores" description="Each factor scored 0–100 against its benchmark range." />
              <CardBody className="h-72">
                {valid ? (
                  <ResponsiveContainer>
                    <BarChart data={chartData} margin={{ left: -20, right: 4 }}>
                      <CartesianGrid stroke={CHART.grid} vertical={false} />
                      <XAxis dataKey="param" tick={{ fontSize: 10, fill: CHART.axis }} interval={0} angle={-25} textAnchor="end" height={55} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: CHART.axis }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      {candidates.map((c, i) => (
                        <Bar key={c.id} dataKey={c.name} fill={CHART.series[i % CHART.series.length]} radius={[2, 2, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <Note>Weights must total 100% before scores are shown.</Note>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Map" description="All six cities, coloured by decision." />
              <div className="h-72 overflow-hidden rounded-b-lg">
                <MapContainer center={[20.5, 79]} zoom={4} scrollWheelZoom={false} className="h-full w-full">
                  <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {model.cities.map((c) => {
                    const city = CITIES.find((x) => x.id === c.id)!
                    return (
                      <CircleMarker
                        key={c.id}
                        center={[city.lat, city.lon]}
                        radius={c.track === 'candidate' && c.score ? 6 + c.score.score / 10 : 9}
                        pathOptions={{ color: decisionColor[c.decision.decision], fillOpacity: 0.55, weight: 2 }}
                      >
                        <MapTooltip>
                          {c.name}: {c.decision.decision}
                          {c.score ? ` · score ${c.score.score.toFixed(0)}` : ` · ${c.track}`}
                        </MapTooltip>
                      </CircleMarker>
                    )
                  })}
                </MapContainer>
              </div>
            </Card>
          </div>
        </div>
      </div>

      {editing && (
        <Card className="mt-4">
          <CardHeader
            title="Indicators and evidence"
            description="Values and the evidence behind them. Replace simulated entries with real sources to raise confidence honestly."
            action={
              <Select value={editCity ?? ''} onChange={(e) => setEditCity(e.target.value as CityId)} aria-label="City to edit">
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            }
          />
          <Table>
            <thead>
              <tr>
                <Th>Factor</Th>
                <Th>Value</Th>
                <Th>Unit (benchmark range)</Th>
                <Th>Evidence type</Th>
                <Th>Data date</Th>
                <Th>Source link</Th>
              </tr>
            </thead>
            <tbody>
              {PARAMS.map((p) => {
                const e = editing.evidence[p.key]
                const set = (patch: Partial<Evidence>) =>
                  setIndicator(editing.city, { evidence: { ...editing.evidence, [p.key]: { ...e, ...patch, simulated: false } } })
                return (
                  <tr key={p.key}>
                    <Td>{p.label}</Td>
                    <Td>
                      <NumberInput value={editing.values[p.key]} onChange={(v) => setIndicator(editing.city, { values: { ...editing.values, [p.key as ParamKey]: v } })} step={p.max - p.min > 50 ? 5 : 1} />
                    </Td>
                    <Td className="text-xs text-ink-muted">
                      {p.unit} ({p.min}–{p.max})
                    </Td>
                    <Td>
                      <Select value={e.tier} onChange={(ev) => set({ tier: ev.target.value as SourceTier })} aria-label={`${p.label} evidence type`}>
                        {(Object.keys(TIER_LABEL) as SourceTier[]).map((t) => (
                          <option key={t} value={t}>
                            {TIER_LABEL[t]}
                          </option>
                        ))}
                      </Select>
                    </Td>
                    <Td>
                      <Input className="w-28" placeholder="YYYY-MM" value={e.date ?? ''} onChange={(ev) => set({ date: ev.target.value || null })} />
                    </Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        <Input className="w-44" placeholder="https://" value={e.url ?? ''} onChange={(ev) => set({ url: ev.target.value || null })} />
                        {(() => {
                          const st = evidenceStatus(e, AS_OF)
                          return <Badge tone={st === 'verified' ? 'good' : st === 'simulated' ? 'warn' : st === 'assumption' ? 'neutral' : 'bad'}>{STATUS_LABEL[st]}</Badge>
                        })()}
                      </div>
                    </Td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
          {(() => {
            const c = model.cities.find((x) => x.id === editing.city)
            if (!c?.confidence || !c.demoConfidence || !c.verifiedConfidence) return null
            const shown = c.verifiedConfidence
            return (
              <CardBody className="grid gap-3 md:grid-cols-[1fr_1fr]">
                <div className="text-sm">
                  <div className="font-medium">
                    Verified confidence {shown.confidence.toFixed(0)}%{' '}
                    <span className="font-normal text-ink-muted">· demo confidence {c.demoConfidence.confidence.toFixed(0)}%</span>
                  </div>
                  <div className="mt-1 text-xs text-ink-muted">
                    Verified: availability {(shown.availability * 100).toFixed(0)}% × 40% + reliability {(shown.reliability * 100).toFixed(0)}% × 35% +
                    recency {(shown.recency * 100).toFixed(0)}% × 25%. {(shown.verifiedShare * 100).toFixed(0)}% of the score weight is backed by
                    verified sources. A source counts as verified only if it is not simulated, has a source type, a valid http(s) link and a valid
                    data date no later than {AS_OF}. The app checks the link format only, not that the page supports the value.
                  </div>
                  {c.competitorSignals.length > 0 && (
                    <div className="mt-2 text-xs text-ink-muted">Sourced competitor signals for this city: {c.competitorSignals.join(', ')}</div>
                  )}
                </div>
                <div>
                  <div className="text-xs font-medium text-ink-muted">Evidence gaps to close</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-muted">
                    {shown.gaps.length ? shown.gaps.map((g) => <li key={g}>{g}</li>) : <li>None</li>}
                  </ul>
                </div>
              </CardBody>
            )
          })()}
        </Card>
      )}
    </>
  )
}
