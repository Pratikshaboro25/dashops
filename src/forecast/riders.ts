// Rider-capacity simulation: public proxy demand shape fed through the existing delivery feasibility formula.
// UCI Online Retail II is UK giftware e-commerce from 2009–2011, not Indian quick-commerce delivery data.
import type { DeliveryInputs } from '@/data/types'
import { deliveryFeasibility } from '@/lib/delivery'

export interface StaffingPlanResult {
  plan: string
  plannedRiderHours: number
  neededRiderHours: number
  shortfallHours: number // hours with fewer riders than needed
  shortfallRiderHours: number
  excessRiderHours: number
  cost: number // planned rider-hours × rider cost per hour
  serviceLevel: number // share of operating hours fully covered
  peakCoverage: number // share of the busiest 10% of hours fully covered
}

export interface StaffingInput {
  days: string[]
  hours: number[] // operating hours (pre-test hour profile > 0)
  share: Record<number, number> // pre-test share of daily orders by hour
  actualHourly: Record<string, number> // `${day}|${hour}` → realised orders (UCI)
  scale: number // city typed peak orders/hour ÷ highest pre-test hourly orders
}

const ridersFor = (d: DeliveryInputs, ordersPerHour: number) => (ordersPerHour <= 0 ? 0 : deliveryFeasibility({ ...d, peakOrdersPerHour: ordersPerHour }).ridersNeeded)

/** dailyPlan: orders/day forecast per test day for one plan; null = the fixed plan (typed peak every hour). */
export function simulateStaffing(delivery: DeliveryInputs, input: StaffingInput, plans: { name: string; daily: Record<string, number> | null }[]): StaffingPlanResult[] {
  const slots: { day: string; hour: number; need: number }[] = []
  for (const day of input.days)
    for (const hour of input.hours) slots.push({ day, hour, need: ridersFor(delivery, (input.actualHourly[`${day}|${hour}`] ?? 0) * input.scale) })
  const sortedNeeds = slots.map((s) => s.need).sort((a, b) => a - b)
  const peakNeed = sortedNeeds[Math.floor(0.9 * sortedNeeds.length)]
  const fixed = ridersFor(delivery, delivery.peakOrdersPerHour)
  return plans.map(({ name, daily }) => {
    let planned = 0, needed = 0, shortH = 0, shortRH = 0, excessRH = 0, covered = 0, peakN = 0, peakCov = 0
    for (const s of slots) {
      const p = daily === null ? fixed : ridersFor(delivery, (daily[s.day] ?? 0) * (input.share[s.hour] ?? 0) * input.scale)
      planned += p
      needed += s.need
      if (p < s.need) {
        shortH++
        shortRH += s.need - p
      } else covered++
      excessRH += Math.max(0, p - s.need)
      if (s.need >= peakNeed && s.need > 0) {
        peakN++
        if (p >= s.need) peakCov++
      }
    }
    return {
      plan: name, plannedRiderHours: planned, neededRiderHours: needed, shortfallHours: shortH, shortfallRiderHours: shortRH,
      excessRiderHours: excessRH, cost: planned * delivery.riderCostPerHour, serviceLevel: covered / slots.length, peakCoverage: peakN ? peakCov / peakN : 1,
    }
  })
}
