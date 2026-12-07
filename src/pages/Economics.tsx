import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { cityName } from '@/data/assumptions'
import { SEED_ECONOMICS } from '@/data/synthetic'
import type { CityId, EconomicsInputs, ScenarioKey } from '@/data/types'
import { CHART, ExportButton, LayerTag, Note, PageHeader, Stat } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Field, NumberInput, Select } from '@/components/ui/input'
import { Table, Td, Th } from '@/components/ui/table'
import { improvementValue, leverImpacts, type Levers } from '@/lib/economics'
import { syncFromOps } from '@/lib/model'
import { formatINR, formatNum, formatPct } from '@/lib/utils'
import { useModel } from '@/store/useModel'
import { OPS, useStore } from '@/store/useStore'

const SCEN: ScenarioKey[] = ['best', 'base', 'worst']
const label = (k: ScenarioKey) => k[0].toUpperCase() + k.slice(1)

export default function Economics() {
  const model = useModel()
  const economics = useStore((s) => s.economics)
  const setEconomics = useStore((s) => s.setEconomics)
  const resync = useStore((s) => s.resyncEconomics)
  const [city, setCity] = useState<CityId>('mumbai')
  const [levers, setLevers] = useState<Levers>({ returnRatePts: 3, deliveryCostPct: 10, aovPct: 5, ordersPct: 10 })
  const cm = model.cities.find((c) => c.id === city)!
  const inp = economics[city]
  const set = (patch: Partial<EconomicsInputs>) => setEconomics(city, patch)
  const base = cm.economics.base
  const existing = cm.track === 'existing'

  const waterfall = [
    { name: 'Net revenue', v: base.perOrder.netRevenue },
    { name: 'COGS (net)', v: -base.perOrder.netCogs },
    { name: 'Packaging', v: -base.perOrder.packaging },
    { name: 'Delivery', v: -base.perOrder.forwardDelivery },
    { name: 'Try-at-home', v: -base.perOrder.tryAtHome },
    { name: 'Returns & exch.', v: -base.perOrder.returnsAndExchanges },
    { name: 'Contribution', v: base.perOrder.contribution },
  ]
  const lever = leverImpacts(base.inputs, base.deliveryCost, levers)

  // Comparison: fix the weakest existing market vs launch the top candidate, over 12 months
  const [fixCity, setFixCity] = useState<CityId>('mumbai')
  const [launchCityId, setLaunchCityId] = useState<CityId>('hyderabad')
  const fixM = model.cities.find((c) => c.id === fixCity && c.track === 'existing') ?? model.existing[0]
  const launchM = model.cities.find((c) => c.id === launchCityId && c.track === 'candidate') ?? model.ranked[0]
  // Improvements cost money and take time: one-time cost up front, gain ramps linearly to full over N months.
  const [fixCost, setFixCost] = useState(2_500_000)
  const [fixMonths, setFixMonths] = useState(4)
  const fixMonthlyGain = fixM ? leverImpacts(fixM.economics.base.inputs, fixM.economics.base.deliveryCost, levers).combined : null
  const fixValue = fixMonthlyGain === null ? null : improvementValue(fixMonthlyGain, fixCost, fixMonths)
  const fixGain12 = fixValue?.at12 ?? null
  const fix36 = fixValue?.at36 ?? null
  const launch12 = launchM ? launchM.economics.base.launch.months[11].cumulative : null
  const launch36 = launchM ? launchM.economics.base.launch.months[35].cumulative : null

  return (
    <>
      <PageHeader
        title="Profitability simulator"
        description="Unit economics per order and per month, under best, base and worst cases. Existing retail markets show the profit impact of improvement levers; candidates show the launch ramp and investment payback."
        actions={
          <>
            <Select value={city} onChange={(e) => setCity(e.target.value as CityId)} aria-label="City">
              {model.cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.track === 'existing' ? 'existing' : 'candidate'})
                </option>
              ))}
            </Select>
            <ExportButton
              filename={`dashops-economics-${city}.csv`}
              rows={() =>
                SCEN.map((k) => {
                  const e = cm.economics[k]
                  return {
                    city: cm.name,
                    scenario: k,
                    daily_orders: e.inputs.dailyOrders.toFixed(0),
                    gross_sales_month: e.monthly.grossSales.toFixed(0),
                    net_revenue_month: e.monthly.netRevenue.toFixed(0),
                    contribution_per_order: e.perOrder.contribution.toFixed(0),
                    contribution_margin_pct: e.monthly.contributionMarginPct?.toFixed(1) ?? '',
                    cac_spend_month: e.monthly.cacSpend.toFixed(0),
                    fixed_costs_month: e.monthly.fixedCosts,
                    operating_profit_month: e.monthly.operatingProfit.toFixed(0),
                    break_even_daily_orders: e.monthly.breakEvenDailyOrders ?? 'none',
                    first_profitable_month: existing ? '' : e.launch.firstProfitableMonth ?? 'none in 36',
                    payback_month: existing ? '' : e.launch.paybackMonth ?? 'none in 36',
                  }
                })
              }
            />
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Contribution per order" value={formatINR(base.perOrder.contribution)} sub={`${formatPct(base.monthly.contributionMarginPct)} of net revenue`} tone={base.perOrder.contribution > 0 ? undefined : 'bad'} />
        <Stat label="Monthly operating profit" value={formatINR(base.monthly.operatingProfit, true)} tone={base.monthly.operatingProfit > 0 ? 'good' : 'bad'} sub="Base case, steady state" />
        <Stat
          label="Break-even daily orders"
          value={base.monthly.breakEvenDailyOrders === null ? 'None' : formatNum(base.monthly.breakEvenDailyOrders)}
          sub={base.monthly.breakEvenDailyOrders === null ? 'Contribution per order is not positive' : `Now ${formatNum(base.inputs.dailyOrders)} per day`}
        />
        {existing ? (
          <Stat label="Gross sales vs net revenue" value={formatINR(base.monthly.netRevenue, true)} sub={`of ${formatINR(base.monthly.grossSales, true)} gross sales per month`} />
        ) : (
          <Stat
            label="Investment payback"
            value={base.launch.paybackMonth ? `Month ${base.launch.paybackMonth}` : 'Not in 36 months'}
            sub={`First profitable month: ${base.launch.firstProfitableMonth ?? 'none'}`}
            tone={base.launch.paybackMonth ? undefined : 'bad'}
          />
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Per-order economics (base case)" description="From net revenue down to contribution per order." />
            <CardBody className="h-72">
              <ResponsiveContainer>
                <BarChart data={waterfall} margin={{ left: 0, right: 8, top: 18 }}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: CHART.axis }} interval={0} angle={-25} textAnchor="end" height={50} />
                  <YAxis tick={{ fontSize: 11, fill: CHART.axis }} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip formatter={(v) => formatINR(Number(v))} />
                  <ReferenceLine y={0} stroke={CHART.axis} />
                  <Bar dataKey="v" radius={[2, 2, 0, 0]}>
                    <LabelList dataKey="v" position="top" formatter={(v) => formatINR(Number(v))} style={{ fontSize: 11, fill: CHART.axis }} />
                    {waterfall.map((w, i) => (
                      <Cell key={i} fill={i === 0 ? CHART.brand : i === waterfall.length - 1 ? (w.v > 0 ? CHART.good : CHART.bad) : CHART.brandLight} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Scenarios" description="Best and worst cases change orders, return rate, delivery cost and CAC (edit presets under Targets & data)." />
            <Table>
              <thead>
                <tr>
                  <Th>Monthly (₹)</Th>
                  {SCEN.map((k) => (
                    <Th key={k} className="text-right">
                      {label(k)}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ['Daily delivered orders', (k: ScenarioKey) => formatNum(cm.economics[k].inputs.dailyOrders)],
                  ['Gross sales', (k: ScenarioKey) => formatINR(cm.economics[k].monthly.grossSales, true)],
                  ['Net revenue', (k: ScenarioKey) => formatINR(cm.economics[k].monthly.netRevenue, true)],
                  ['Contribution', (k: ScenarioKey) => formatINR(cm.economics[k].monthly.contribution, true)],
                  ['CAC spend', (k: ScenarioKey) => formatINR(-cm.economics[k].monthly.cacSpend, true)],
                  ['Fixed costs', (k: ScenarioKey) => formatINR(-cm.economics[k].monthly.fixedCosts, true)],
                  ['Operating profit', (k: ScenarioKey) => formatINR(cm.economics[k].monthly.operatingProfit, true)],
                  ['Break-even daily orders', (k: ScenarioKey) => cm.economics[k].monthly.breakEvenDailyOrders ?? 'None'],
                  ...(!existing ? [['Payback month', (k: ScenarioKey) => cm.economics[k].launch.paybackMonth ?? '> 36'] as const] : []),
                ].map(([name, f]) => (
                  <tr key={name as string}>
                    <Td className={name === 'Operating profit' ? 'font-medium' : ''}>{name as string}</Td>
                    {SCEN.map((k) => (
                      <Td key={k} className={`text-right tabular-nums ${name === 'Operating profit' ? 'font-medium' : ''}`}>
                        {(f as (k: ScenarioKey) => string | number)(k)}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>

          {existing ? (
            <Card>
              <CardHeader title="Improvement levers" description="Monthly profit change from each lever on its own (base case)." />
              <CardBody className="grid gap-4 md:grid-cols-2">
                <div className="divide-y divide-line/60">
                  <Field label="Return rate reduction" hint="pts">
                    <NumberInput value={levers.returnRatePts} min={0} max={30} onChange={(v) => setLevers({ ...levers, returnRatePts: v })} />
                  </Field>
                  <Field label="Delivery cost reduction" hint="%">
                    <NumberInput value={levers.deliveryCostPct} min={0} max={90} onChange={(v) => setLevers({ ...levers, deliveryCostPct: v })} />
                  </Field>
                  <Field label="AOV increase" hint="%">
                    <NumberInput value={levers.aovPct} min={0} max={100} onChange={(v) => setLevers({ ...levers, aovPct: v })} />
                  </Field>
                  <Field label="Order increase" hint="%">
                    <NumberInput value={levers.ordersPct} min={0} max={200} onChange={(v) => setLevers({ ...levers, ordersPct: v })} />
                  </Field>
                </div>
                <div className="space-y-2 text-sm">
                  {lever.items.map((l) => (
                    <div key={l.label} className="flex justify-between">
                      <span className="text-ink-muted">{l.label}</span>
                      <span className="tabular-nums">+{formatINR(l.delta, true)}/mo</span>
                    </div>
                  ))}
                  <div className="flex justify-between border-t border-line pt-2 font-medium">
                    <span>All together</span>
                    <span className="tabular-nums">+{formatINR(lever.combined, true)}/mo</span>
                  </div>
                  <div className="flex justify-between text-ink-muted">
                    <span>Profit after levers</span>
                    <span className="tabular-nums">{formatINR(lever.base + lever.combined, true)}/mo</span>
                  </div>
                </div>
              </CardBody>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Launch projection (base case)" description={`Orders ramp linearly over ${inp.rampMonths} months. Monthly profit vs cumulative position after the ${formatINR(inp.launchInvestment, true)} investment.`} />
              <CardBody className="h-64">
                <ResponsiveContainer>
                  <LineChart data={base.launch.months} margin={{ left: 10, right: 8 }}>
                    <CartesianGrid stroke={CHART.grid} vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: CHART.axis }} />
                    <YAxis tick={{ fontSize: 11, fill: CHART.axis }} tickFormatter={(v) => `${(v / 1e5).toFixed(0)}L`} />
                    <Tooltip formatter={(v, n) => [formatINR(Number(v), true), n === 'cumulative' ? 'Cumulative' : 'Monthly profit']} labelFormatter={(l) => `Month ${l}`} />
                    <ReferenceLine y={0} stroke={CHART.axis} />
                    {base.launch.paybackMonth && <ReferenceLine x={base.launch.paybackMonth} stroke={CHART.good} strokeDasharray="4 3" label={{ value: 'Payback', fontSize: 11, fill: CHART.good }} />}
                    <Line dataKey="operatingProfit" stroke={CHART.brandLight} strokeWidth={2} dot={false} />
                    <Line dataKey="cumulative" stroke={CHART.brand} strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </CardBody>
              <CardBody className="pt-0">
                <Note>
                  Operating break-even (first month with monthly profit): month {base.launch.firstProfitableMonth ?? 'none'}. Investment payback
                  (cumulative profit covers the launch investment): {base.launch.paybackMonth ? `month ${base.launch.paybackMonth}` : 'not within 36 months'}.
                  Peak cash needed: {formatINR(base.launch.peakCashNeed, true)}.
                </Note>
              </CardBody>
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <CardHeader
            title="Inputs"
            action={
              <div className="flex items-center gap-2">
                <LayerTag kind="assumption" />
                <LayerTag kind="synthetic" />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEconomics(city, existing ? syncFromOps(city, SEED_ECONOMICS[city], OPS) : SEED_ECONOMICS[city])}
                >
                  Reset
                </Button>
              </div>
            }
          />
          <CardBody className="divide-y divide-line/60 py-2">
            {existing && (
              <div className="pb-2">
                <Button variant="outline" size="sm" onClick={() => resync(city)}>
                  Sync orders, AOV and returns from operations
                </Button>
                <p className="mt-1 text-xs text-ink-muted">Uses the last 30 days of simulated operations data.</p>
              </div>
            )}
            <Field label="Daily delivered orders">
              <NumberInput value={inp.dailyOrders} min={0} onChange={(v) => set({ dailyOrders: v })} />
            </Field>
            <Field label="Average order value" hint="₹">
              <NumberInput value={inp.aov} min={0} step={50} onChange={(v) => set({ aov: v })} />
            </Field>
            <Field label="Discount" hint="% of AOV">
              <NumberInput value={inp.discountRate} scale={100} min={0} max={100} onChange={(v) => set({ discountRate: v })} />
            </Field>
            <Field label="COGS" hint="% of AOV">
              <NumberInput value={inp.cogsPct} scale={100} min={0} max={100} onChange={(v) => set({ cogsPct: v })} />
            </Field>
            <Field label="Packaging" hint="₹/order">
              <NumberInput value={inp.packaging} min={0} onChange={(v) => set({ packaging: v })} />
            </Field>
            <Field asDiv label="Delivery cost" hint={inp.forwardDelivery === null ? `₹ from model: ${Math.round(cm.delivery.costPerDelivery)}` : '₹ manual'}>
              <div className="flex items-center gap-1">
                {inp.forwardDelivery !== null && (
                  <NumberInput value={inp.forwardDelivery} min={0} onChange={(v) => set({ forwardDelivery: v })} className="w-20" aria-label="Delivery cost per order" />
                )}
                <Button variant="ghost" size="sm" onClick={() => set({ forwardDelivery: inp.forwardDelivery === null ? Math.round(cm.delivery.costPerDelivery) : null })}>
                  {inp.forwardDelivery === null ? 'Override' : 'Use model'}
                </Button>
              </div>
            </Field>
            <Field label="Try-at-home cost" hint="₹/order, non-rider">
              <NumberInput value={inp.tryAtHomeCost} min={0} onChange={(v) => set({ tryAtHomeCost: v })} />
            </Field>
            <Field label="Return rate" hint="%">
              <NumberInput value={inp.returnRate} scale={100} min={0} max={100} step={0.5} onChange={(v) => set({ returnRate: v })} />
            </Field>
            <Field label="Exchange rate" hint="%">
              <NumberInput value={inp.exchangeRate} scale={100} min={0} max={100} step={0.5} onChange={(v) => set({ exchangeRate: v })} />
            </Field>
            <Field label="Reverse logistics" hint="₹/return">
              <NumberInput value={inp.reverseCost} min={0} onChange={(v) => set({ reverseCost: v })} />
            </Field>
            <Field label="Resellable returns" hint="%">
              <NumberInput value={inp.recoveryRate} scale={100} min={0} max={100} onChange={(v) => set({ recoveryRate: v })} />
            </Field>
            <Field label="CAC" hint="₹/new customer">
              <NumberInput value={inp.cac} min={0} step={50} onChange={(v) => set({ cac: v })} />
            </Field>
            <Field label="New customers" hint="per month">
              <NumberInput value={inp.newCustomersPerMonth} min={0} step={100} onChange={(v) => set({ newCustomersPerMonth: v })} />
            </Field>
            <Field label="Fixed costs" hint="₹/month">
              <NumberInput value={inp.fixedCostsMonthly} min={0} step={100000} className="w-28" onChange={(v) => set({ fixedCostsMonthly: v })} />
            </Field>
            {!existing && (
              <>
                <Field label="Launch investment" hint="₹ one-time">
                  <NumberInput value={inp.launchInvestment} min={0} step={500000} className="w-28" onChange={(v) => set({ launchInvestment: v })} />
                </Field>
                <Field label="Ramp-up" hint="months">
                  <NumberInput value={inp.rampMonths} min={1} max={36} onChange={(v) => set({ rampMonths: v })} />
                </Field>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Fix an existing market or launch a new one?" description="Net value of achieving the levers above in an existing city (after implementation cost, ramping to full effect), against a launch (after launch investment). Base case." />
        <CardBody className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 text-sm">
            <Select value={fixM?.id ?? ''} onChange={(e) => setFixCity(e.target.value as CityId)} aria-label="Existing city">
              {model.existing.map((c) => (
                <option key={c.id} value={c.id}>
                  Fix {c.name}
                </option>
              ))}
            </Select>
            <Field label="Implementation cost" hint="₹ one-time">
              <NumberInput value={fixCost} min={0} step={500000} className="w-28" onChange={setFixCost} />
            </Field>
            <Field label="Months to full effect" hint="0 = immediate">
              <NumberInput value={fixMonths} min={0} max={36} onChange={setFixMonths} />
            </Field>
            <div className="flex justify-between">
              <span className="text-ink-muted">Full monthly gain</span>
              <span className="tabular-nums">{formatINR(fixMonthlyGain, true)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Net position after 12 months</span>
              <span className="font-medium tabular-nums">{formatINR(fixGain12, true)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">After 36 months</span>
              <span className="tabular-nums">{formatINR(fix36, true)}</span>
            </div>
            <p className="text-xs text-ink-muted">
              Cost pays back {fixValue?.paybackMonth ? `in month ${fixValue.paybackMonth}` : 'not within 36 months'}. Cost and timeline are assumptions.
            </p>
          </div>
          <div className="space-y-2 text-sm">
            <Select value={launchM?.id ?? ''} onChange={(e) => setLaunchCityId(e.target.value as CityId)} aria-label="Candidate city">
              {model.ranked.map((c) => (
                <option key={c.id} value={c.id}>
                  Launch {c.name}
                </option>
              ))}
            </Select>
            <div className="flex justify-between">
              <span className="text-ink-muted">Net position after 12 months</span>
              <span className="font-medium tabular-nums">{formatINR(launch12, true)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">After 36 months</span>
              <span className="tabular-nums">{formatINR(launch36, true)}</span>
            </div>
          </div>
          {fixGain12 !== null && launch12 !== null && fix36 !== null && launch36 !== null && (
            <p className="text-sm md:col-span-2">
              Over 12 months, {fixGain12 > launch12 ? `fixing ${fixM!.name}` : `launching ${launchM!.name}`} creates more value
              {` (${formatINR(fixGain12, true)} vs ${formatINR(launch12, true)})`}. Over 36 months,{' '}
              {launch36 > fix36 ? `launching ${launchM!.name}` : `fixing ${fixM!.name}`} comes out ahead ({formatINR(fix36, true)} from fixing vs{' '}
              {formatINR(launch36, true)} from launching). The two are not exclusive if the team has capacity for both.
            </p>
          )}
        </CardBody>
      </Card>

      <Note className="mt-4">
        Gross sales = AOV before discounts and returns. Net revenue = AOV × (1 − discount) × (1 − return rate). Net COGS = COGS × (1 − return
        rate × resellable share). CAC is charged once per new customer as a monthly cost, never per order. Operating profit = orders × contribution
        − CAC spend − fixed costs. Orders mean delivered orders; cancelled and failed orders earn nothing. Cost inputs (discount, COGS,
        packaging, CAC, fixed costs) are assumptions.{' '}
        {existing
          ? `Volume, AOV and returns for ${cityName(city)} start from its last 30 days of simulated operations.`
          : `Volume, launch investment and ramp for ${cityName(city)} are simulated targets.`}
      </Note>
    </>
  )
}
