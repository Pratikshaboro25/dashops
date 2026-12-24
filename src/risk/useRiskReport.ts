// Runs the risk report in a Web Worker, debounced, and ignores stale replies. Falls back to the main thread
// if workers are unavailable. "running" is derived: the shown result belongs to an older set of inputs.
import { useEffect, useRef, useState } from 'react'
import type { RiskConfig } from './assumptions'
import { buildRiskReport, type CityRiskInput, type RiskReport } from './report'
import type { RiskRequest } from './risk.worker'

export function useRiskReport(config: RiskConfig, cities: CityRiskInput[], targetMonths: number) {
  const [result, setResult] = useState<{ key: string; report: RiskReport } | null>(null)
  const worker = useRef<Worker | null>(null)
  const latest = useRef({ id: 0, key: '' })
  const key = JSON.stringify([config, cities, targetMonths])

  useEffect(() => {
    if (typeof Worker === 'undefined') return
    const w = new Worker(new URL('./risk.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ id: number; report: RiskReport }>) => {
      if (e.data.id !== latest.current.id) return // a newer request is on its way
      setResult({ key: latest.current.key, report: e.data.report })
    }
    worker.current = w
    return () => {
      w.terminate()
      worker.current = null
    }
  }, [])

  useEffect(() => {
    const id = latest.current.id + 1
    latest.current = { id, key }
    const t = setTimeout(() => {
      const req: RiskRequest = { id, config, cities, targetMonths }
      if (worker.current) worker.current.postMessage(req)
      else setResult({ key, report: buildRiskReport(config, cities, targetMonths) })
    }, 200)
    return () => clearTimeout(t)
    // `key` covers every input
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return { report: result?.report ?? null, running: result?.key !== key }
}
