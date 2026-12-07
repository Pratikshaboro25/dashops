// 60-minute delivery feasibility model.
import type { DeliveryInputs } from '@/data/types'

export interface DeliveryCheck {
  label: string
  pass: boolean
  detail: string
}

export interface DeliveryResult {
  stagesTotal: number // all stages incl. last-mile budget; equals the SLA when the budget is positive
  lastMileBudgetMin: number
  radiusPeakKm: number
  radiusOffPeakKm: number
  avgDistanceKm: number
  roundTripPeakMin: number
  roundTripBlendedMin: number
  ridersNeeded: number
  packCapacityPerHour: number
  maxPeakOrdersSupported: number
  costPerDelivery: number
  checks: DeliveryCheck[]
  feasible: boolean
  bottleneck: string | null
}

const round1 = (n: number) => Math.round(n * 10) / 10

export function deliveryFeasibility(d: DeliveryInputs): DeliveryResult {
  const fixedStages = d.processingMin + d.pickPackMin + d.riderAllocationMin + d.bufferMin
  const lastMileBudgetMin = d.slaMinutes - fixedStages
  const budget = Math.max(0, lastMileBudgetMin)
  const speedsValid = d.peakSpeedKmh > 0 && d.offPeakSpeedKmh > 0
  const peak = Math.max(d.peakSpeedKmh, 0.0001)
  const blended = Math.max((d.peakSpeedKmh + d.offPeakSpeedKmh) / 2, 0.0001)

  const radiusPeakKm = (budget / 60) * Math.max(0, d.peakSpeedKmh)
  const radiusOffPeakKm = (budget / 60) * Math.max(0, d.offPeakSpeedKmh)

  // With demand spread evenly over a circle, the average distance from the centre is 2/3 of the radius.
  const avgDistanceKm = (2 / 3) * d.requiredRadiusKm
  const tryAtHomeMin = d.tryAtHomeShare * d.tryAtHomeWaitMin
  const roundTrip = (speed: number) => 2 * (avgDistanceKm / speed) * 60 + d.handoverMin + tryAtHomeMin
  const roundTripPeakMin = roundTrip(peak)
  const roundTripBlendedMin = roundTrip(blended)

  // Riders are productive only part of the time they are paid for (waiting for orders, breaks, positioning).
  // Utilization u scales both the riders needed and the cost: each delivery carries 1/u of its own trip time.
  const utilizationValid = d.riderUtilization > 0 && d.riderUtilization <= 1
  const u = Math.min(1, Math.max(d.riderUtilization, 0.01))
  const ridersNeeded = Math.ceil((d.peakOrdersPerHour * roundTripPeakMin) / 60 / u)
  const packCapacityPerHour = d.packStaff * d.packsPerStaffHour
  const riderCapacityPerHour = roundTripPeakMin > 0 ? (d.ridersAtPeak * u * 60) / roundTripPeakMin : 0
  const maxPeakOrdersSupported = Math.floor(Math.min(riderCapacityPerHour, packCapacityPerHour))

  // Cost uses the blended (peak/off-peak average) speed, since orders arrive across the whole day.
  const costPerDelivery = (d.riderCostPerHour * roundTripBlendedMin) / 60 / u

  const checks: DeliveryCheck[] = [
    {
      label: 'Time budget',
      pass: lastMileBudgetMin > 0 && speedsValid && utilizationValid,
      detail: !speedsValid
        ? 'Rider speeds must be above 0'
        : !utilizationValid
          ? 'Rider utilization must be between 1% and 100%'
        : `${round1(lastMileBudgetMin)} min left for last mile after processing, packing, allocation and buffer`,
    },
    {
      label: 'Service radius at peak',
      pass: radiusPeakKm >= d.requiredRadiusKm,
      detail: `Riders can reach ${round1(radiusPeakKm)} km at peak; target area is ${d.requiredRadiusKm} km`,
    },
    {
      label: 'Rider capacity at peak',
      pass: d.ridersAtPeak >= ridersNeeded,
      detail: `Need ${ridersNeeded} riders for ${d.peakOrdersPerHour} orders/hour at ${Math.round(u * 100)}% utilization; ${d.ridersAtPeak} available`,
    },
    {
      label: 'Pick-pack capacity',
      pass: packCapacityPerHour >= d.peakOrdersPerHour,
      detail: `Can pack ${packCapacityPerHour} orders/hour against ${d.peakOrdersPerHour} at peak`,
    },
  ]
  const failed = checks.find((c) => !c.pass)
  return {
    stagesTotal: fixedStages + budget,
    lastMileBudgetMin,
    radiusPeakKm,
    radiusOffPeakKm,
    avgDistanceKm,
    roundTripPeakMin,
    roundTripBlendedMin,
    ridersNeeded,
    packCapacityPerHour,
    maxPeakOrdersSupported,
    costPerDelivery,
    checks,
    feasible: !failed,
    bottleneck: failed ? failed.label : null,
  }
}
