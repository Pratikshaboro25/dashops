import { useState, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const field = 'h-8 rounded-md border border-line bg-white px-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/30'

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, 'w-full', className)} {...props} />
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(field, 'pr-7', className)} {...props} />
}

/**
 * Number field. Keeps what the user is typing (even an empty box) locally, and only saves valid numbers.
 * Out-of-range values are clamped when the field loses focus.
 */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  className,
  scale = 1,
  'aria-label': ariaLabel,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  className?: string
  scale?: number // e.g. 100 to edit a 0–1 share as a percentage
  'aria-label'?: string
}) {
  const shown = String(Number((value * scale).toFixed(4)))
  // While focused, show exactly what the user typed; otherwise show the stored value.
  const [text, setText] = useState(shown)
  const [focused, setFocused] = useState(false)
  const clamp = (v: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v))
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={ariaLabel}
      className={cn(field, 'w-24 text-right tabular-nums', className)}
      value={focused ? text : shown}
      min={min}
      max={max}
      step={step}
      onFocus={() => {
        setText(shown)
        setFocused(true)
      }}
      onChange={(e) => {
        setText(e.target.value)
        const v = e.target.valueAsNumber
        if (Number.isFinite(v)) onChange(clamp(v) / scale)
      }}
      onBlur={() => setFocused(false)}
    />
  )
}

/** Label + control row. Use asDiv when the row holds buttons: a <label> would swallow their accessible names. */
export function Field({ label, hint, children, asDiv }: { label: string; hint?: string; children: React.ReactNode; asDiv?: boolean }) {
  const Tag = asDiv ? 'div' : 'label'
  return (
    <Tag className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5 text-sm">
      <span className="text-ink-muted">
        {label}
        {hint && <span className="ml-1 text-xs text-ink-faint">{hint}</span>}
      </span>
      {children}
    </Tag>
  )
}
