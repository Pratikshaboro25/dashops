import { Download, ExternalLink } from 'lucide-react'
import type { ReactNode } from 'react'
import { sourceById } from '@/data/sourced'
import type { Decision } from '@/data/types'
import type { KpiStatus } from '@/lib/ops'
import { cn, downloadCSV, formatDate } from '@/lib/utils'
import { Badge } from './ui/badge'
import { Button } from './ui/button'

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-muted">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

const decisionTone = { Scale: 'good', Fix: 'bad', Launch: 'brand', Hold: 'warn' } as const
export function DecisionBadge({ decision, className }: { decision: Decision; className?: string }) {
  return (
    <Badge
      tone={decisionTone[decision]}
      className={cn('px-2 py-1 text-xs', className)}
      title={decision === 'Launch' ? 'Eligible to start launch validation. Not a confirmed market entry.' : undefined}
    >
      {decision === 'Launch' ? 'Launch · validate' : decision}
    </Badge>
  )
}

export function StatusBadge({ status }: { status: KpiStatus }) {
  const map = {
    ok: ['good', 'On target'],
    warning: ['warn', 'Warning'],
    critical: ['bad', 'Critical'],
    'no data': ['neutral', 'No data'],
  } as const
  const [tone, label] = map[status]
  return <Badge tone={tone}>{label}</Badge>
}

/** Marks which data layer a value comes from. */
export function LayerTag({ kind }: { kind: 'sourced' | 'assumption' | 'synthetic' }) {
  const map = {
    sourced: ['brand', 'Sourced'],
    assumption: ['neutral', 'Assumption'],
    synthetic: ['warn', 'Simulated'],
  } as const
  const [tone, label] = map[kind]
  return <Badge tone={tone}>{label}</Badge>
}

export function SourceLinks({ ids }: { ids: string[] }) {
  if (!ids.length) return <span className="text-xs text-ink-faint">No source</span>
  return (
    <div className="flex flex-col gap-1">
      {ids.map((id) => {
        const s = sourceById(id)
        if (!s) return null
        return (
          <a key={id} href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand hover:underline">
            {s.publisher}
            {s.reportedDate && <span className="text-ink-faint">({s.reportedDate})</span>}
            <ExternalLink className="h-3 w-3" />
          </a>
        )
      })}
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'warn' }) {
  return (
    <div className="rounded-lg border border-line bg-white px-4 py-3">
      <div className="text-xs text-ink-muted">{label}</div>
      <div
        className={cn(
          'mt-1 text-lg font-semibold tabular-nums text-ink',
          tone === 'good' && 'text-good',
          tone === 'bad' && 'text-bad',
          tone === 'warn' && 'text-warn',
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-ink-muted">{sub}</div>}
    </div>
  )
}

export function ExportButton({ filename, rows }: { filename: string; rows: () => Record<string, unknown>[] }) {
  return (
    <Button variant="outline" size="sm" onClick={() => downloadCSV(filename, rows())}>
      <Download className="h-3.5 w-3.5" /> Export CSV
    </Button>
  )
}

export function Note({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('rounded-md bg-stone-100 px-3 py-2 text-xs text-ink-muted', className)}>{children}</p>
}

export const AsOf = ({ date }: { date: string }) => <span>As of {formatDate(date)}</span>

// Chart colours (kept in one place so every chart matches)
export const CHART = {
  brand: '#1f3a5f',
  brandLight: '#7c9cc2',
  good: '#2f6b4f',
  bad: '#a33a2f',
  warn: '#b7832a',
  grid: '#e7e5e4',
  axis: '#78716c',
  series: ['#1f3a5f', '#2f6b4f', '#b7832a', '#7c9cc2', '#a33a2f', '#57534e'],
}
