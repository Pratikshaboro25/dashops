import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { SEED_DELIVERY } from '@/data/synthetic'
import type { CityId, DeliveryInputs } from '@/data/types'
import { CHART, ExportButton, LayerTag, Note, PageHeader, Stat } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Field, NumberInput, Select } from '@/components/ui/input'
import { deliveryFeasibility } from '@/lib/delivery'
import { formatINR } from '@/lib/utils'
import { useModel } from '@/store/useModel'
import { useStore } from '@/store/useStore'

const STAGES: { key: keyof DeliveryInputs; label: string; color: string }[] = [
  { key: 'processingMin', label: 'Order processing', color: '#8aa1bd' },
  { key: 'pickPackMin', label: 'Picking and packing', color: '#5f7fa6' },
  { key: 'riderAllocationMin', label: 'Rider allocation', color: '#a9b5c6' },
  { key: 'bufferMin', label: 'Contingency buffer', color: '#c4a574' },
]

export default function Delivery() {
  const model = useModel()
  const delivery = useStore((s) => s.delivery)
  const setDelivery = useStore((s) => s.setDelivery)
  const [city, setCity] = useState<CityId>('bengaluru')
  const d = delivery[city]
  const cm = model.cities.find((c) => c.id === city)!
  const r = cm.delivery
  const set = (patch: Partial<DeliveryInputs>) => setDelivery(city, patch)

  const bars = [
    ...STAGES.map((s) => ({ label: s.label, min: d[s.key] as number, color: s.color })),
    { label: 'Last-mile delivery (budget)', min: Math.max(0, r.lastMileBudgetMin), color: '#2f6b4f' },
  ]
  const ordered = [bars[0], bars[1], bars[2], bars[4], bars[3]]

  // How riders needed grows with peak demand
  const curve = Array.from({ length: 11 }, (_, i) => {
    const orders = Math.round(d.peakOrdersPerHour * (0.5 + i * 0.1))
    return { orders, needed: deliveryFeasibility({ ...d, peakOrdersPerHour: orders }).ridersNeeded }
  })

  return (
    <>
      <PageHeader
        title="60-minute delivery feasibility"
        description="Breaks the 60-minute promise into stages and tests whether a city can keep it at peak: service radius, rider capacity and packing capacity. The cost per delivery here feeds the profitability model."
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
              filename="dashops-delivery-feasibility.csv"
              rows={() =>
                model.cities.map((c) => ({
                  city: c.name,
                  feasible: c.delivery.feasible,
                  bottleneck: c.delivery.bottleneck ?? '',
                  last_mile_budget_min: c.delivery.lastMileBudgetMin,
                  radius_peak_km: c.delivery.radiusPeakKm.toFixed(2),
                  riders_needed: c.delivery.ridersNeeded,
                  riders_available: delivery[c.id].ridersAtPeak,
                  cost_per_delivery: c.delivery.costPerDelivery.toFixed(0),
                }))
              }
            />
          </>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Feasible" value={r.feasible ? 'Yes' : 'No'} tone={r.feasible ? 'good' : 'bad'} sub={r.bottleneck ? `Fails first: ${r.bottleneck}` : 'All checks pass'} />
        <Stat label="Service radius at peak" value={`${r.radiusPeakKm.toFixed(1)} km`} sub={`Target ${d.requiredRadiusKm} km · off-peak ${r.radiusOffPeakKm.toFixed(1)} km`} />
        <Stat label="Riders needed at peak" value={r.ridersNeeded} sub={`${d.ridersAtPeak} available`} tone={d.ridersAtPeak >= r.ridersNeeded ? undefined : 'bad'} />
        <Stat label="Cost per delivery" value={formatINR(r.costPerDelivery)} sub={`Supports up to ${r.maxPeakOrdersSupported} orders/hour`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Delivery time breakdown" description={`Stages must fit within the ${d.slaMinutes}-minute promise. Last mile gets whatever time is left.`} />
            <CardBody className="space-y-2.5">
              {ordered.map((b) => (
                <div key={b.label} className="grid grid-cols-[170px_1fr_56px] items-center gap-3 text-sm">
                  <span className="text-ink-muted">{b.label}</span>
                  <div className="h-3 rounded-full bg-stone-100">
                    <div className="h-3 rounded-full" style={{ width: `${Math.min(100, (b.min / d.slaMinutes) * 100)}%`, background: b.color }} />
                  </div>
                  <span className="text-right tabular-nums">{b.min} min</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-line pt-2 text-sm font-medium">
                <span>Total</span>
                <span className={r.lastMileBudgetMin <= 0 ? 'text-bad' : ''}>
                  {r.lastMileBudgetMin <= 0
                    ? `Over by ${Math.abs(r.lastMileBudgetMin)} min before last mile`
                    : `${d.slaMinutes} min`}
                </span>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Checks" />
            <CardBody className="space-y-2">
              {r.checks.map((c) => (
                <div key={c.label} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium">{c.label}</div>
                    <div className="text-xs text-ink-muted">{c.detail}</div>
                  </div>
                  <Badge tone={c.pass ? 'good' : 'bad'}>{c.pass ? 'Pass' : 'Fail'}</Badge>
                </div>
              ))}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Peak staffing" description="Riders needed as peak demand changes, against riders available." />
            <CardBody className="h-60">
              <ResponsiveContainer>
                <LineChart data={curve} margin={{ left: -20, right: 8 }}>
                  <CartesianGrid stroke={CHART.grid} vertical={false} />
                  <XAxis dataKey="orders" tick={{ fontSize: 11, fill: CHART.axis }} label={{ value: 'Peak orders per hour', position: 'insideBottom', offset: -2, fontSize: 11, fill: CHART.axis }} height={44} />
                  <YAxis tick={{ fontSize: 11, fill: CHART.axis }} />
                  <Tooltip formatter={(v) => [`${v} riders`, 'Needed']} labelFormatter={(l) => `${l} orders/hour`} />
                  <ReferenceLine y={d.ridersAtPeak} stroke={CHART.bad} strokeDasharray="4 3" label={{ value: `${d.ridersAtPeak} available`, fontSize: 11, fill: CHART.bad, position: 'insideTopLeft' }} />
                  <Line type="stepAfter" dataKey="needed" stroke={CHART.brand} strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </CardBody>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader
            title="Inputs"
            action={
              <div className="flex items-center gap-2">
                <LayerTag kind="synthetic" />
                <Button variant="ghost" size="sm" onClick={() => setDelivery(city, SEED_DELIVERY[city])}>
                  Reset
                </Button>
              </div>
            }
          />
          <CardBody className="divide-y divide-line/60 py-2">
            <Field label="Delivery promise" hint="min">
              <NumberInput value={d.slaMinutes} min={10} onChange={(v) => set({ slaMinutes: v })} />
            </Field>
            {STAGES.map((s) => (
              <Field key={s.key} label={s.label} hint="min">
                <NumberInput value={d[s.key] as number} min={0} onChange={(v) => set({ [s.key]: v })} />
              </Field>
            ))}
            <Field label="Target service radius" hint="km">
              <NumberInput value={d.requiredRadiusKm} min={0.5} step={0.5} onChange={(v) => set({ requiredRadiusKm: v })} />
            </Field>
            <Field label="Rider speed, peak" hint="km/h">
              <NumberInput value={d.peakSpeedKmh} min={0} onChange={(v) => set({ peakSpeedKmh: v })} />
            </Field>
            <Field label="Rider speed, off-peak" hint="km/h">
              <NumberInput value={d.offPeakSpeedKmh} min={0} onChange={(v) => set({ offPeakSpeedKmh: v })} />
            </Field>
            <Field label="Handover time" hint="min">
              <NumberInput value={d.handoverMin} min={0} onChange={(v) => set({ handoverMin: v })} />
            </Field>
            <Field label="Peak orders" hint="per hour">
              <NumberInput value={d.peakOrdersPerHour} min={0} onChange={(v) => set({ peakOrdersPerHour: v })} />
            </Field>
            <Field label="Try-at-home share" hint="%">
              <NumberInput value={d.tryAtHomeShare} scale={100} min={0} max={100} onChange={(v) => set({ tryAtHomeShare: v })} />
            </Field>
            <Field label="Try-at-home wait" hint="min">
              <NumberInput value={d.tryAtHomeWaitMin} min={0} onChange={(v) => set({ tryAtHomeWaitMin: v })} />
            </Field>
            <Field label="Riders at peak">
              <NumberInput value={d.ridersAtPeak} min={0} onChange={(v) => set({ ridersAtPeak: v })} />
            </Field>
            <Field label="Rider utilization" hint="%">
              <NumberInput value={d.riderUtilization} scale={100} min={1} max={100} onChange={(v) => set({ riderUtilization: v })} />
            </Field>
            <Field label="Packing staff at peak">
              <NumberInput value={d.packStaff} min={0} onChange={(v) => set({ packStaff: v })} />
            </Field>
            <Field label="Packs per staff-hour">
              <NumberInput value={d.packsPerStaffHour} min={0} onChange={(v) => set({ packsPerStaffHour: v })} />
            </Field>
            <Field label="Rider cost" hint="₹/hour">
              <NumberInput value={d.riderCostPerHour} min={0} step={10} onChange={(v) => set({ riderCostPerHour: v })} />
            </Field>
          </CardBody>
        </Card>
      </div>

      <Note className="mt-4">
        How it works: last-mile time = promise − other stages. Radius = last-mile time × speed. Average trip distance is ⅔ of the target radius
        (demand spread evenly over a circle). Round trip = 2 × distance ÷ speed + handover + try-at-home share × wait time. Riders needed =
        peak orders × round trip ÷ 60 ÷ utilization, rounded up. Cost per delivery = rider cost × round trip ÷ 60 ÷ utilization, using the average
        of peak and off-peak speed because orders arrive all day. Utilization (default 80%, an assumption) is the share of paid rider time spent
        delivering.
        Rider waiting time during try-at-home is counted here, not again in profitability. All inputs are simulated or assumed (rider cost
        ₹150/hour is an assumption); none are COYU figures.
      </Note>
    </>
  )
}
