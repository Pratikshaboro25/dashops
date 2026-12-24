// In-browser inference for the LightGBM demand model. Trees are exported by ml/dashops_ml/forecast.py
// (compact_trees); a parity test checks these predictions against LightGBM's own on the test inputs.

export interface Tree {
  f: number[] // split feature per internal node
  t: number[] // threshold: go left when x[f] <= t
  l: number[] // left child: >= 0 internal node, < 0 leaf (~index)
  r: number[]
  v: number[] // leaf values
  root: number
}

export interface DemandModel {
  model_id: string
  model_version: string
  features: string[]
  lags: number
  horizon: number
  bank_holidays: string[]
  trained_through: string
  params: Record<string, number>
  quantiles: { p10: Tree[]; p50: Tree[]; p90: Tree[] }
}

export function predictTrees(trees: Tree[], x: ArrayLike<number>): number {
  let sum = 0
  for (const tr of trees) {
    let node = tr.root
    while (node >= 0) node = x[tr.f[node]] <= tr.t[node] ? tr.l[node] : tr.r[node]
    sum += tr.v[~node]
  }
  return sum
}

/** Same post-processing as Python: demand can't be negative, then sort so P10 ≤ P50 ≤ P90. */
export function postprocess(q: [number, number, number]) {
  const clipped = q.some((v) => v < 0)
  const c = q.map((v) => Math.max(0, v))
  const s = [...c].sort((a, b) => a - b) as [number, number, number]
  return { q: s, clipped, crossed: s.some((v, i) => v !== c[i]) }
}
