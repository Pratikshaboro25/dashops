import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AS_OF, ROLES, cityName } from '@/data/assumptions'
import { SIZE_AVAILABILITY } from '@/data/synthetic'
import type { ActionStatus, CityId, DailyOps, KpiTarget, SizeKey } from '@/data/types'
import { CHART, ExportButton, LayerTag, Note, PageHeader, StatusBadge } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Input, Select } from '@/components/ui/input'
import { Table, Td, Th } from '@/components/ui/table'
import { cityAlerts, lastNDays } from '@/lib/model'
import { DASH_LABEL, dashState } from '@/lib/presence'
import { computeKpis, contributionFromOps, kpiStatus, totals } from '@/lib/ops'
import { addDays, formatDate, formatINR, formatNum } from '@/lib/utils'
import { useModel } from '@/store/useModel'
import { OPS, useStore } from '@/store/useStore'

/** Formats a KPI value for display. */
const fmt = (v: number | null, t: KpiTarget) => {
  if (v === null) return '—'
  const d = t.format === 'score' ? 2 : 1
  const breached = kpiStatus(v, t) !== 'ok'
  const text = (x: number) => (t.format === 'score' ? x.toFixed(d) : `${x.toFixed(d)}%`)
  // If rounding would make a breached value look equal to its target, say which side it is on.
  if (breached && Number(v.toFixed(d)) === t.target) return `${t.direction === 'above' ? 'just under' : 'just over'} ${text(t.target)}`
  return text(v)
}
const targetText = (t: KpiTarget) =>
  `${t.direction === 'above' ? '≥' : '≤'} ${t.format === 'score' ? t.target.toFixed(1) : `${t.target}%`}`

export default function Operations() {
  const model = useModel()
  const filter = useStore((s) => s.opsFilter)
  const setFilter = useStore((s) => s.setOpsFilter)
  const kpiTargets = useStore((s) => s.kpis)
  const economics = useStore((s) => s.economics)
  const deliveryInputs = useStore((s) => s.delivery)
  const actions = useStore((s) => s.actions)
  const addAction = useStore((s) => s.addAction)
  const updateAction = useStore((s) => s.updateAction)
  const removeAction = useStore((s) => s.removeAction)
  const thresholds = useStore((s) => s.thresholds)

  const existing = model.existing.filter((c) => c.hasOps)
  // A saved filter can point at a city that is no longer an existing market; fall back to all.
  const selectedCity = filter.city !== 'all' && existing.some((c) => c.id === filter.city) ? filter.city : 'all'
  const cityKey = selectedCity === 'all' ? existing.map((c) => c.id).join(',') : selectedCity
  const cityIds = useMemo(() => (cityKey ? (cityKey.split(',') as CityId[]) : []), [cityKey])
  const hubs = [...new Set(OPS.filter((r) => cityIds.includes(r.city)).map((r) => r.hub))]
  const hub = hubs.includes(filter.hub) ? filter.hub : 'all'

  const rows = useMemo(() => {
    const base = OPS.filter((r) => cityIds.includes(r.city) && (hub === 'all' || r.hub === hub))
    return lastNDays(base, filter.days)
  }, [cityIds, hub, filter.days])

  // KPIs and alerts per city for the selected period
  const perCity = cityIds.map((id) => {
    const cm = model.cities.find((c) => c.id === id)!
    const cityRows = rows.filter((r) => r.city === id)
    const { kpis, alerts } = cityAlerts(cityRows, id, cm.economics.base, economics[id], deliveryInputs[id], cm.delivery, kpiTargets)
    return { id, name: cm.name, kpis, alerts, rows: cityRows, cm }
  })

  // Combined KPIs across selected cities: rates are volume-weighted; contribution uses each city's own costs
  const combinedKpis = (() => {
    if (perCity.length === 1) return perCity[0].kpis
    const k = computeKpis(rows, avgSizes(cityIds), economics[cityIds[0] ?? 'delhi'], 0)
    const contrib = perCity.map((p) => contributionFromOps(p.rows, economics[p.id], p.cm.delivery.costPerDelivery))
    const net = contrib.reduce((a, x) => a + (x?.netRevenue ?? 0), 0)
    const c = contrib.reduce((a, x) => a + (x?.total ?? 0), 0)
    return { ...k, contribution: net > 0 ? (c / net) * 100 : null }
  })()

  const daily = useMemo(() => {
    const byDate = new Map<string, DailyOps[]>()
    rows.forEach((r) => byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]))
    return [...byDate.entries()].sort().map(([date, rs]) => {
      const sum = (f: (r: DailyOps) => number) => rs.reduce((a, r) => a + f(r), 0)
      return {
        date: date.slice(5),
        orders: sum((r) => r.orders),
        revenueL: sum((r) => r.revenue) / 1e5,
        onTime: (sum((r) => r.onTime) / Math.max(1, sum((r) => r.fulfilled))) * 100,
        dashSla: (sum((r) => r.dashWithinSla) / Math.max(1, sum((r) => r.dashOrders))) * 100,
        returnRate: (sum((r) => r.returns) / Math.max(1, sum((r) => r.fulfilled))) * 100,
        exchangeRate: (sum((r) => r.exchanges) / Math.max(1, sum((r) => r.fulfilled))) * 100,
      }
    })
  }, [rows])

  const hubRows = [...new Set(rows.map((r) => `${r.city}|${r.hub}`))].map((key) => {
    const [city, hub] = key.split('|') as [CityId, string]
    const rs = rows.filter((r) => r.city === city && r.hub === hub)
    const t = totals(rs)
    const cm = model.cities.find((c) => c.id === city)!
    const contrib = contributionFromOps(rs, economics[city], cm.delivery.costPerDelivery)
    const e = economics[city]
    const delivery = e.forwardDelivery ?? cm.delivery.costPerDelivery
    const reverse = t.fulfilled ? (t.returns * e.reverseCost + t.exchanges * (e.reverseCost + delivery)) / t.fulfilled : null
    return { city, hub, t, contrib, reverse }
  })

  const sizeData = (['XS', 'S', 'M', 'L', 'XL', 'XXL'] as SizeKey[]).map((s) => {
    const row: Record<string, string | number> = { size: s }
    cityIds.forEach((id) => (row[cityName(id)] = Math.round(SIZE_AVAILABILITY[id][s] * 100)))
    return row
  })

  const allAlerts = perCity.flatMap((p) => p.alerts.map((a) => ({ ...a, city: p.id, cityName: p.name })))
  const createAction = (a: (typeof allAlerts)[number]) => {
    const top = a.causes[0]
    addAction({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      city: a.city,
      kpi: a.kpi,
      title: top.action,
      owner: top.owner,
      priority: a.priority,
      due: addDays(AS_OF, a.dueInHours / 24),
      status: 'Open',
      createdAt: AS_OF,
      estMonthlyImpact: a.impact?.monthly ?? null,
    })
  }
  const hasAction = (city: CityId, kpi: string) => actions.some((x) => x.city === city && x.kpi === kpi && x.status !== 'Done')

  const showKpis = kpiTargets.filter((k) => !['inventoryAccuracy', 'coreSizeAvailability'].includes(k.key))
  const fashionKpis = kpiTargets.filter((k) => ['dashSla', 'inventoryAccuracy', 'coreSizeAvailability'].includes(k.key))
  const periodEnd = addDays(AS_OF, -1)

  return (
    <>
      <PageHeader
        title="Operations command centre"
        description="Daily health of existing markets: volume, delivery, returns, inventory and margin, with alerts that suggest causes, owners and deadlines."
        actions={
          <>
            <Select value={selectedCity} onChange={(e) => setFilter({ city: e.target.value as CityId | 'all', hub: 'all' })} aria-label="City">
              <option value="all">All existing cities</option>
              {existing.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select value={hub} onChange={(e) => setFilter({ hub: e.target.value })} aria-label="Fulfilment location" disabled={selectedCity === 'all'}>
              <option value="all">All locations</option>
              {hubs.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </Select>
            <Select value={filter.days} onChange={(e) => setFilter({ days: Number(e.target.value) })} aria-label="Date range">
              {[7, 14, 30, 60, 90].map((d) => (
                <option key={d} value={d}>
                  Last {d} days
                </option>
              ))}
            </Select>
            <ExportButton
              filename="dashops-operations.csv"
              rows={() =>
                rows.map((r) => ({
                  date: r.date, city: cityName(r.city), location: r.hub, orders: r.orders, gross_sales: r.revenue, cancelled: r.cancelled,
                  fulfilled: r.fulfilled, on_time: r.onTime, dash_orders: r.dashOrders, dash_within_sla: r.dashWithinSla, returns: r.returns,
                  exchanges: r.exchanges, csat: (r.csatSum / Math.max(1, r.csatCount)).toFixed(2), inventory_availability: r.inventoryAvailability.toFixed(3),
                  inventory_accuracy: r.inventoryAccuracy.toFixed(3), try_at_home_orders: r.tryAtHomeOrders, try_at_home_converted: r.tryAtHomeConverted,
                }))
              }
            />
          </>
        }
      />

      {existing.length === 0 ? (
        <Note>No existing markets with operations data. Mark a city's retail presence as "Yes" on the Market presence page.</Note>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <LayerTag kind="synthetic" />
            <span>
              {rows.length ? `${formatDate(rows[0].date)} – ${formatDate(periodEnd)}` : 'No rows'} · No real COYU operating data is used. All
              operations figures, locations and size data are simulated. Targets are illustrative assumptions (edit under Targets & data).
            </span>
            <span className="w-full">
              60-min delivery status:{' '}
              {existing.map((c) => `${c.name}: ${DASH_LABEL[dashState(c.presence)].replace('Dash ', '')}`).join(' · ')}. 60-min SLA figures are
              simulated and do not show live Dash operations.
            </span>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
            {showKpis.map((t) => {
              const v = combinedKpis[t.key]
              return (
                <div key={t.key} className="rounded-lg border border-line bg-white px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-ink-muted">{t.label}</span>
                    <StatusBadge status={kpiStatus(v, t)} />
                  </div>
                  <div className="mt-1 text-lg font-semibold tabular-nums">{fmt(v, t)}</div>
                  <div className="text-xs text-ink-faint">Target {targetText(t)}</div>
                </div>
              )
            })}
            <div className="rounded-lg border border-line bg-white px-4 py-3">
              <div className="text-xs text-ink-muted">Orders · gross sales</div>
              <div className="mt-1 text-lg font-semibold tabular-nums">{formatNum(totals(rows).orders)}</div>
              <div className="text-xs text-ink-faint">{formatINR(totals(rows).revenue, true)}</div>
            </div>
          </div>

          <Card className="mb-4">
            <CardHeader
              title="Alerts"
              description={`Threshold breaches for the selected period, with likely causes and estimated monthly impact. Critical: P1, 48 hours. Warning: P2, 7 days. Decisions use the last ${thresholds.alertWindowDays} days.`}
            />
            <CardBody className="space-y-3">
              {allAlerts.length === 0 && <p className="text-sm text-ink-muted">No breaches in this period.</p>}
              {allAlerts.map((a) => (
                <div key={`${a.city}-${a.kpi}`} className="rounded-md border border-line p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm">
                      <Badge tone={a.status === 'critical' ? 'bad' : 'warn'}>{a.priority}</Badge>
                      <span className="font-medium">
                        {a.cityName}: {a.label}
                      </span>
                      <span className="text-ink-muted">
                        {fmt(a.value, kpiTargets.find((k) => k.key === a.kpi)!)} vs target {targetText(kpiTargets.find((k) => k.key === a.kpi)!)}
                      </span>
                    </div>
                    <Button size="sm" variant={hasAction(a.city, a.kpi) ? 'outline' : 'default'} disabled={hasAction(a.city, a.kpi)} onClick={() => createAction(a)}>
                      {hasAction(a.city, a.kpi) ? 'Action assigned' : 'Assign action'}
                    </Button>
                  </div>
                  {a.impact && (
                    <div className="mt-2 text-xs">
                      <span className="font-medium text-ink">
                        {a.impact.monthly === null
                          ? 'Impact not quantified'
                          : a.impact.monthly >= 0
                            ? `Est. +${formatINR(a.impact.monthly, true)}/month if fixed`
                            : `Est. cost to fix ${formatINR(-a.impact.monthly, true)}/month`}
                      </span>
                      <span className="text-ink-muted"> · {a.impact.monthly === null ? a.impact.basis.replace('Not quantified: ', '') : a.impact.basis}</span>
                    </div>
                  )}
                  <ul className="mt-2 space-y-1.5">
                    {a.causes.map((c, i) => (
                      <li key={i} className="text-xs">
                        <span className="font-medium text-ink">{c.cause}</span>
                        <span className="text-ink-muted"> · {c.signal}</span>
                        <div className="text-ink-muted">
                          → {c.action} <span className="text-ink-faint">({c.owner})</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardBody>
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title="Orders and gross sales" />
              <CardBody className="h-60">
                <ResponsiveContainer>
                  <LineChart data={daily} margin={{ left: -10, right: 8 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART.axis }} minTickGap={24} />
                    <YAxis yAxisId="o" tick={{ fontSize: 11, fill: CHART.axis }} />
                    <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11, fill: CHART.axis }} tickFormatter={(v) => `${v.toFixed(0)}L`} />
                    <Tooltip formatter={(v, n) => (n === 'Gross sales (₹ L)' ? `₹${Number(v).toFixed(1)} L` : formatNum(Number(v)))} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line yAxisId="o" dataKey="orders" name="Orders" stroke={CHART.brand} dot={false} strokeWidth={2} />
                    <Line yAxisId="r" dataKey="revenueL" name="Gross sales (₹ L)" stroke={CHART.brandLight} dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Delivery reliability" description="On-time delivery and 60-minute SLA compliance, against target." />
              <CardBody className="h-60">
                <ResponsiveContainer>
                  <LineChart data={daily} margin={{ left: -10, right: 8 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART.axis }} minTickGap={24} />
                    <YAxis domain={[70, 100]} tick={{ fontSize: 11, fill: CHART.axis }} />
                    <Tooltip formatter={(v) => `${Number(v).toFixed(1)}%`} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <ReferenceLine y={kpiTargets.find((k) => k.key === 'onTime')!.target} stroke={CHART.bad} strokeDasharray="4 3" />
                    <Line dataKey="onTime" name="On-time" stroke={CHART.brand} dot={false} strokeWidth={2} />
                    <Line dataKey="dashSla" name="60-min SLA" stroke={CHART.warn} dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Returns and exchanges" description="Tracked separately: an exchange keeps the sale, a return refunds it." />
              <CardBody className="h-60">
                <ResponsiveContainer>
                  <LineChart data={daily} margin={{ left: -10, right: 8 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: CHART.axis }} minTickGap={24} />
                    <YAxis tick={{ fontSize: 11, fill: CHART.axis }} />
                    <Tooltip formatter={(v) => `${Number(v).toFixed(1)}%`} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <ReferenceLine y={kpiTargets.find((k) => k.key === 'returnRate')!.target} stroke={CHART.bad} strokeDasharray="4 3" />
                    <Line dataKey="returnRate" name="Return rate" stroke={CHART.bad} dot={false} strokeWidth={2} />
                    <Line dataKey="exchangeRate" name="Exchange rate" stroke={CHART.brandLight} dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Size-wise availability" description="Share of styles in stock by size (current snapshot). Core sizes: S, M, L." />
              <CardBody className="h-60">
                <ResponsiveContainer>
                  <BarChart data={sizeData} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="size" tick={{ fontSize: 11, fill: CHART.axis }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: CHART.axis }} />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <ReferenceLine y={kpiTargets.find((k) => k.key === 'coreSizeAvailability')!.target} stroke={CHART.bad} strokeDasharray="4 3" />
                    {cityIds.map((id, i) => (
                      <Bar key={id} dataKey={cityName(id)} fill={CHART.series[i]} radius={[2, 2, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </CardBody>
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader title="Fashion-specific metrics by city" />
            <Table>
              <thead>
                <tr>
                  <Th>City</Th>
                  {fashionKpis.map((k) => (
                    <Th key={k.key} className="text-right">
                      {k.label}
                    </Th>
                  ))}
                  <Th className="text-right">Try-at-home conversion</Th>
                  <Th className="text-right">Return rate</Th>
                  <Th className="text-right">Exchange rate</Th>
                  <Th className="text-right">Peak capacity vs demand</Th>
                </tr>
              </thead>
              <tbody>
                {perCity.map((p) => {
                  const t = totals(p.rows)
                  return (
                    <tr key={p.id}>
                      <Td className="font-medium">{p.name}</Td>
                      {fashionKpis.map((k) => (
                        <Td key={k.key} className="text-right tabular-nums">
                          <span className={kpiStatus(p.kpis[k.key], k) === 'critical' ? 'text-bad' : kpiStatus(p.kpis[k.key], k) === 'warning' ? 'text-warn' : ''}>
                            {fmt(p.kpis[k.key], k)}
                          </span>
                        </Td>
                      ))}
                      <Td className="text-right tabular-nums">{t.tryAtHomeConversion === null ? '—' : `${(t.tryAtHomeConversion * 100).toFixed(1)}%`}</Td>
                      <Td className="text-right tabular-nums">{t.returnRate === null ? '—' : `${(t.returnRate * 100).toFixed(1)}%`}</Td>
                      <Td className="text-right tabular-nums">{t.exchangeRate === null ? '—' : `${(t.exchangeRate * 100).toFixed(1)}%`}</Td>
                      <Td className="text-right tabular-nums">
                        <span className={p.cm.delivery.maxPeakOrdersSupported < deliveryInputs[p.id].peakOrdersPerHour ? 'text-bad' : ''}>
                          {p.cm.delivery.maxPeakOrdersSupported} / {deliveryInputs[p.id].peakOrdersPerHour} per hour
                        </span>
                      </Td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          </Card>

          <Card className="mt-4">
            <CardHeader title="By fulfilment location" description="Gross sales, contribution (before CAC and fixed costs) and reverse logistics cost per location for the selected period." />
            <Table>
              <thead>
                <tr>
                  <Th>Location</Th>
                  <Th className="text-right">Orders</Th>
                  <Th className="text-right">Gross sales</Th>
                  <Th className="text-right">Contribution</Th>
                  <Th className="text-right">Margin</Th>
                  <Th className="text-right">Reverse logistics / order</Th>
                </tr>
              </thead>
              <tbody>
                {hubRows.map((h) => (
                  <tr key={h.city + h.hub}>
                    <Td>
                      {cityName(h.city)} · <span className="text-ink-muted">{h.hub}</span>
                    </Td>
                    <Td className="text-right tabular-nums">{formatNum(h.t.orders)}</Td>
                    <Td className="text-right tabular-nums">{formatINR(h.t.revenue, true)}</Td>
                    <Td className="text-right tabular-nums">{formatINR(h.contrib?.total ?? null, true)}</Td>
                    <Td className="text-right tabular-nums">{h.contrib?.marginPct === null || !h.contrib ? '—' : `${h.contrib.marginPct.toFixed(1)}%`}</Td>
                    <Td className="text-right tabular-nums">{formatINR(h.reverse)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}

      <Card className="mt-4">
        <CardHeader
          title="Action tracker"
          description="Actions assigned from alerts. Owners and deadlines are suggestions; edit them as needed."
          action={
            <ExportButton
              filename="dashops-actions.csv"
              rows={() =>
                actions.map((a) => ({
                  city: cityName(a.city), kpi: a.kpi, action: a.title, owner: a.owner, priority: a.priority,
                  est_monthly_impact_inr: a.estMonthlyImpact === null || a.estMonthlyImpact === undefined ? '' : Math.round(a.estMonthlyImpact),
                  due: a.due, status: a.status,
                }))
              }
            />
          }
        />
        <Table>
          <thead>
            <tr>
              <Th>Priority</Th>
              <Th>City</Th>
              <Th>Action</Th>
              <Th>Owner</Th>
              <Th className="text-right">Est. impact / month</Th>
              <Th>Due</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {actions.length === 0 && (
              <tr>
                <Td colSpan={8} className="text-ink-muted">
                  No actions yet. Use "Assign action" on an alert.
                </Td>
              </tr>
            )}
            {actions.map((a) => (
              <tr key={a.id}>
                <Td>
                  <Badge tone={a.priority === 'P1' ? 'bad' : 'warn'}>{a.priority}</Badge>
                </Td>
                <Td>{cityName(a.city)}</Td>
                <Td className="max-w-xs text-xs">{a.title}</Td>
                <Td>
                  <Select value={a.owner} onChange={(e) => updateAction(a.id, { owner: e.target.value })} aria-label="Owner">
                    {ROLES.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </Select>
                </Td>
                <Td className="text-right text-xs tabular-nums">
                  {a.estMonthlyImpact === null || a.estMonthlyImpact === undefined
                    ? '—'
                    : a.estMonthlyImpact >= 0
                      ? `+${formatINR(a.estMonthlyImpact, true)}`
                      : `cost ${formatINR(-a.estMonthlyImpact, true)}`}
                </Td>
                <Td>
                  <Input type="date" className="w-36" value={a.due} onChange={(e) => e.target.value && updateAction(a.id, { due: e.target.value })} />
                  {a.status !== 'Done' && a.due < AS_OF && <div className="mt-1 text-xs text-bad">Overdue</div>}
                </Td>
                <Td>
                  <Select value={a.status} onChange={(e) => updateAction(a.id, { status: e.target.value as ActionStatus })} aria-label="Status">
                    {(['Open', 'In progress', 'Done'] as ActionStatus[]).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                </Td>
                <Td>
                  <Button variant="ghost" size="sm" onClick={() => removeAction(a.id)}>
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

function avgSizes(ids: CityId[]): Record<SizeKey, number> {
  const keys: SizeKey[] = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
  return Object.fromEntries(keys.map((k) => [k, ids.reduce((a, id) => a + SIZE_AVAILABILITY[id][k], 0) / Math.max(1, ids.length)])) as Record<SizeKey, number>
}
