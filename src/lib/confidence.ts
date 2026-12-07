// Evidence confidence: how far the opportunity score can be trusted.
import {
  CONFIDENCE_WEIGHTS,
  PARAMS,
  RECENCY_FULL_MONTHS,
  RECENCY_ZERO_MONTHS,
  TIER_SCORE,
} from '@/data/assumptions'
import type { Evidence, ParamKey, Weights } from '@/data/types'

/** Accepts YYYY, YYYY-MM or YYYY-MM-DD. A bare year is treated as mid-year. */
export function parseLooseDate(s: string): Date | null {
  const m = s.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/)
  if (!m) return null
  const year = Number(m[1])
  const month = m[2] ? Number(m[2]) - 1 : 6
  const day = m[3] ? Number(m[3]) : 1
  return new Date(Date.UTC(year, month, day))
}

export function monthsBetween(from: string, asOf: string): number | null {
  const a = parseLooseDate(from)
  const b = parseLooseDate(asOf)
  if (!a || !b) return null
  return (b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24 * 30.44)
}

/** Full credit up to 12 months old, falling linearly to zero at 36 months. */
export function recencyScore(ageMonths: number | null): number {
  if (ageMonths === null) return 0
  if (ageMonths <= RECENCY_FULL_MONTHS) return 1
  if (ageMonths >= RECENCY_ZERO_MONTHS) return 0
  return 1 - (ageMonths - RECENCY_FULL_MONTHS) / (RECENCY_ZERO_MONTHS - RECENCY_FULL_MONTHS)
}

export type EvidenceStatus = 'verified' | 'simulated' | 'assumption' | 'invalid-url' | 'invalid-date'

export const STATUS_LABEL: Record<EvidenceStatus, string> = {
  verified: 'Verified source',
  simulated: 'Simulated',
  assumption: 'Assumption',
  'invalid-url': 'Invalid link',
  'invalid-date': 'Invalid date',
}

/** A usable public link: http(s) with a real host name. */
export function isValidSourceUrl(url: string | null): boolean {
  if (!url) return false
  try {
    const u = new URL(url)
    return (u.protocol === 'https:' || u.protocol === 'http:') && /\.[a-z]{2,}$/i.test(u.hostname)
  } catch {
    return false
  }
}

/** A data date must parse, and can't be in the future or implausibly old. */
export function isValidEvidenceDate(date: string | null, asOf: string): boolean {
  if (!date) return false
  const d = parseLooseDate(date)
  const now = parseLooseDate(asOf)
  if (!d || !now) return false
  return d.getTime() <= now.getTime() && d.getUTCFullYear() >= 1990
}

/**
 * Evidence counts as verified only if it is not demo data, names a real source type,
 * has a valid link and a valid date. Checked in that order.
 */
export function evidenceStatus(e: Evidence, asOf: string): EvidenceStatus {
  if (e.tier === 'assumption') return 'assumption'
  if (e.simulated) return 'simulated'
  if (!isValidSourceUrl(e.url)) return 'invalid-url'
  if (!isValidEvidenceDate(e.date, asOf)) return 'invalid-date'
  return 'verified'
}

export type ConfidenceBasis = 'verified' | 'demonstration'

export interface ParamEvidenceScore {
  key: ParamKey
  label: string
  status: EvidenceStatus
  availability: number
  reliability: number
  recency: number
  gap: string | null
}

export interface ConfidenceResult {
  basis: ConfidenceBasis
  confidence: number // 0-100
  availability: number // 0-1, weighted
  reliability: number
  recency: number
  verifiedShare: number // share of score weight backed by verified sources, 0-1
  params: ParamEvidenceScore[]
  gaps: string[]
}

/**
 * Each parameter's evidence is weighted by that parameter's importance in the score.
 * basis 'verified': only verified sources earn credit; simulated, invalid or assumed evidence scores 0.
 * basis 'demonstration': simulated evidence is scored as if it were real, to show how the method works.
 */
export function evidenceConfidence(
  evidence: Record<ParamKey, Evidence>,
  weights: Weights,
  asOf: string,
  basis: ConfidenceBasis = 'verified',
): ConfidenceResult {
  const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1
  const params = PARAMS.map((def) => {
    const e = evidence[def.key]
    const status = evidenceStatus(e, asOf)
    const counts = basis === 'verified' ? status === 'verified' : e.tier !== 'assumption'
    const recency = counts && e.date ? recencyScore(monthsBetween(e.date, asOf)) : 0
    let gap: string | null = null
    if (status === 'assumption') gap = `${def.label}: no source, assumption only`
    else if (status === 'simulated') gap = `${def.label}: simulated evidence, add a real source`
    else if (status === 'invalid-url') gap = `${def.label}: source link missing or invalid`
    else if (status === 'invalid-date') gap = `${def.label}: data date missing, invalid or in the future`
    else if (recency < 0.5) gap = `${def.label}: data is old, find a recent source`
    else if (e.tier === 'pressRelease') gap = `${def.label}: only a press release, find an independent source`
    return {
      key: def.key,
      label: def.label,
      status,
      availability: counts ? 1 : 0,
      reliability: counts ? TIER_SCORE[e.tier] : 0,
      recency,
      gap,
    }
  })
  const wavg = (pick: (p: ParamEvidenceScore) => number) =>
    params.reduce((a, p) => a + pick(p) * weights[p.key], 0) / total
  const availability = wavg((p) => p.availability)
  const reliability = wavg((p) => p.reliability)
  const recency = wavg((p) => p.recency)
  const confidence =
    100 *
    (CONFIDENCE_WEIGHTS.availability * availability +
      CONFIDENCE_WEIGHTS.reliability * reliability +
      CONFIDENCE_WEIGHTS.recency * recency)
  return {
    basis,
    confidence,
    availability,
    reliability,
    recency,
    verifiedShare: wavg((p) => (p.status === 'verified' ? 1 : 0)),
    params,
    gaps: params.filter((p) => p.gap && weights[p.key] > 0).map((p) => p.gap!),
  }
}
