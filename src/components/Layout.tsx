import {
  BarChart3,
  ClipboardList,
  Gauge,
  IndianRupee,
  LayoutDashboard,
  MapPin,
  Scale,
  Settings2,
  ShieldAlert,
  TrendingUp,
  Swords,
  Truck,
} from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { AS_OF } from '@/data/assumptions'
import { useStore } from '@/store/useStore'
import { cn, formatDate } from '@/lib/utils'
import { Button } from './ui/button'

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/markets', label: 'Market presence', icon: MapPin },
  { to: '/expansion', label: 'City expansion', icon: BarChart3 },
  { to: '/operations', label: 'Operations', icon: Gauge },
  { to: '/delivery', label: 'Delivery feasibility', icon: Truck },
  { to: '/economics', label: 'Profitability', icon: IndianRupee },
  { to: '/risk', label: 'Financial risk', icon: ShieldAlert },
  { to: '/demand', label: 'Demand forecast', icon: TrendingUp },
  { to: '/competitors', label: 'Competitors', icon: Swords },
  { to: '/decisions', label: 'Decisions', icon: Scale },
  { to: '/playbook', label: 'Launch playbook', icon: ClipboardList },
  { to: '/settings', label: 'Targets & data', icon: Settings2 },
]

export function Layout() {
  const resetAll = useStore((s) => s.resetAll)
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col border-r border-line bg-white lg:flex">
        <div className="px-5 py-5">
          <div className="text-base font-semibold tracking-tight">DashOps</div>
          <div className="text-xs text-ink-muted">City expansion & operations</div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-ink-muted hover:bg-canvas hover:text-ink',
                  isActive && 'bg-brand-soft font-medium text-brand hover:bg-brand-soft hover:text-brand',
                )
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-line px-5 py-4 text-xs text-ink-muted">
          <div>As of {formatDate(AS_OF)}</div>
          <div className="mt-1">Independent portfolio project. Not affiliated with COYU.</div>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2.5 mt-2"
            onClick={() => {
              if (window.confirm('Reset all inputs, actions and playbook progress to the original data?')) resetAll()
            }}
          >
            Reset all data
          </Button>
        </div>
      </aside>

      {/* Mobile and tablet navigation */}
      <header className="sticky top-0 z-[1000] border-b border-line bg-white lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="font-semibold">DashOps</div>
          <div className="text-xs text-ink-muted">As of {formatDate(AS_OF)}</div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2">
          {NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn('whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs text-ink-muted', isActive && 'bg-brand-soft font-medium text-brand')
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="px-4 py-6 lg:ml-56 lg:px-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
