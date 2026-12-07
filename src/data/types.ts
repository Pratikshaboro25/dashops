// Shared types. Every value in the app belongs to one of three layers:
// "sourced" (public fact with a link), "assumption" (editable setting) or "synthetic" (simulated data).

export type CityId = 'delhi' | 'mumbai' | 'bengaluru' | 'hyderabad' | 'pune' | 'kolkata'

export type Track = 'existing' | 'candidate'
export type Decision = 'Scale' | 'Fix' | 'Launch' | 'Hold'

export type PresenceValue = 'Yes' | 'No evidence' | 'Unknown'
export type VerificationStatus = 'Verified' | 'Reported' | 'Unverified'

export interface Source {
  id: string
  publisher: string
  title: string
  url: string
  reportedDate: string | null // YYYY-MM or YYYY-MM-DD; null when the page didn't show a date
  accessedDate: string // YYYY-MM-DD
}

export interface CityPresence {
  city: CityId
  retail: PresenceValue
  standardDelivery: PresenceValue
  dash60: PresenceValue
  tryAtHome: PresenceValue
  status: VerificationStatus // verification of retail presence
  dashStatus: VerificationStatus // verification of 60-min delivery, tracked separately
  checkedDate: string | null // when this row was last checked against sources
  sourceIds: string[]
  note: string
}

export type ParamKey =
  | 'demand'
  | 'demographics'
  | 'purchasingPower'
  | 'logistics'
  | 'competition'
  | 'operatingCost'
  | 'growth'

export type Weights = Record<ParamKey, number> // percentages, must total 100

export interface ParamDef {
  key: ParamKey
  label: string
  unit: string
  min: number // benchmark range used for normalization
  max: number
  higherIsBetter: boolean
}

export type SourceTier = 'official' | 'media' | 'pressRelease' | 'assumption'

export interface Evidence {
  tier: SourceTier
  date: string | null // date of the underlying data
  url: string | null
  simulated: boolean // true = demo evidence profile, not a real source
}

export interface CityIndicators {
  city: CityId
  values: Record<ParamKey, number>
  evidence: Record<ParamKey, Evidence>
}

export interface DeliveryInputs {
  slaMinutes: number
  processingMin: number
  pickPackMin: number
  riderAllocationMin: number
  bufferMin: number
  requiredRadiusKm: number // area the city team wants to cover
  peakSpeedKmh: number
  offPeakSpeedKmh: number
  handoverMin: number
  peakOrdersPerHour: number
  tryAtHomeShare: number // 0-1 share of orders with try-at-home
  tryAtHomeWaitMin: number
  ridersAtPeak: number
  riderUtilization: number // 0-1 share of a rider's paid time spent on deliveries (rest: waiting, breaks, returning empty)
  packStaff: number
  packsPerStaffHour: number
  riderCostPerHour: number // INR
}

export interface EconomicsInputs {
  dailyOrders: number
  aov: number
  discountRate: number // 0-1
  cogsPct: number // COGS as a share of AOV, 0-1
  packaging: number
  forwardDelivery: number | null // null = use the delivery model's cost per delivery
  tryAtHomeCost: number // non-rider cost per order (trial kit handling, extra items)
  returnRate: number
  exchangeRate: number
  reverseCost: number
  recoveryRate: number // share of returned stock that can be resold
  cac: number
  newCustomersPerMonth: number
  fixedCostsMonthly: number
  launchInvestment: number
  rampMonths: number
}

export interface DailyOps {
  date: string
  city: CityId
  hub: string
  orders: number
  revenue: number // gross sales, INR
  cancelled: number
  fulfilled: number
  onTime: number // orders delivered within promised time
  dashOrders: number
  dashWithinSla: number
  returns: number
  exchanges: number
  csatSum: number
  csatCount: number
  inventoryAvailability: number // 0-1
  inventoryAccuracy: number // 0-1
  tryAtHomeOrders: number
  tryAtHomeConverted: number
  peakOrdersPerHour: number
}

export type SizeKey = 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL'
export type SizeAvailability = Record<CityId, Record<SizeKey, number>>

export type KpiKey =
  | 'onTime'
  | 'cancellation'
  | 'returnRate'
  | 'fulfilment'
  | 'csat'
  | 'inventory'
  | 'contribution'
  | 'dashSla'
  | 'inventoryAccuracy'
  | 'coreSizeAvailability'

export interface KpiTarget {
  key: KpiKey
  label: string
  direction: 'above' | 'below'
  target: number
  critical: number // beyond this value the breach is critical
  format: 'pct' | 'score' | 'inr'
}

export type ActionStatus = 'Open' | 'In progress' | 'Done'
export interface ActionItem {
  id: string
  city: CityId
  kpi: KpiKey
  title: string
  owner: string
  priority: 'P1' | 'P2'
  due: string
  status: ActionStatus
  createdAt: string
  estMonthlyImpact: number | null // estimated ₹/month from closing the gap (− = cost to fix)
}

export interface PlaybookTask {
  id: string
  phase: number // 1-5
  title: string
  owner: string
  startDay: number
  endDay: number
  dependsOn: string[]
  critical: boolean // counts toward launch readiness
  status: 'Not started' | 'In progress' | 'Done' | 'Blocked'
}

export interface Risk {
  id: string
  risk: string
  likelihood: 1 | 2 | 3
  impact: 1 | 2 | 3
  mitigation: string
  owner: string
}

export type ScenarioKey = 'best' | 'base' | 'worst'
export interface ScenarioPreset {
  ordersMult: number
  returnRateDelta: number // added to return rate (percentage points as 0-1)
  deliveryCostMult: number
  cacMult: number
}
