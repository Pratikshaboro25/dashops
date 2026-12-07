// LAYER 3: SYNTHETIC DATA
// Everything in this file is simulated for demonstration. City profiles were designed so
// each decision path (Scale, Fix, Launch, Hold) can be exercised. None of it describes COYU.
import { AS_OF, COST_ASSUMPTIONS } from './assumptions'
import type {
  CityId,
  CityIndicators,
  DailyOps,
  DeliveryInputs,
  EconomicsInputs,
  Evidence,
  ParamKey,
  SizeAvailability,
} from './types'

// ---------- Expansion candidates: indicator values + simulated evidence profile ----------
const ev = (tier: Evidence['tier'], date: string | null): Evidence => ({ tier, date, url: null, simulated: true })

export const SEED_INDICATORS: CityIndicators[] = [
  {
    city: 'hyderabad',
    values: { demand: 84, demographics: 13, purchasingPower: 410, logistics: 85, competition: 1, operatingCost: 82, growth: 33 },
    evidence: {
      demand: ev('media', '2026-06'),
      demographics: ev('media', '2026-03'),
      purchasingPower: ev('official', '2026-03'),
      logistics: ev('media', '2025-01'),
      competition: ev('media', '2025-06'),
      operatingCost: ev('pressRelease', '2026-05'),
      growth: ev('media', '2026-08'),
    },
  },
  {
    city: 'pune',
    values: { demand: 80, demographics: 11, purchasingPower: 390, logistics: 84, competition: 1, operatingCost: 86, growth: 32 },
    evidence: {
      demand: ev('media', '2026-04'),
      demographics: ev('official', '2025-11'),
      purchasingPower: ev('official', '2025-11'),
      logistics: ev('assumption', null),
      competition: ev('media', '2025-03'),
      operatingCost: ev('assumption', null),
      growth: ev('media', '2026-02'),
    },
  },
  {
    city: 'kolkata',
    values: { demand: 64, demographics: 11, purchasingPower: 300, logistics: 66, competition: 0, operatingCost: 78, growth: 24 },
    evidence: {
      demand: ev('assumption', null),
      demographics: ev('official', '2023-06'),
      purchasingPower: ev('media', '2024-09'),
      logistics: ev('assumption', null),
      competition: ev('media', '2025-01'),
      operatingCost: ev('assumption', null),
      growth: ev('media', '2025-10'),
    },
  },
]

// ---------- Delivery feasibility inputs ----------
// Scenario calibration: rider counts were set so each city's delivery model is consistent with its simulated
// operations (e.g. Delhi's strong SLA). They are made-up demo inputs, not estimates of real rider numbers.
const baseDelivery: DeliveryInputs = {
  slaMinutes: 60,
  processingMin: 5,
  pickPackMin: 10,
  riderAllocationMin: 5,
  bufferMin: 10,
  requiredRadiusKm: 6,
  peakSpeedKmh: 18,
  offPeakSpeedKmh: 24,
  handoverMin: 3,
  peakOrdersPerHour: 60,
  tryAtHomeShare: 0.2,
  tryAtHomeWaitMin: 15,
  ridersAtPeak: 40,
  riderUtilization: 0.8, // illustrative assumption
  packStaff: 8,
  packsPerStaffHour: 12,
  riderCostPerHour: COST_ASSUMPTIONS.riderCostPerHour,
}

export const SEED_DELIVERY: Record<CityId, DeliveryInputs> = {
  delhi: { ...baseDelivery, peakOrdersPerHour: 75, ridersAtPeak: 58, packStaff: 9 },
  mumbai: { ...baseDelivery, peakSpeedKmh: 11, offPeakSpeedKmh: 16, requiredRadiusKm: 5, peakOrdersPerHour: 32, ridersAtPeak: 34, packStaff: 5 },
  bengaluru: { ...baseDelivery, peakSpeedKmh: 15, offPeakSpeedKmh: 21, requiredRadiusKm: 6, peakOrdersPerHour: 70, ridersAtPeak: 46, packStaff: 8 },
  hyderabad: { ...baseDelivery, peakSpeedKmh: 20, offPeakSpeedKmh: 26, peakOrdersPerHour: 40, ridersAtPeak: 30, packStaff: 5 },
  pune: { ...baseDelivery, peakSpeedKmh: 19, offPeakSpeedKmh: 25, requiredRadiusKm: 5, peakOrdersPerHour: 30, ridersAtPeak: 22, packStaff: 4 },
  kolkata: { ...baseDelivery, peakSpeedKmh: 14, offPeakSpeedKmh: 20, requiredRadiusKm: 5, peakOrdersPerHour: 25, ridersAtPeak: 22, packStaff: 4 },
}

// ---------- Economics inputs ----------
// Existing cities: order volume, AOV, return and exchange rates are synced from the last 30 days of
// operations data when the app loads (see store). Candidates use steady-state targets below.
const baseEconomics: EconomicsInputs = {
  dailyOrders: 0,
  aov: 3400,
  discountRate: COST_ASSUMPTIONS.discountRate,
  cogsPct: COST_ASSUMPTIONS.cogsPct,
  packaging: COST_ASSUMPTIONS.packaging,
  forwardDelivery: null,
  tryAtHomeCost: COST_ASSUMPTIONS.tryAtHomeCost,
  returnRate: 0.16,
  exchangeRate: 0.05,
  reverseCost: COST_ASSUMPTIONS.reverseCost,
  recoveryRate: COST_ASSUMPTIONS.recoveryRate,
  cac: COST_ASSUMPTIONS.cac,
  newCustomersPerMonth: 0,
  fixedCostsMonthly: 0,
  launchInvestment: 0,
  rampMonths: 6,
}

export const SEED_ECONOMICS: Record<CityId, EconomicsInputs> = {
  delhi: { ...baseEconomics, newCustomersPerMonth: 3500, fixedCostsMonthly: 5_500_000 },
  mumbai: { ...baseEconomics, newCustomersPerMonth: 2500, fixedCostsMonthly: 6_000_000 },
  bengaluru: { ...baseEconomics, newCustomersPerMonth: 3200, fixedCostsMonthly: 5_000_000 },
  hyderabad: { ...baseEconomics, dailyOrders: 320, aov: 3300, newCustomersPerMonth: 2200, fixedCostsMonthly: 3_200_000, launchInvestment: 25_000_000 },
  pune: { ...baseEconomics, dailyOrders: 260, aov: 3200, newCustomersPerMonth: 1900, fixedCostsMonthly: 2_800_000, launchInvestment: 22_000_000 },
  kolkata: { ...baseEconomics, dailyOrders: 200, aov: 2900, returnRate: 0.18, newCustomersPerMonth: 1700, fixedCostsMonthly: 2_400_000, launchInvestment: 20_000_000 },
}

// ---------- Daily operations (existing cities) ----------
// Seeded random numbers so the data is identical on every load.
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface OpsProfile {
  hubs: string[]
  orders: number // per hub per day
  aov: number
  onTime: [number, number] // rate at start, rate at end of the 90 days
  dashSla: [number, number]
  cancel: number
  returns: number
  exchanges: number
  fulfil: number
  csat: [number, number]
  inventory: number
  accuracy: number
  tahShare: number
  tahConv: number
}

const PROFILES: Partial<Record<CityId, OpsProfile>> = {
  delhi: {
    hubs: ['Hub A (simulated)', 'Hub B (simulated)'],
    orders: 300, aov: 3450, onTime: [0.965, 0.97], dashSla: [0.96, 0.965], cancel: 0.022, returns: 0.13,
    exchanges: 0.05, fulfil: 0.982, csat: [4.62, 4.65], inventory: 0.965, accuracy: 0.988, tahShare: 0.22, tahConv: 0.68,
  },
  mumbai: {
    hubs: ['Hub A (simulated)', 'Hub B (simulated)'],
    orders: 120, aov: 3600, onTime: [0.955, 0.952], dashSla: [0.955, 0.95], cancel: 0.028, returns: 0.215,
    exchanges: 0.06, fulfil: 0.975, csat: [4.52, 4.5], inventory: 0.958, accuracy: 0.985, tahShare: 0.18, tahConv: 0.6,
  },
  bengaluru: {
    hubs: ['Hub A (simulated)', 'Hub B (simulated)'],
    orders: 270, aov: 3300, onTime: [0.962, 0.86], dashSla: [0.955, 0.8], cancel: 0.027, returns: 0.145,
    exchanges: 0.05, fulfil: 0.978, csat: [4.6, 4.38], inventory: 0.96, accuracy: 0.983, tahShare: 0.2, tahConv: 0.64,
  },
}

const DAYS = 90
const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function generateOps(): DailyOps[] {
  const rand = mulberry32(2026)
  const noise = (scale: number) => (rand() - 0.5) * 2 * scale
  const rows: DailyOps[] = []
  const end = addDays(AS_OF, -1)
  for (const [city, p] of Object.entries(PROFILES) as [CityId, OpsProfile][]) {
    for (let i = 0; i < DAYS; i++) {
      const date = addDays(end, i - (DAYS - 1))
      const t = i / (DAYS - 1) // 0 → 1 across the period
      // The trend only kicks in during the last third, so recent weeks differ from the past.
      const k = Math.max(0, (t - 0.66) / 0.34)
      const lerp = (r: [number, number]) => r[0] + (r[1] - r[0]) * k
      const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
      const weekendLift = weekday === 0 || weekday === 6 ? 1.18 : 1
      for (const hub of p.hubs) {
        const orders = Math.round(p.orders * weekendLift * (1 + noise(0.08)))
        const cancelled = Math.round(orders * Math.max(0, p.cancel + noise(0.006)))
        const fulfilled = Math.min(orders - cancelled, Math.round(orders * (p.fulfil + noise(0.004))))
        const onTime = Math.round(fulfilled * Math.min(1, lerp(p.onTime) + noise(0.01)))
        const dashOrders = Math.round(fulfilled * 0.55)
        const dashWithinSla = Math.round(dashOrders * Math.min(1, lerp(p.dashSla) + noise(0.012)))
        const returns = Math.round(fulfilled * Math.max(0, p.returns + noise(0.015)))
        const exchanges = Math.round(fulfilled * Math.max(0, p.exchanges + noise(0.008)))
        const csatCount = Math.round(fulfilled * 0.3)
        const tahOrders = Math.round(fulfilled * p.tahShare)
        rows.push({
          date,
          city,
          hub,
          orders,
          revenue: Math.round(orders * p.aov * (1 + noise(0.05))),
          cancelled,
          fulfilled,
          onTime,
          dashOrders,
          dashWithinSla,
          returns,
          exchanges,
          csatSum: csatCount * Math.min(5, lerp(p.csat) + noise(0.04)),
          csatCount,
          inventoryAvailability: Math.min(1, p.inventory + noise(0.008)),
          inventoryAccuracy: Math.min(1, p.accuracy + noise(0.003)),
          tryAtHomeOrders: tahOrders,
          tryAtHomeConverted: Math.round(tahOrders * Math.min(1, p.tahConv + noise(0.04))),
          peakOrdersPerHour: Math.round((orders / 12) * 2.2),
        })
      }
    }
  }
  return rows
}

// Size-wise availability snapshot (share of styles in stock per size).
export const SIZE_AVAILABILITY: SizeAvailability = {
  delhi: { XS: 0.84, S: 0.95, M: 0.96, L: 0.94, XL: 0.88, XXL: 0.78 },
  mumbai: { XS: 0.8, S: 0.93, M: 0.94, L: 0.92, XL: 0.86, XXL: 0.74 },
  bengaluru: { XS: 0.78, S: 0.9, M: 0.86, L: 0.85, XL: 0.82, XXL: 0.7 },
  hyderabad: { XS: 0, S: 0, M: 0, L: 0, XL: 0, XXL: 0 },
  pune: { XS: 0, S: 0, M: 0, L: 0, XL: 0, XXL: 0 },
  kolkata: { XS: 0, S: 0, M: 0, L: 0, XL: 0, XXL: 0 },
}

export const PARAM_KEYS: ParamKey[] = ['demand', 'demographics', 'purchasingPower', 'logistics', 'competition', 'operatingCost', 'growth']
