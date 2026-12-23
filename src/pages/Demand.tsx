import { useEffect, useMemo, useState } from 'react'
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CHART, LayerTag, Note, PageHeader, Stat } from '@/components/shared'
import { Badge } from '@/components/ui/badge'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Field, Select } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Table, Td, Th } from '@/components/ui/table'
import type { CityId } from '@/data/types'
import { forecast, validateForDemonstration, type ForecastDay } from '@/forecast/inference'
import type { DemandModel } from '@/forecast/gbm'
import { simulateStaffing } from '@/forecast/riders'
import type { ModelArtifact } from '@/ml/artifact'
import { cn, formatINR, formatNum } from '@/lib/utils'
import { useModel } from '@/store/useModel'
import { useStore } from '@/store/useStore'

const BASE = `${import.meta.env.BASE_URL}models/demand-forecast/1.0.0/`
const LABEL: Record<string, string> = { seasonal_naive: 'Seasonal naive', moving_average: '28-day moving average', ets: 'ETS (damped trend, weekly season)', lgbm: 'LightGBM (P50)' }
const f2 = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? '—' : x.toFixed(d))
const pc = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(d)}%`)

type Metrics = { MAE: number; RMSE: number; WAPE: number; MASE: number; bias: number; n: number }
type ModelEval = { overall: Metrics; h1_7: Metrics; h8_14: Metrics; peak: Metrics | null; intervals?: Record<string, number | null | Record<string, number>> }
interface Dashboard {
  evaluation: {
    baseline: string
    selected_model: string
    validation: Record<string, ModelEval>
    test: Record<string, ModelEval>
    promotion: Record<string, { promote: boolean; reasons: string[]; relative_improvement: number }>
    quantile_crossings: { validation_rows_sorted: number; test_rows_sorted: number }
    chosen_params: Record<string, number>
    mase_scale: number
    peak_threshold: number
    timing_test_s: Record<string, number>
    dataset: { sha256: string; citation: string; licence: string }
    demand_definition: string
  }
  series: { date: string; orders: number }[]
  test_forecasts: Record<string, number | string>[]
  hour_share_pretest: [number, number][]
  max_hourly_pretest: number
  test_hourly: [string, number, number][]
}

function useDemandData() {
  const [state, setState] = useState<{ dash?: Dashboard; model?: DemandModel; artifact?: ModelArtifact; error?: string }>({})
  useEffect(() => {
    let live = true
    Promise.all(['dashboard.json', 'model.json', 'artifact.json'].map((f) => fetch(BASE + f).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${f}: HTTP ${r.status}`))))))
      .then(([dash, model, artifact]) => live && setState({ dash, model, artifact }))
      .catch((e: Error) => live && setState({ error: e.message }))
    return () => {
      live = false
    }
  }, [])
  return state
}

export default function Demand() {
  const { dash, model, artifact, error } = useDemandData()
  if (error) return <><PageHeader title="Demand forecast" description="Daily order forecasts evaluated on a real public dataset." /><Note>Model files could not be loaded ({error}). The rest of DashOps is unaffected; delivery planning keeps using the typed peak orders per hour.</Note></>
  if (!dash || !model || !artifact) return <><PageHeader title="Demand forecast" description="Daily order forecasts evaluated on a real public dataset." /><Card><CardBody className="text-sm text-ink-muted">Loading model and evaluation…</CardBody></Card></>
  const ev = dash.evaluation
  const lg = ev.test.lgbm
  const iv = lg.intervals as Record<string, number>
  const improvement = ev.promotion.lgbm.relative_improvement
  return (
    <>
      <PageHeader
        title="Demand forecast"
        description="Daily order forecasts with uncertainty, evaluated on a real public dataset and applied to rider planning as a simulation."
      />
      <Note className="mb-4">
        <span className="mr-2 inline-flex gap-1 align-middle"><Badge tone="brand">Public proxy data</Badge><LayerTag kind="synthetic" /></span>
        Models are trained and evaluated on <span className="font-medium text-ink">UCI Online Retail II</span> (a UK online giftware retailer, Dec 2009–Dec 2011, many wholesale buyers; CC BY 4.0). It is not COYU data, not fashion and not Indian quick commerce. The rider planning section applies that demand pattern to DashOps' simulated cities; it does not validate rider productivity, delivery times or any city's demand.
      </Note>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Forecast in use" value={LABEL[ev.selected_model]} sub="Kept by the pre-registered promotion rule" />
        <Stat label="LightGBM vs baseline (test)" value={`${improvement >= 0 ? '−' : '+'}${Math.abs(improvement * 100).toFixed(0)}% MASE`} sub={`MASE ${f2(lg.overall.MASE, 3)} vs ${f2(ev.test[ev.baseline].overall.MASE, 3)}; needed −10%`} tone="good" />
        <Stat label="LightGBM P90 coverage (test)" value={pc(iv.coverage_p90)} sub="Pre-registered range 85–95%: not met" tone="bad" />
        <Stat label="Peak days above P90" value={pc(iv.peak_share_above_p90, 0)} sub={`${iv.peak_days} peak days (≥ ${ev.peak_threshold} orders) in the test period`} tone="warn" />
      </div>
      <p className="mt-2 text-sm text-ink-muted">
        LightGBM was the most accurate model on the untouched test period, but its 90th-percentile forecast was too low on busy days, so it failed the calibration requirement and was not promoted. Seasonal naive stays in use. Demand = {ev.demand_definition.toLowerCase()}.
      </p>

      <div className="mt-4 space-y-4">
        <TestChart dash={dash} />
        <Comparison ev={ev} />
        <Uncertainty ev={ev} />
        <Riders dash={dash} />
        <LiveInference dash={dash} model={model} artifact={artifact} />
        <ModelCard ev={ev} model={model} />
      </div>
    </>
  )
}

function TestChart({ dash }: { dash: Dashboard }) {
  const data = useMemo(() => {
    const fc = new Map(dash.test_forecasts.map((r) => [r.date as string, r]))
    return dash.series
      .filter((r) => r.date >= '2011-08-01')
      .map((r) => {
        const f = fc.get(r.date)
        return {
          date: r.date.slice(5),
          actual: r.orders,
          p50: f ? (f.lgbm_p50 as number) : null,
          band: f ? [f.lgbm_p10 as number, f.lgbm_p90 as number] : null,
          naive: f ? (f.seasonal_naive as number) : null,
        }
      })
  }, [dash])
  return (
    <Card>
      <CardHeader title="Held-out test period: forecast vs actual" description="Oct 1 – Dec 9 2011, forecast 1–14 days ahead from five cutoffs. Shaded: LightGBM P10–P90 prediction interval." />
      <CardBody>
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={data} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 10, fill: CHART.axis }} interval={13} />
            <YAxis tick={{ fontSize: 10, fill: CHART.axis }} />
            <Tooltip formatter={(v) => (Array.isArray(v) ? `${Number(v[0]).toFixed(0)}–${Number(v[1]).toFixed(0)}` : Number(v).toFixed(0))} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Area dataKey="band" name="LightGBM P10–P90" stroke="none" fill={CHART.brandLight} fillOpacity={0.35} isAnimationActive={false} connectNulls={false} />
            <Line dataKey="actual" name="Actual orders" stroke="#292524" dot={false} strokeWidth={1.5} isAnimationActive={false} />
            <Line dataKey="p50" name="LightGBM P50" stroke={CHART.brand} dot={false} strokeWidth={2} isAnimationActive={false} connectNulls={false} />
            <Line dataKey="naive" name="Seasonal naive" stroke={CHART.warn} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </CardBody>
    </Card>
  )
}

function Comparison({ ev }: { ev: Dashboard['evaluation'] }) {
  const models = ['seasonal_naive', 'moving_average', 'ets', 'lgbm'].filter((m) => ev.test[m])
  return (
    <Card>
      <CardHeader title="Models against the baselines" description="Validation: six rolling origins (Jun–Sep 2011), used for all choices. Test: five origins (Oct–Dec 2011), scored once. MASE below 1 beats last week's same-day value on training data." />
      <CardBody>
        <Table className="min-w-[760px]">
          <thead>
            <tr>
              <Th>Model</Th><Th className="text-right">Valid MASE</Th><Th className="text-right">Test MAE</Th><Th className="text-right">Test RMSE</Th><Th className="text-right">Test WAPE</Th>
              <Th className="text-right">Test MASE</Th><Th className="text-right">1–7 days</Th><Th className="text-right">8–14 days</Th><Th className="text-right">Peak-day MAE</Th><Th className="text-right">Peak-day bias</Th>
            </tr>
          </thead>
          <tbody>
            {models.map((m) => {
              const t = ev.test[m]
              return (
                <tr key={m} className={cn(m === ev.selected_model && 'bg-canvas')}>
                  <Td className="whitespace-nowrap">{LABEL[m]}{m === ev.selected_model && <Badge tone="good" className="ml-1">in use</Badge>}{m === ev.baseline && m !== ev.selected_model && <Badge className="ml-1">baseline</Badge>}</Td>
                  <Td className="text-right tabular-nums">{f2(ev.validation[m].overall.MASE, 3)}</Td>
                  <Td className="text-right tabular-nums">{f2(t.overall.MAE)}</Td>
                  <Td className="text-right tabular-nums">{f2(t.overall.RMSE)}</Td>
                  <Td className="text-right tabular-nums">{pc(t.overall.WAPE)}</Td>
                  <Td className="text-right font-medium tabular-nums">{f2(t.overall.MASE, 3)}</Td>
                  <Td className="text-right tabular-nums">{f2(t.h1_7.MASE, 3)}</Td>
                  <Td className="text-right tabular-nums">{f2(t.h8_14.MASE, 3)}</Td>
                  <Td className="text-right tabular-nums">{f2(t.peak?.MAE, 1)}</Td>
                  <Td className="text-right tabular-nums">{f2(t.peak?.bias, 1)}</Td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        <ul className="mt-3 space-y-1 text-xs text-ink-muted">
          {Object.entries(ev.promotion).map(([m, d]) => (
            <li key={m}><span className="font-medium text-ink">{LABEL[m]}:</span> {d.promote ? 'promoted' : 'not promoted'}, {d.reasons.join('; ')} (MASE change vs baseline {(d.relative_improvement * 100).toFixed(1)}%).</li>
          ))}
          <li>Peak day = at least {ev.peak_threshold} orders (90th percentile of daily demand to Jun 2011). Negative bias = forecasts too low.</li>
        </ul>
      </CardBody>
    </Card>
  )
}

function Uncertainty({ ev }: { ev: Dashboard['evaluation'] }) {
  const rows = (['lgbm', 'ets'] as const).filter((m) => ev.test[m]?.intervals)
  const get = (m: string, k: string) => (ev.test[m].intervals as Record<string, number | null>)[k]
  const cal = (m: string) => (ev.test[m].intervals as { calibration: Record<string, number> }).calibration
  return (
    <Card>
      <CardHeader title="How good is the uncertainty?" description="Prediction intervals: the range a single future day's demand should fall in. Not confidence intervals, which describe uncertainty about an average." />
      <CardBody>
        <Table className="min-w-[760px]">
          <thead>
            <tr>
              <Th>Model (test)</Th><Th className="text-right">Pinball P10</Th><Th className="text-right">Pinball P50</Th><Th className="text-right">Pinball P90</Th>
              <Th className="text-right">Below P90 (target 85–95%)</Th><Th className="text-right">Inside P10–P90 (target 70–90%)</Th><Th className="text-right">Mean width</Th>
              <Th className="text-right">Below P10 / P50 / P90</Th><Th className="text-right">Peak days above P90</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m}>
                <Td className="whitespace-nowrap">{m === 'lgbm' ? 'LightGBM quantile' : 'ETS simulation'}</Td>
                <Td className="text-right tabular-nums">{f2(get(m, 'pinball_p10'))}</Td>
                <Td className="text-right tabular-nums">{f2(get(m, 'pinball_p50'))}</Td>
                <Td className="text-right tabular-nums">{f2(get(m, 'pinball_p90'))}</Td>
                <Td className="text-right tabular-nums">{pc(get(m, 'coverage_p90'))}</Td>
                <Td className="text-right tabular-nums">{pc(get(m, 'coverage_p10_p90'))}</Td>
                <Td className="text-right tabular-nums">{f2(get(m, 'mean_width_p10_p90'), 1)}</Td>
                <Td className="whitespace-nowrap text-right tabular-nums">{pc(cal(m)['0.1'], 0)} / {pc(cal(m)['0.5'], 0)} / {pc(cal(m)['0.9'], 0)}</Td>
                <Td className="text-right tabular-nums">{pc(get(m, 'peak_share_above_p90'), 0)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="mt-3 text-xs text-ink-muted">
          LightGBM's intervals are narrow and too low in the November peak; ETS's are well calibrated but about twice as wide, and its point forecast is worse than the baseline. Quantile crossing was removed by sorting each forecast's quantiles (affected forecasts: {ev.quantile_crossings.validation_rows_sorted} in validation, {ev.quantile_crossings.test_rows_sorted} in test); negative quantiles were clipped to 0 ({ev.timing_test_s.clipped_rows ?? 0} test forecasts). 70 test days, so each coverage figure carries about ±4 points of sampling noise.
        </p>
      </CardBody>
    </Card>
  )
}

function Riders({ dash }: { dash: Dashboard }) {
  const model = useModel()
  const [city, setCity] = useState<CityId>('hyderabad')
  const delivery = useStore((st) => st.delivery[city])
  const res = useMemo(() => {
    const share = Object.fromEntries(dash.hour_share_pretest) as Record<number, number>
    const hours = dash.hour_share_pretest.filter(([, s]) => s > 0).map(([h]) => h)
    const actualHourly = Object.fromEntries(dash.test_hourly.map(([d, h, o]) => [`${d}|${h}`, o]))
    const days = [...new Set(dash.test_forecasts.map((r) => r.date as string))]
    const col = (c: string) => Object.fromEntries(dash.test_forecasts.map((r) => [r.date as string, r[c] as number]))
    return simulateStaffing(delivery, { days, hours, share, actualHourly, scale: delivery.peakOrdersPerHour / dash.max_hourly_pretest }, [
      { name: 'Fixed: typed peak every hour (current)', daily: null },
      { name: 'Seasonal naive (forecast in use)', daily: col('seasonal_naive') },
      { name: 'LightGBM P50 (candidate)', daily: col('lgbm_p50') },
      { name: 'LightGBM P90 (candidate)', daily: col('lgbm_p90') },
      { name: 'ETS P90 (candidate)', daily: col('ets_p90') },
    ])
  }, [dash, delivery])
  return (
    <Card>
      <CardHeader
        title="Rider planning: fixed vs forecast-based (simulation)"
        description="The public demand pattern, rescaled so its busiest pre-test hour equals the city's typed peak, run through the existing rider formula hour by hour for the 70 test days."
        action={<Select value={city} onChange={(e) => setCity(e.target.value as CityId)} aria-label="City for rider simulation">{model.cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
      />
      <CardBody>
        <Table className="min-w-[820px]">
          <thead>
            <tr>
              <Th>Plan</Th><Th className="text-right">Rider-hours planned</Th><Th className="text-right">Rider cost</Th><Th className="text-right">Hours short of riders</Th>
              <Th className="text-right">Shortfall rider-hours</Th><Th className="text-right">Idle rider-hours</Th><Th className="text-right">Hours fully covered</Th><Th className="text-right">Busiest 10% covered</Th>
            </tr>
          </thead>
          <tbody>
            {res.map((r) => (
              <tr key={r.plan}>
                <Td className="whitespace-nowrap">{r.plan}</Td>
                <Td className="text-right tabular-nums">{formatNum(r.plannedRiderHours)}</Td>
                <Td className="text-right tabular-nums">{formatINR(r.cost, true)}</Td>
                <Td className="text-right tabular-nums">{formatNum(r.shortfallHours)}</Td>
                <Td className="text-right tabular-nums">{formatNum(r.shortfallRiderHours)}</Td>
                <Td className="text-right tabular-nums">{formatNum(r.excessRiderHours)}</Td>
                <Td className="text-right tabular-nums">{pc(r.serviceLevel, 0)}</Td>
                <Td className="text-right tabular-nums">{pc(r.peakCoverage, 0)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="mt-3 text-xs text-ink-muted">
          Needed riders per hour use the realised (rescaled) test-period orders. Forecasts are spread over hours with the pre-test hour-of-day profile, so hourly P90 is an approximation. Typed peak for this city: {delivery.peakOrdersPerHour} orders/hour. Rider cost uses the assumed {formatINR(delivery.riderCostPerHour)} per hour. Simulation only: UCI order timing is not delivery demand, and nothing here measures real rider productivity or SLAs.
        </p>
      </CardBody>
    </Card>
  )
}

function LiveInference({ dash, model, artifact }: { dash: Dashboard; model: DemandModel; artifact: ModelArtifact }) {
  const [week, setWeek] = useState(1)
  const [month, setMonth] = useState(1)
  const [today] = useState(() => new Date().toISOString().slice(0, 10))
  const check = useMemo(() => validateForDemonstration(artifact, today), [artifact, today])
  const cutoff = dash.series.at(-1)!.date
  const result = useMemo<{ f: ForecastDay[] } | { error: string }>(() => {
    if (!check.ok) return { error: check.label }
    const h = dash.series.map((r) => r.orders)
    const n = h.length
    const edited = h.map((v, i) => (i >= n - 7 ? v * week : i >= n - 28 ? v * month : v))
    try {
      return { f: forecast(model, artifact, edited, cutoff) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Inference failed' }
    }
  }, [dash, model, artifact, week, month, check, cutoff])
  const flags = 'f' in result ? [...new Set(result.f.flatMap((d) => d.monitor.outOfRange))] : []
  return (
    <Card>
      <CardHeader title="Try the model: live forecast in your browser" description={`The trained LightGBM trees run here on the inputs below, forecasting the 14 days after the data ends (${cutoff}). Nothing is precomputed.`} />
      <CardBody className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3 text-sm">
          <div className="rounded-md border border-warn/40 bg-warn-soft px-2 py-1.5 text-xs text-ink">
            Candidate model v{model.model_version}, <span className="font-medium">not promoted</span>. Shown for demonstration; no DashOps decision uses it.
          </div>
          <Field label={`Last 7 days ×${week.toFixed(2)}`} asDiv><Slider value={week} min={0.5} max={2} step={0.05} onChange={setWeek} label="Scale the last 7 days" /></Field>
          <Field label={`Days 8–28 back ×${month.toFixed(2)}`} asDiv><Slider value={month} min={0.5} max={2} step={0.05} onChange={setMonth} label="Scale days 8 to 28 back" /></Field>
          {'f' in result && <p className="text-xs text-ink-muted">{model.quantiles.p50.length * 3} trees evaluated per day ahead · inputs checked against training ranges</p>}
          {flags.length > 0 && <p className="text-xs text-warn" role="status">Outside the training range: {flags.join(', ')}. Treat this forecast with extra caution.</p>}
        </div>
        {'error' in result ? (
          <Note>{result.error}</Note>
        ) : (
          <ResponsiveContainer width="100%" height={220}>
            <ComposedChart data={result.f.map((d) => ({ date: d.date.slice(5), band: [d.p10, d.p90], p50: d.p50 }))} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 10, fill: CHART.axis }} />
              <YAxis tick={{ fontSize: 10, fill: CHART.axis }} />
              <Tooltip formatter={(v) => (Array.isArray(v) ? `${Number(v[0]).toFixed(0)}–${Number(v[1]).toFixed(0)}` : Number(v).toFixed(0))} />
              <Area dataKey="band" name="P10–P90" stroke="none" fill={CHART.brandLight} fillOpacity={0.35} isAnimationActive={false} />
              <Line dataKey="p50" name="P50" stroke={CHART.brand} strokeWidth={2} dot isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </CardBody>
    </Card>
  )
}

function ModelCard({ ev, model }: { ev: Dashboard['evaluation']; model: DemandModel }) {
  return (
    <Card>
      <CardHeader title="Model card, provenance and limits" />
      <CardBody className="space-y-2 text-sm text-ink-muted">
        <p><span className="text-ink">Data:</span> {ev.dataset.citation}. Licence {ev.dataset.licence}. Original zip SHA-256 <code className="break-all text-xs">{ev.dataset.sha256}</code>, validated against the publisher's row count (1,067,371) and dates.</p>
        <p><span className="text-ink">Model:</span> LightGBM quantile regression (P10, P50, P90), one direct model for horizons 1–14, {model.features.length} features from data up to the cutoff (28 daily lags, rolling means and spreads, same weekday last week, calendar, UK bank holidays). Settings chosen on validation only: {Object.entries(ev.chosen_params).map(([k, v]) => `${k} ${v}`).join(', ')}. Seed 2026. Test-period training time {ev.timing_test_s.lgbm_train_s.toFixed(1)} s for 15 models; prediction {(ev.timing_test_s.lgbm_predict_s * 1000).toFixed(1)} ms in total for 15 fourteen-day forecasts (Python, build machine).</p>
        <p><span className="text-ink">Decision:</span> evaluation standards were written before the data was opened (docs/ml/PREREGISTRATION.md, Amendment 1). LightGBM beat the baseline by more than the required 10% but missed the P90 coverage range, so the baseline stays in use.</p>
        <p><span className="text-ink">Limits:</span> UK giftware with many wholesale buyers, 2009–2011; Saturdays are almost always closed; 70 test days include the pre-Christmas peak, so results lean on one season. Nothing here describes COYU, fashion or Indian quick commerce. If model files fail to load or validate, the page says so and DashOps keeps using typed inputs.</p>
        <p><span className="text-ink">Reproduce:</span> <code className="text-xs">python -m dashops_ml acquire online-retail-ii --from-file &lt;zip&gt; --record && python -m dashops_ml validate-online-retail && python -m dashops_ml build-warehouse && python -m dashops_ml train-demand</code></p>
      </CardBody>
    </Card>
  )
}
