// Feature construction for one (cutoff, horizon), mirroring feature_row() in ml/dashops_ml/forecast.py.
// Uses only the demand history up to and including the cutoff.

const DAY = 864e5
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`)
export const addDays = (d: string, n: number) => new Date(parse(d) + n * DAY).toISOString().slice(0, 10)

function isoWeek(ms: number) {
  const d = new Date(ms)
  const day = (d.getUTCDay() + 6) % 7 // Monday = 0
  const thursday = new Date(ms - day * DAY + 3 * DAY)
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4))
  const ftDay = (firstThursday.getUTCDay() + 6) % 7
  return 1 + Math.round((thursday.getTime() - (firstThursday.getTime() - ftDay * DAY + 3 * DAY)) / (7 * DAY))
}

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
const sd = (a: number[]) => {
  const m = mean(a)
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1))
}

/** history: daily demand, oldest first, ending on the cutoff date. */
export function featureRow(history: number[], cutoff: string, h: number, holidays: Set<string>, lags = 28): number[] {
  if (history.length < lags) throw new Error(`Need at least ${lags} days of history`)
  const last = history.slice(-lags).reverse()
  const target = addDays(cutoff, h)
  const tms = parse(target)
  const k = 7 * Math.ceil(h / 7) - h
  const row = [...last]
  for (const w of [7, 14, 28]) row.push(mean(history.slice(-w)))
  for (const w of [7, 14, 28]) row.push(sd(history.slice(-w)))
  const d = new Date(tms)
  row.push(last[k], h, (d.getUTCDay() + 6) % 7, d.getUTCDate(), d.getUTCMonth() + 1, isoWeek(tms), holidays.has(target) ? 1 : 0)
  return row
}
