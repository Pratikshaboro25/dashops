import { lazy, Suspense } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { Layout } from '@/components/Layout'
const Competitors = lazy(() => import('@/pages/Competitors'))
const Decisions = lazy(() => import('@/pages/Decisions'))
const Delivery = lazy(() => import('@/pages/Delivery'))
const Economics = lazy(() => import('@/pages/Economics'))
const Expansion = lazy(() => import('@/pages/Expansion'))
const Markets = lazy(() => import('@/pages/Markets'))
const Operations = lazy(() => import('@/pages/Operations'))
const Overview = lazy(() => import('@/pages/Overview'))
const Playbook = lazy(() => import('@/pages/Playbook'))
const Risk = lazy(() => import('@/pages/Risk'))
const Demand = lazy(() => import('@/pages/Demand'))
const Settings = lazy(() => import('@/pages/Settings'))

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading…</div>}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Overview />} />
          <Route path="markets" element={<Markets />} />
          <Route path="expansion" element={<Expansion />} />
          <Route path="operations" element={<Operations />} />
          <Route path="delivery" element={<Delivery />} />
          <Route path="economics" element={<Economics />} />
          <Route path="risk" element={<Risk />} />
          <Route path="demand" element={<Demand />} />
          <Route path="competitors" element={<Competitors />} />
          <Route path="decisions" element={<Decisions />} />
          <Route path="playbook" element={<Playbook />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Overview />} />
        </Route>
      </Routes>
      </Suspense>
    </HashRouter>
  )
}
