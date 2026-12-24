// Serialises DashOps' simulated data for the SQL layer and Python pipeline.
// The TypeScript generator stays the single source of truth; a test fails if the committed files drift from it.
import { AS_OF, CITIES } from '@/data/assumptions'
import { generateOps } from '@/data/synthetic'
import type { DailyOps } from '@/data/types'
import { lastNDays } from '@/lib/model'
import { totals } from '@/lib/ops'

const OPS_COLUMNS: [string, keyof DailyOps][] = [
  ['date', 'date'], ['city_id', 'city'], ['hub', 'hub'], ['orders', 'orders'], ['revenue', 'revenue'],
  ['cancelled', 'cancelled'], ['fulfilled', 'fulfilled'], ['on_time', 'onTime'], ['dash_orders', 'dashOrders'],
  ['dash_within_sla', 'dashWithinSla'], ['returns', 'returns'], ['exchanges', 'exchanges'], ['csat_sum', 'csatSum'],
  ['csat_count', 'csatCount'], ['inventory_availability', 'inventoryAvailability'], ['inventory_accuracy', 'inventoryAccuracy'],
  ['try_at_home_orders', 'tryAtHomeOrders'], ['try_at_home_converted', 'tryAtHomeConverted'], ['peak_orders_per_hour', 'peakOrdersPerHour'],
]

const cell = (v: unknown) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const csv = (header: string[], rows: unknown[][]) => [header, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n'

export function buildSyntheticTables() {
  const ops = generateOps()
  const dailyOpsCsv = csv(
    [...OPS_COLUMNS.map(([c]) => c), 'data_label'],
    ops.map((r) => [...OPS_COLUMNS.map(([, k]) => r[k]), 'synthetic']),
  )
  const citiesCsv = csv(['city_id', 'city_name', 'lat', 'lon'], CITIES.map((c) => [c.id, c.name, c.lat, c.lon]))

  // Reference values computed by the app's own functions, used to reconcile the SQL views.
  const cities = [...new Set(ops.map((r) => r.city))]
  const reference = {
    as_of: AS_OF,
    window_days: 30,
    note: 'Computed by src/lib (totals, lastNDays). The DuckDB view v_city_kpis_30d must match these.',
    cities: Object.fromEntries(
      cities.map((city) => {
        const rows = lastNDays(ops.filter((r) => r.city === city), 30)
        const t = totals(rows)
        const days = new Set(rows.map((r) => r.date)).size
        const onTime = rows.reduce((a, r) => a + r.onTime, 0)
        const dashOrders = rows.reduce((a, r) => a + r.dashOrders, 0)
        const dashWithin = rows.reduce((a, r) => a + r.dashWithinSla, 0)
        return [city, {
          days, orders: t.orders, fulfilled: t.fulfilled, returns: t.returns, revenue: t.revenue,
          daily_orders: Math.round(t.fulfilled / days), return_rate: t.returnRate, aov: t.aov,
          on_time_rate: onTime / t.fulfilled, dash_sla_rate: dashWithin / dashOrders,
        }]
      }),
    ),
  }
  return { dailyOpsCsv, citiesCsv, referenceJson: JSON.stringify(reference, null, 2) + '\n', rowCount: ops.length }
}
