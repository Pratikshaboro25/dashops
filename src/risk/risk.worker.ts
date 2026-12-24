// Runs the simulation off the main thread so sliders stay responsive (about 40 ms per city for 10,000 draws).
import { buildRiskReport, type CityRiskInput } from './report'
import type { RiskConfig } from './assumptions'

export interface RiskRequest {
  id: number
  config: RiskConfig
  cities: CityRiskInput[]
  targetMonths: number
}

self.onmessage = (e: MessageEvent<RiskRequest>) => {
  const { id, config, cities, targetMonths } = e.data
  try {
    self.postMessage({ id, report: buildRiskReport(config, cities, targetMonths) })
  } catch (err) {
    self.postMessage({ id, report: { ok: false, problems: [err instanceof Error ? err.message : 'Simulation failed'] } })
  }
}
