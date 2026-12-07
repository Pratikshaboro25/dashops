// App state, saved in the browser (localStorage). "Reset" restores the seed data.
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import {
  AS_OF,
  DEFAULT_KPIS,
  DEFAULT_SCENARIOS,
  DEFAULT_THRESHOLDS,
  DEFAULT_WEIGHTS,
  type Thresholds,
} from '@/data/assumptions'
import { SEED_PRESENCE } from '@/data/sourced'
import { SEED_DELIVERY, SEED_ECONOMICS, SEED_INDICATORS, generateOps } from '@/data/synthetic'
import { blankIndicators, syncFromOps } from '@/lib/model'
import { patchPlaybook, type PlaybookMap } from '@/lib/playbook'
import type {
  ActionItem,
  CityId,
  CityIndicators,
  CityPresence,
  DeliveryInputs,
  EconomicsInputs,
  KpiTarget,
  PlaybookTask,
  Risk,
  ScenarioKey,
  ScenarioPreset,
  Weights,
} from '@/data/types'

// Operations data is generated, not stored: it is deterministic and too large for localStorage.
export const OPS = generateOps()

const seedEconomics = () =>
  Object.fromEntries(
    Object.entries(SEED_ECONOMICS).map(([c, e]) => [c, syncFromOps(c as CityId, e, OPS)]),
  ) as Record<CityId, EconomicsInputs>

export interface OpsFilter {
  city: CityId | 'all'
  days: number
  hub: string | 'all'
}

interface State {
  presence: CityPresence[]
  weights: Weights
  indicators: CityIndicators[]
  delivery: Record<CityId, DeliveryInputs>
  economics: Record<CityId, EconomicsInputs>
  scenarios: Record<ScenarioKey, ScenarioPreset>
  kpis: KpiTarget[]
  thresholds: Thresholds
  actions: ActionItem[]
  playbooks: PlaybookMap // one playbook per candidate city, created on first edit
  opsFilter: OpsFilter
}

interface Actions {
  setPresence: (city: CityId, patch: Partial<CityPresence>) => void
  setWeight: (key: keyof Weights, value: number) => void
  setWeights: (w: Weights) => void
  setIndicator: (city: CityId, patch: Partial<Pick<CityIndicators, 'values' | 'evidence'>>) => void
  setDelivery: (city: CityId, patch: Partial<DeliveryInputs>) => void
  setEconomics: (city: CityId, patch: Partial<EconomicsInputs>) => void
  resyncEconomics: (city: CityId) => void
  setScenario: (key: ScenarioKey, patch: Partial<ScenarioPreset>) => void
  setKpi: (key: KpiTarget['key'], patch: Partial<KpiTarget>) => void
  setThresholds: (patch: Partial<Thresholds>) => void
  addAction: (a: ActionItem) => void
  updateAction: (id: string, patch: Partial<ActionItem>) => void
  removeAction: (id: string) => void
  updateTask: (city: CityId, id: string, patch: Partial<PlaybookTask>) => void
  updateRisk: (city: CityId, id: string, patch: Partial<Risk>) => void
  addRisk: (city: CityId, r: Risk) => void
  removeRisk: (city: CityId, id: string) => void
  setPlaybookStart: (city: CityId, d: string) => void
  setOpsFilter: (patch: Partial<OpsFilter>) => void
  resetAll: () => void
}

const initial = (): State => ({
  presence: SEED_PRESENCE,
  weights: DEFAULT_WEIGHTS,
  indicators: SEED_INDICATORS,
  delivery: SEED_DELIVERY,
  economics: seedEconomics(),
  scenarios: DEFAULT_SCENARIOS,
  kpis: DEFAULT_KPIS,
  thresholds: DEFAULT_THRESHOLDS,
  actions: [],
  playbooks: {},
  opsFilter: { city: 'all', days: DEFAULT_THRESHOLDS.alertWindowDays, hub: 'all' },
})

const mapCity = <T extends { city: CityId }>(list: T[], city: CityId, f: (x: T) => T) =>
  list.map((x) => (x.city === city ? f(x) : x))

export const useStore = create<State & Actions>()(
  persist(
    (set) => ({
      ...initial(),
      setPresence: (city, patch) => set((s) => ({ presence: mapCity(s.presence, city, (p) => ({ ...p, ...patch })) })),
      setWeight: (key, value) => set((s) => ({ weights: { ...s.weights, [key]: value } })),
      setWeights: (w) => set({ weights: w }),
      setIndicator: (city, patch) =>
        set((s) => {
          const list = s.indicators.some((i) => i.city === city) ? s.indicators : [...s.indicators, blankIndicators(city)]
          return {
            indicators: mapCity(list, city, (i) => ({
              ...i,
              values: { ...i.values, ...patch.values },
              evidence: { ...i.evidence, ...patch.evidence },
            })),
          }
        }),
      setDelivery: (city, patch) => set((s) => ({ delivery: { ...s.delivery, [city]: { ...s.delivery[city], ...patch } } })),
      setEconomics: (city, patch) => set((s) => ({ economics: { ...s.economics, [city]: { ...s.economics[city], ...patch } } })),
      resyncEconomics: (city) => set((s) => ({ economics: { ...s.economics, [city]: syncFromOps(city, s.economics[city], OPS) } })),
      setScenario: (key, patch) => set((s) => ({ scenarios: { ...s.scenarios, [key]: { ...s.scenarios[key], ...patch } } })),
      setKpi: (key, patch) => set((s) => ({ kpis: s.kpis.map((k) => (k.key === key ? { ...k, ...patch } : k)) })),
      setThresholds: (patch) => set((s) => ({ thresholds: { ...s.thresholds, ...patch } })),
      addAction: (a) => set((s) => ({ actions: [a, ...s.actions] })),
      updateAction: (id, patch) => set((s) => ({ actions: s.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
      removeAction: (id) => set((s) => ({ actions: s.actions.filter((a) => a.id !== id) })),
      updateTask: (city, id, patch) =>
        set((s) => ({ playbooks: patchPlaybook(s.playbooks, city, AS_OF, (p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })) })),
      updateRisk: (city, id, patch) =>
        set((s) => ({ playbooks: patchPlaybook(s.playbooks, city, AS_OF, (p) => ({ ...p, risks: p.risks.map((r) => (r.id === id ? { ...r, ...patch } : r)) })) })),
      addRisk: (city, r) => set((s) => ({ playbooks: patchPlaybook(s.playbooks, city, AS_OF, (p) => ({ ...p, risks: [...p.risks, r] })) })),
      removeRisk: (city, id) =>
        set((s) => ({ playbooks: patchPlaybook(s.playbooks, city, AS_OF, (p) => ({ ...p, risks: p.risks.filter((r) => r.id !== id) })) })),
      setPlaybookStart: (city, d) => set((s) => ({ playbooks: patchPlaybook(s.playbooks, city, AS_OF, (p) => ({ ...p, start: d })) })),
      setOpsFilter: (patch) => set((s) => ({ opsFilter: { ...s.opsFilter, ...patch } })),
      resetAll: () => set(initial()),
    }),
    {
      name: 'dashops-v1',
      version: 3,
      // v2: delivered-order sync, presence check dates, action impact. v3: per-city playbooks, rider utilization,
      // separate Dash status, evidence basis. Older saved data is replaced with the seed data once.
      migrate: () => initial() as State & Actions,
      // localStorage can be unavailable (private mode, some embeds); fall back to memory.
      storage: createJSONStorage(() => {
        try {
          const k = '__dashops_test__'
          localStorage.setItem(k, '1')
          localStorage.removeItem(k)
          return localStorage
        } catch {
          const mem = new Map<string, string>()
          return {
            getItem: (k: string) => mem.get(k) ?? null,
            setItem: (k: string, v: string) => void mem.set(k, v),
            removeItem: (k: string) => void mem.delete(k),
          }
        }
      }),
    },
  ),
)
