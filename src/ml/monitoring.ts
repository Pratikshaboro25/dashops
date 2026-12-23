// Lightweight input monitoring for in-browser inference. This checks each request against the ranges seen in
// training data; it is not production drift monitoring, which would need real production traffic.
import type { FeatureStat } from './artifact'

export interface InputCheck {
  missing: string[] // required features with no value
  invalid: string[] // present but NaN or infinite
  outOfRange: string[] // finite but outside the training min–max
  ok: boolean // false when anything required is missing or invalid; out-of-range only warns
}

export function checkInputs(features: Record<string, unknown>, stats: FeatureStat[]): InputCheck {
  const missing: string[] = []
  const invalid: string[] = []
  const outOfRange: string[] = []
  for (const s of stats) {
    const v = features[s.name]
    if (v === undefined || v === null) {
      if (s.required) missing.push(s.name)
      continue
    }
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      invalid.push(s.name)
      continue
    }
    if (v < s.min || v > s.max) outOfRange.push(s.name)
  }
  return { missing, invalid, outOfRange, ok: missing.length === 0 && invalid.length === 0 }
}

export interface MonitorEvent {
  at: string
  modelId: string
  modelVersion: string
  kind: 'inference' | 'inference-failure' | 'fallback' | 'out-of-distribution' | 'missing-feature'
  detail: string
}

/** In-memory event log for the session. Nothing is sent anywhere. */
export class InferenceMonitor {
  private events: MonitorEvent[] = []
  private readonly limit: number
  constructor(limit = 500) {
    this.limit = limit
  }
  record(e: MonitorEvent) {
    this.events.push(e)
    if (this.events.length > this.limit) this.events.shift()
  }
  summary() {
    const count = (k: MonitorEvent['kind']) => this.events.filter((e) => e.kind === k).length
    return {
      inferences: count('inference'),
      failures: count('inference-failure'),
      fallbacks: count('fallback'),
      outOfDistribution: count('out-of-distribution'),
      missingFeatures: count('missing-feature'),
      versions: [...new Set(this.events.map((e) => `${e.modelId}@${e.modelVersion}`))],
    }
  }
}
