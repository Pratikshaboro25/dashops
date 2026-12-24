// Guardrails for the AI/ML extension (Phase 0). The 67 original tests live in the other files and are untouched.
// Property-based tests use fast-check with a fixed seed so failures reproduce.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { AS_OF, DEFAULT_KPIS, DEFAULT_SCENARIOS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import type { CityId, EconomicsInputs } from '@/data/types'
import { decideCandidate, decideExisting, type DecisionResult } from '@/lib/decisions'
import { blankIndicators, buildModel, syncFromOps, type ModelInput } from '@/lib/model'
import { gateCriteria, newPlaybook, TEMPLATE_TASKS } from '@/lib/playbook'
import { checkValue, parseArtifact, REQUIRED_KEYS, validateArtifact } from '@/ml/artifact'
import { applyMlSignals, ML_EXTENSION_ENABLED, type GuardedDecision, type MlSignal } from '@/ml/guardrails'
import { checkInputs } from '@/ml/monitoring'
import fixtureText from '../../ml/schemas/examples/fixture_artifact.json?raw'
import schemaText from '../../ml/schemas/model_artifact.schema.json?raw'

fc.configureGlobal({ seed: 2026, numRuns: 300 })

const fixture = JSON.parse(fixtureText)
const schema = JSON.parse(schemaText)

const ops = generateOps()
const economics = Object.fromEntries(
  Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, ops)]),
) as Record<CityId, EconomicsInputs>
const input: ModelInput = {
  presence: SEED_PRESENCE, weights: DEFAULT_WEIGHTS, indicators: SEED_INDICATORS, delivery: SEED_DELIVERY,
  economics, scenarios: DEFAULT_SCENARIOS, kpis: DEFAULT_KPIS, thresholds: DEFAULT_THRESHOLDS, ops,
}
const model = buildModel(input, AS_OF)
const cityOf = (m: ReturnType<typeof buildModel>, id: CityId) => m.cities.find((c) => c.id === id)!

// ---------- generators ----------
const okSignal = (pass: boolean, value = 0.5): MlSignal => ({
  modelId: 'test-model', modelVersion: '0.0.1', methodType: 'ml', rule: 'Test rule', value, kind: 'probability', pass, detail: 'test',
})
const arbSignal: fc.Arbitrary<MlSignal> = fc.record({
  modelId: fc.constantFrom('payback-mc', 'demand-forecast', 'anomaly'),
  modelVersion: fc.constantFrom('0.1.0', '1.0.0'),
  methodType: fc.constantFrom('ml', 'statistical-simulation'),
  rule: fc.string({ minLength: 1, maxLength: 20 }),
  value: fc.double({ min: 0, max: 1, noNaN: true }),
  kind: fc.constant('probability'),
  pass: fc.boolean(),
  detail: fc.string({ maxLength: 20 }),
}) as fc.Arbitrary<MlSignal>
/** Valid signals plus garbage: wrong types, NaN, infinities, out-of-range values. */
const arbAnySignal: fc.Arbitrary<unknown> = fc.oneof(
  arbSignal,
  arbSignal.map((s) => ({ ...s, value: Number.NaN })),
  arbSignal.map((s) => ({ ...s, value: Number.POSITIVE_INFINITY })),
  arbSignal.map((s) => ({ ...s, value: 1.5 })),
  arbSignal.map((s) => ({ ...s, kind: 'count', value: -3 })),
  fc.constant(null),
  fc.anything(),
)
const arbCandidateInput = fc.record({
  score: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
  confidence: fc.option(fc.double({ min: 0, max: 100, noNaN: true }), { nil: null }),
  confidenceBasis: fc.constantFrom('verified' as const, 'demonstration' as const),
  contributionPerOrder: fc.double({ min: -2000, max: 2000, noNaN: true }),
  paybackMonth: fc.option(fc.integer({ min: 1, max: 36 }), { nil: null }),
  deliveryFeasible: fc.boolean(),
  deliveryBottleneck: fc.constantFrom(null, 'Rider capacity at peak'),
})
const failed = (d: DecisionResult) => d.checks.filter((c) => !c.pass)

describe('AI/ML extension disabled', () => {
  it('is off by default', () => expect(ML_EXTENSION_ENABLED).toBe(false))

  it('leaves every existing decision unchanged, even with failing model signals', () => {
    const expected: Record<CityId, string> = { delhi: 'Scale', mumbai: 'Fix', bengaluru: 'Fix', hyderabad: 'Launch', pune: 'Hold', kolkata: 'Hold' }
    for (const c of model.cities) {
      expect(c.decision.decision).toBe(expected[c.id])
      const out = applyMlSignals(c.decision, [okSignal(false)])
      expect(out).toBe(c.decision) // same object: nothing applied
    }
  })
})

describe('evidence gate', () => {
  it('missing market evidence always gives Hold, whatever else passes', () => {
    fc.assert(
      fc.property(arbCandidateInput, (i) => {
        const d = decideCandidate({ ...i, confidence: null }, DEFAULT_THRESHOLDS)
        expect(d.decision).toBe('Hold')
        expect(d.reason).toMatch(/evidence/i)
      }),
    )
  })

  it('a city whose evidence is all assumptions is put on Hold by the full model', () => {
    const blank = blankIndicators('hyderabad')
    const indicators = SEED_INDICATORS.map((x) => (x.city === 'hyderabad' ? { ...x, evidence: blank.evidence } : x))
    const hyd = cityOf(buildModel({ ...input, indicators }, AS_OF), 'hyderabad')
    expect(hyd.decision.decision).toBe('Hold')
    expect(hyd.decision.reason).toMatch(/evidence/i)
  })

  it('no model signal can get past a failed evidence check', () => {
    fc.assert(
      fc.property(arbCandidateInput, fc.array(arbAnySignal, { maxLength: 6 }), (i, signals) => {
        const conf = Math.min(i.confidence ?? 0, DEFAULT_THRESHOLDS.launchMinConfidence - 0.01)
        const base = decideCandidate({ ...i, confidence: conf }, DEFAULT_THRESHOLDS)
        const out = applyMlSignals(base, signals, true)
        expect(out.decision).toBe('Hold')
        expect(out.checks[0].rule).toMatch(/evidence confidence/i)
        expect(out.checks[0].pass).toBe(false)
        expect(out.reason).toBe(base.reason)
      }),
    )
  })
})

describe('model signals can only make decisions more cautious', () => {
  it('never turns Hold into Launch and never removes a failed check', () => {
    fc.assert(
      fc.property(arbCandidateInput, fc.array(arbAnySignal, { maxLength: 6 }), (i, signals) => {
        const base = decideCandidate(i, DEFAULT_THRESHOLDS)
        const out = applyMlSignals(base, signals, true)
        if (base.decision === 'Hold') expect(out.decision).toBe('Hold')
        expect(out.checks.slice(0, base.checks.length)).toEqual(base.checks)
        for (const f of failed(base)) expect(failed(out)).toContainEqual(f)
      }),
    )
  })

  it('favourable predictions cannot erase an existing blocking decision', () => {
    fc.assert(
      fc.property(arbCandidateInput, fc.array(arbSignal.map((s) => ({ ...s, pass: true, value: 1 })), { minLength: 1, maxLength: 5 }), (i, good) => {
        const base = decideCandidate(i, DEFAULT_THRESHOLDS)
        const out = applyMlSignals(base, good, true) as GuardedDecision
        expect(out.decision).toBe(base.decision)
        expect(out.reason).toBe(base.reason)
        expect(out.mlChanged).toBe(false)
      }),
    )
  })

  it('a failed model check turns Launch into Hold and keeps the rule-engine reason visible', () => {
    const launch = cityOf(model, 'hyderabad').decision
    expect(launch.decision).toBe('Launch')
    const out = applyMlSignals(launch, [okSignal(false)], true) as GuardedDecision
    expect(out.decision).toBe('Hold')
    expect(out.mlChanged).toBe(true)
    expect(out.reason).toContain(launch.reason)
  })

  it('existing cities: Fix and Hold never change; Scale can only fall to Hold', () => {
    fc.assert(
      fc.property(
        fc.boolean(), fc.double({ min: -1e7, max: 1e7, noNaN: true }), fc.constantFrom('warning' as const, 'critical' as const),
        fc.integer({ min: 0, max: 3 }), fc.array(arbAnySignal, { maxLength: 5 }),
        (hasOps, profit, status, n, signals) => {
          const alerts = Array.from({ length: n }, () => ({ kpi: 'onTime', label: 'On-time', status, value: 0, target: 0, priority: 'P1', dueInHours: 24, causes: [] }))
          const base = decideExisting({ hasOpsData: hasOps, alerts: alerts as never, operatingProfit: hasOps ? profit : null })
          const out = applyMlSignals(base, signals, true)
          if (base.decision === 'Scale') expect(['Scale', 'Hold']).toContain(out.decision)
          else expect(out.decision).toBe(base.decision)
        },
      ),
    )
  })
})

describe('invalid model values are rejected', () => {
  it('NaN, infinity, negative demand and impossible probabilities fail validation', () => {
    expect(checkValue(Number.NaN, 'count')).not.toBeNull()
    expect(checkValue(Number.POSITIVE_INFINITY, 'currency')).not.toBeNull()
    expect(checkValue(Number.NEGATIVE_INFINITY, 'probability')).not.toBeNull()
    expect(checkValue(-1, 'count')).not.toBeNull()
    expect(checkValue(-0.01, 'probability')).not.toBeNull()
    expect(checkValue(1.01, 'probability')).not.toBeNull()
    expect(checkValue('0.5', 'probability')).not.toBeNull()
    expect(checkValue(0, 'count')).toBeNull()
    expect(checkValue(1, 'probability')).toBeNull()
  })

  it('rejected signals are listed and have no effect on the decision', () => {
    const launch = cityOf(model, 'hyderabad').decision
    const bad = [{ ...okSignal(false), value: Number.NaN }, { ...okSignal(false), value: 2 }, { ...okSignal(false), kind: 'count', value: -5 }]
    const out = applyMlSignals(launch, bad, true) as GuardedDecision
    expect(out.decision).toBe('Launch')
    expect(out.mlRejected).toHaveLength(3)
    expect(out.mlConsidered).toHaveLength(0)
  })
})

describe('model artifacts: validation and safe fallback', () => {
  it('the TypeScript required keys match the JSON Schema', () => {
    expect([...REQUIRED_KEYS].sort()).toEqual([...schema.required].sort())
  })
  it('accepts the labelled fixture', () => {
    expect(validateArtifact(fixture, AS_OF).ok).toBe(true)
  })
  const reasonOf = (r: ReturnType<typeof validateArtifact>) => (r.ok ? 'ok' : r.reason)
  it('missing, corrupted, stale, future-dated and unpromoted artifacts fall back with a label', () => {
    expect(reasonOf(parseArtifact(null, AS_OF))).toBe('missing')
    expect(reasonOf(parseArtifact('', AS_OF))).toBe('missing')
    expect(reasonOf(parseArtifact('{"schema_version": "1.0", ', AS_OF))).toBe('corrupted')
    expect(reasonOf(validateArtifact({ ...fixture, valid_until: '2026-01-01' }, AS_OF))).toBe('stale')
    expect(reasonOf(validateArtifact({ ...fixture, created_at: '2027-03-01T00:00:00Z' }, AS_OF))).toBe('future-dated')
    expect(reasonOf(validateArtifact({ ...fixture, status: 'candidate' }, AS_OF))).toBe('not-promoted')
    expect(reasonOf(validateArtifact({ ...fixture, status: 'rejected' }, AS_OF))).toBe('not-promoted')
    const r = parseArtifact('not json', AS_OF)
    expect(!r.ok && r.label).toMatch(/using typed inputs/)
  })
  it('invalid predictions are rejected', () => {
    const withPred = (p: object, kind = 'count') => ({ ...fixture, output: { kind, unit: 'x' }, predictions: [{ key: 'k', ...p }] })
    expect(reasonOf(validateArtifact(withPred({ value: Number.NaN }), AS_OF))).toBe('invalid')
    expect(reasonOf(validateArtifact(withPred({ value: Number.POSITIVE_INFINITY }), AS_OF))).toBe('invalid')
    expect(reasonOf(validateArtifact(withPred({ value: -4 }), AS_OF))).toBe('invalid')
    expect(reasonOf(validateArtifact(withPred({ value: 1.2 }, 'probability'), AS_OF))).toBe('invalid')
    expect(reasonOf(validateArtifact(withPred({ value: 5, lower: 6, upper: 9 }), AS_OF))).toBe('invalid')
  })
  it('removing any required key, or giving it a value of the wrong type, is never accepted', () => {
    const wrongType = (v: unknown) =>
      fc.anything().filter((j) => (typeof v === 'string' ? typeof j !== 'string' : typeof v === 'number' ? !Number.isInteger(j) : Array.isArray(v) ? !Array.isArray(j) : typeof j !== 'object' || j === null || Array.isArray(j)))
    fc.assert(
      fc.property(fc.constantFrom(...REQUIRED_KEYS).chain((key) => fc.tuple(fc.constant(key), wrongType(fixture[key]))), ([key, junk]) => {
        const removed = { ...fixture } as Record<string, unknown>
        delete removed[key]
        expect(validateArtifact(removed, AS_OF).ok).toBe(false)
        expect(validateArtifact({ ...fixture, [key]: junk }, AS_OF).ok).toBe(false)
      }),
    )
  })
})

describe('Launch keeps its meaning and the day-15 gate stays mandatory', () => {
  it('every Launch result says eligibility for validation and the go/no-go gate, never market entry', () => {
    fc.assert(
      fc.property(arbCandidateInput, fc.array(arbSignal, { maxLength: 3 }), (i, signals) => {
        const out = applyMlSignals(decideCandidate(i, DEFAULT_THRESHOLDS), signals, true)
        if (out.decision === 'Launch') {
          expect(out.reason).toMatch(/eligible for launch validation/i)
          expect(out.reason).toMatch(/go\/no-go/i)
        }
      }),
    )
  })
  it('the playbook has a critical day-15 go/no-go task that every phase-2 task depends on, directly or not', () => {
    const gate = TEMPLATE_TASKS.find((t) => /go\/no-go/i.test(t.title))!
    expect(gate).toBeDefined()
    expect(gate.critical).toBe(true)
    expect(gate.endDay).toBe(15)
    const byId = new Map(TEMPLATE_TASKS.map((t) => [t.id, t]))
    const reaches = (id: string, seen = new Set<string>()): boolean => {
      if (id === gate.id) return true
      if (seen.has(id)) return false
      seen.add(id)
      return byId.get(id)!.dependsOn.some((d) => reaches(d, seen))
    }
    for (const t of TEMPLATE_TASKS.filter((x) => x.phase >= 2)) expect(reaches(t.id)).toBe(true)
  })
  it('the gate fails for a Launch city until validation is done, and model signals cannot change that', () => {
    const hyd = cityOf(model, 'hyderabad')
    const criteria = gateCriteria(hyd, newPlaybook(AS_OF), DEFAULT_THRESHOLDS)
    expect(criteria.find((c) => c.label === 'Market validation tasks complete')!.pass).toBe(false)
    expect(criteria.find((c) => /Verified evidence/.test(c.label))!.pass).toBe(false) // demo evidence is 0% verified
    applyMlSignals(hyd.decision, [okSignal(true, 1)], true)
    expect(gateCriteria(hyd, newPlaybook(AS_OF), DEFAULT_THRESHOLDS)).toEqual(criteria)
  })
})

describe('inference input monitoring', () => {
  const stats = fixture.feature_stats
  it('flags missing, invalid and out-of-range inputs', () => {
    expect(checkInputs({ hour_of_week: 10, orders_last_week_same_hour: 50 }, stats).ok).toBe(true)
    const r = checkInputs({ hour_of_week: Number.NaN }, stats)
    expect(r.ok).toBe(false)
    expect(r.invalid).toEqual(['hour_of_week'])
    expect(r.missing).toEqual(['orders_last_week_same_hour'])
    const o = checkInputs({ hour_of_week: 200, orders_last_week_same_hour: 5 }, stats)
    expect(o.ok).toBe(true)
    expect(o.outOfRange).toEqual(['hour_of_week'])
  })
})
