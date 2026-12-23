// Model artifact validation with safe fallback. The JSON Schema in ml/schemas/model_artifact.schema.json is the
// contract; this file enforces it at runtime, plus checks a schema can't express (staleness, finite numbers).
// Any problem returns a labelled fallback, never a thrown error, so the app keeps working on its typed inputs.
import { DATA_LABELS, METHOD_TYPES, type DataLabel, type MethodType } from './taxonomy'

export const ARTIFACT_SCHEMA_VERSION = '1.0'
export const OUTPUT_KINDS = ['probability', 'count', 'rate', 'currency', 'minutes'] as const
export type OutputKind = (typeof OUTPUT_KINDS)[number]
export const ARTIFACT_STATUSES = ['candidate', 'promoted', 'rejected'] as const
export type ArtifactStatus = (typeof ARTIFACT_STATUSES)[number]

export interface Prediction {
  key: string
  value: number
  lower?: number
  upper?: number
}

export interface FeatureStat {
  name: string
  min: number
  max: number
  required: boolean
}

export interface ModelArtifact {
  schema_version: string
  model_id: string
  model_version: string
  method_type: MethodType
  status: ArtifactStatus
  created_at: string
  valid_until: string
  training_data: { dataset_id: string; data_label: DataLabel; sha256: string }[]
  code_commit: string
  random_seed: number
  model_card: string
  evaluation_report: string
  output: { kind: OutputKind; unit: string }
  feature_stats?: FeatureStat[]
  predictions?: Prediction[]
}

/** Top-level keys the JSON Schema marks as required. Kept in sync by a test that reads the schema file. */
export const REQUIRED_KEYS = [
  'schema_version', 'model_id', 'model_version', 'method_type', 'status', 'created_at', 'valid_until',
  'training_data', 'code_commit', 'random_seed', 'model_card', 'evaluation_report', 'output',
] as const

export type FallbackReason = 'missing' | 'corrupted' | 'invalid' | 'stale' | 'not-promoted' | 'future-dated'

export type ArtifactResult =
  | { ok: true; artifact: ModelArtifact }
  | { ok: false; reason: FallbackReason; detail: string; label: string }

const FALLBACK_LABEL: Record<FallbackReason, string> = {
  missing: 'Model unavailable: using typed inputs',
  corrupted: 'Model file unreadable: using typed inputs',
  invalid: 'Model file failed validation: using typed inputs',
  stale: 'Model expired: using typed inputs',
  'not-promoted': 'Model not promoted: using typed inputs',
  'future-dated': 'Model date is in the future: using typed inputs',
}

const fail = (reason: FallbackReason, detail: string): ArtifactResult => ({ ok: false, reason, detail, label: FALLBACK_LABEL[reason] })

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/
const SEMVER = /^\d+\.\d+\.\d+$/
const SHA256 = /^[a-f0-9]{64}$/

/** Rejects NaN, ±Infinity and values impossible for the output kind (negative demand, probability outside 0–1). */
export function checkValue(value: unknown, kind: OutputKind): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'not a finite number'
  if (kind === 'probability' || kind === 'rate') {
    if (value < 0 || value > 1) return `${kind} outside 0–1`
  } else if (kind === 'count' || kind === 'minutes') {
    if (value < 0) return `negative ${kind}`
  }
  return null
}

/** Validates already-parsed JSON. asOf = the app's fixed date (YYYY-MM-DD). */
export function validateArtifact(raw: unknown, asOf: string): ArtifactResult {
  if (raw === undefined || raw === null) return fail('missing', 'No artifact')
  if (!isObj(raw)) return fail('invalid', 'Artifact is not an object')
  const missingKeys = REQUIRED_KEYS.filter((k) => !(k in raw))
  if (missingKeys.length) return fail('invalid', `Missing keys: ${missingKeys.join(', ')}`)
  const a = raw as Record<string, unknown>
  if (a.schema_version !== ARTIFACT_SCHEMA_VERSION) return fail('invalid', `Unsupported schema_version ${String(a.schema_version)}`)
  if (!isStr(a.model_id) || !/^[a-z0-9-]+$/.test(a.model_id)) return fail('invalid', 'Bad model_id')
  if (!isStr(a.model_version) || !SEMVER.test(a.model_version)) return fail('invalid', 'model_version must be MAJOR.MINOR.PATCH')
  if (!METHOD_TYPES.includes(a.method_type as MethodType)) return fail('invalid', 'Unknown method_type')
  if (!ARTIFACT_STATUSES.includes(a.status as ArtifactStatus)) return fail('invalid', 'Unknown status')
  if (!isStr(a.created_at) || !ISO_DATE.test(a.created_at) || Number.isNaN(Date.parse(a.created_at))) return fail('invalid', 'Bad created_at')
  if (!isStr(a.valid_until) || !ISO_DATE.test(a.valid_until) || Number.isNaN(Date.parse(a.valid_until))) return fail('invalid', 'Bad valid_until')
  if (!Array.isArray(a.training_data) || a.training_data.length === 0) return fail('invalid', 'training_data must list at least one dataset')
  for (const d of a.training_data) {
    if (!isObj(d) || !isStr(d.dataset_id) || !DATA_LABELS.includes(d.data_label as DataLabel) || !isStr(d.sha256) || !SHA256.test(d.sha256))
      return fail('invalid', 'Bad training_data entry')
  }
  if (!isStr(a.code_commit) || !Number.isInteger(a.random_seed)) return fail('invalid', 'Bad code_commit or random_seed')
  if (!isStr(a.model_card) || !isStr(a.evaluation_report)) return fail('invalid', 'Model card and evaluation report are required')
  if (!isObj(a.output) || !OUTPUT_KINDS.includes(a.output.kind as OutputKind) || !isStr(a.output.unit)) return fail('invalid', 'Bad output')
  const kind = a.output.kind as OutputKind

  if (a.feature_stats !== undefined) {
    if (!Array.isArray(a.feature_stats)) return fail('invalid', 'feature_stats must be a list')
    for (const f of a.feature_stats) {
      if (!isObj(f) || !isStr(f.name) || typeof f.required !== 'boolean' || checkValue(f.min, 'currency') || checkValue(f.max, 'currency') || (f.min as number) > (f.max as number))
        return fail('invalid', 'Bad feature_stats entry')
    }
  }
  if (a.predictions !== undefined) {
    if (!Array.isArray(a.predictions)) return fail('invalid', 'predictions must be a list')
    for (const p of a.predictions) {
      if (!isObj(p) || !isStr(p.key)) return fail('invalid', 'Bad prediction entry')
      for (const field of ['value', 'lower', 'upper'] as const) {
        if (field !== 'value' && p[field] === undefined) continue
        const problem = checkValue(p[field], kind)
        if (problem) return fail('invalid', `Prediction ${p.key} ${field}: ${problem}`)
      }
      if (p.lower !== undefined && p.upper !== undefined && ((p.lower as number) > (p.value as number) || (p.value as number) > (p.upper as number)))
        return fail('invalid', `Prediction ${p.key}: interval does not contain the value`)
    }
  }

  const now = Date.parse(asOf)
  if (Date.parse(a.created_at) > now + 864e5) return fail('future-dated', `Created ${a.created_at}, after ${asOf}`)
  if (Date.parse(a.valid_until) < now) return fail('stale', `Valid until ${a.valid_until}, before ${asOf}`)
  if (a.status !== 'promoted') return fail('not-promoted', `Status is ${String(a.status)}`)
  return { ok: true, artifact: raw as unknown as ModelArtifact }
}

/** Parses JSON text safely. Corrupted text gives a labelled fallback instead of an exception. */
export function parseArtifact(text: string | null | undefined, asOf: string): ArtifactResult {
  if (text === null || text === undefined || text.trim() === '') return fail('missing', 'No artifact file')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return fail('corrupted', 'File is not valid JSON')
  }
  return validateArtifact(parsed, asOf)
}
