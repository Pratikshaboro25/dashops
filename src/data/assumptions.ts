// LAYER 2: ASSUMPTIONS
// Editable settings: weights, targets, thresholds and benchmark ranges.
// These are the project owner's illustrative choices, not COYU figures.
import type {
  CityId,
  KpiTarget,
  ParamDef,
  ScenarioKey,
  ScenarioPreset,
  SourceTier,
  Weights,
} from './types'

// All "as of" calculations use a fixed date so the demo behaves the same on every visit.
export const AS_OF = '2026-12-07'

export const CITIES: { id: CityId; name: string; lat: number; lon: number }[] = [
  { id: 'delhi', name: 'Delhi NCR', lat: 28.61, lon: 77.21 },
  { id: 'mumbai', name: 'Mumbai', lat: 19.08, lon: 72.88 },
  { id: 'bengaluru', name: 'Bengaluru', lat: 12.97, lon: 77.59 },
  { id: 'hyderabad', name: 'Hyderabad', lat: 17.39, lon: 78.49 },
  { id: 'pune', name: 'Pune', lat: 18.52, lon: 73.86 },
  { id: 'kolkata', name: 'Kolkata', lat: 22.57, lon: 88.36 },
]
export const cityName = (id: CityId) => CITIES.find((c) => c.id === id)?.name ?? id

// Benchmark ranges: a value at "min" scores 0 and at "max" scores 100 (reversed when lower is better).
// Fixed ranges keep a city's score independent of which other cities are being compared.
export const PARAMS: ParamDef[] = [
  { key: 'demand', label: 'Customer demand', unit: 'demand index (0–100)', min: 20, max: 90, higherIsBetter: true },
  { key: 'demographics', label: 'Target demographics', unit: 'lakh women, 22–45, mid-upper income', min: 2, max: 15, higherIsBetter: true },
  { key: 'purchasingPower', label: 'Purchasing power', unit: '₹ thousand per capita per year', min: 150, max: 450, higherIsBetter: true },
  { key: 'logistics', label: 'Logistics infrastructure', unit: 'logistics index (0–100)', min: 30, max: 90, higherIsBetter: true },
  { key: 'competition', label: 'Competitive intensity', unit: 'fashion quick-commerce players live or planned', min: 0, max: 5, higherIsBetter: false },
  { key: 'operatingCost', label: 'Operating costs', unit: 'cost index (rent + wages)', min: 70, max: 130, higherIsBetter: false },
  { key: 'growth', label: 'Growth potential', unit: '% yearly online fashion growth', min: 10, max: 35, higherIsBetter: true },
]

export const DEFAULT_WEIGHTS: Weights = {
  demand: 25,
  demographics: 15,
  purchasingPower: 15,
  logistics: 15,
  competition: 10,
  operatingCost: 10,
  growth: 10,
}

// Evidence confidence
export const CONFIDENCE_WEIGHTS = { availability: 0.4, reliability: 0.35, recency: 0.25 }
export const TIER_SCORE: Record<SourceTier, number> = {
  official: 1, // government or company data
  media: 0.75, // reputable media
  pressRelease: 0.5,
  assumption: 0,
}
export const TIER_LABEL: Record<SourceTier, string> = {
  official: 'Government / company',
  media: 'Reputable media',
  pressRelease: 'Press release',
  assumption: 'Assumption',
}
export const RECENCY_FULL_MONTHS = 12 // full credit up to this age
export const RECENCY_ZERO_MONTHS = 36 // no credit from this age

export interface Thresholds {
  // 'verified' = only real, validated sources count. 'demonstration' = simulated evidence counts (labelled as demo).
  confidenceBasis: 'verified' | 'demonstration'
  launchMinScore: number
  launchMinConfidence: number
  maxPaybackMonths: number
  alertWindowDays: number // decisions for existing cities use alerts over this many recent days
}
export const DEFAULT_THRESHOLDS: Thresholds = {
  confidenceBasis: 'demonstration',
  launchMinScore: 80,
  launchMinConfidence: 75,
  maxPaybackMonths: 24,
  alertWindowDays: 14,
}

export const DEFAULT_KPIS: KpiTarget[] = [
  { key: 'onTime', label: 'On-time delivery', direction: 'above', target: 95, critical: 90, format: 'pct' },
  { key: 'cancellation', label: 'Cancellation rate', direction: 'below', target: 3, critical: 5, format: 'pct' },
  { key: 'returnRate', label: 'Return rate', direction: 'below', target: 15, critical: 20, format: 'pct' },
  { key: 'fulfilment', label: 'Order fulfilment', direction: 'above', target: 97, critical: 94, format: 'pct' },
  { key: 'csat', label: 'Customer satisfaction', direction: 'above', target: 4.5, critical: 4.2, format: 'score' },
  { key: 'inventory', label: 'Inventory availability', direction: 'above', target: 95, critical: 90, format: 'pct' },
  { key: 'contribution', label: 'Contribution margin', direction: 'above', target: 0, critical: -5, format: 'pct' },
  { key: 'dashSla', label: '60-min SLA compliance', direction: 'above', target: 95, critical: 85, format: 'pct' },
  { key: 'inventoryAccuracy', label: 'Inventory accuracy', direction: 'above', target: 98, critical: 95, format: 'pct' },
  { key: 'coreSizeAvailability', label: 'Core size availability (S/M/L)', direction: 'above', target: 90, critical: 80, format: 'pct' },
]

export const DEFAULT_SCENARIOS: Record<ScenarioKey, ScenarioPreset> = {
  best: { ordersMult: 1.15, returnRateDelta: -0.02, deliveryCostMult: 0.9, cacMult: 0.85 },
  base: { ordersMult: 1, returnRateDelta: 0, deliveryCostMult: 1, cacMult: 1 },
  worst: { ordersMult: 0.8, returnRateDelta: 0.03, deliveryCostMult: 1.15, cacMult: 1.25 },
}

// Shared cost assumptions (INR). Per-city inputs live in synthetic.ts.
export const COST_ASSUMPTIONS = {
  discountRate: 0.1,
  cogsPct: 0.55,
  packaging: 40,
  tryAtHomeCost: 8, // non-rider cost averaged over all orders
  reverseCost: 120,
  recoveryRate: 0.85,
  cac: 650,
  riderCostPerHour: 150,
}

// Used only to estimate the monthly cost of extra peak-hour riders in alert impact estimates.
export const PEAK_HOURS_PER_DAY = 4

export const ROLES = [
  'Program Manager',
  'City Lead',
  'Ops Manager',
  'Supply Chain Lead',
  'Category Manager',
  'Marketing Lead',
  'CX Lead',
  'Finance Partner',
  'HR Partner',
]
