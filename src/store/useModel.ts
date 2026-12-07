import { useMemo } from 'react'
import { AS_OF } from '@/data/assumptions'
import { buildModel } from '@/lib/model'
import { OPS, useStore } from './useStore'

/** Recomputes the whole model whenever any input changes. */
export function useModel() {
  const presence = useStore((s) => s.presence)
  const weights = useStore((s) => s.weights)
  const indicators = useStore((s) => s.indicators)
  const delivery = useStore((s) => s.delivery)
  const economics = useStore((s) => s.economics)
  const scenarios = useStore((s) => s.scenarios)
  const kpis = useStore((s) => s.kpis)
  const thresholds = useStore((s) => s.thresholds)
  return useMemo(
    () => buildModel({ presence, weights, indicators, delivery, economics, scenarios, kpis, thresholds, ops: OPS }, AS_OF),
    [presence, weights, indicators, delivery, economics, scenarios, kpis, thresholds],
  )
}
