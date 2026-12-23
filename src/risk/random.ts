// Seeded random numbers for the Monte Carlo engine. Mirrored exactly in ml/reference/montecarlo_ref.py.

/** mulberry32: small, fast 32-bit generator. Returns uniforms in [0, 1). Same algorithm as src/data/synthetic.ts. */
export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Standard normal draws by the Box–Muller transform, using both outputs of each pair.
 * u1 is taken as 1 − U so it is in (0, 1] and log(u1) is always finite.
 */
export function normalStream(seed: number) {
  const u = mulberry32(seed)
  let spare: number | null = null
  return () => {
    if (spare !== null) {
      const s = spare
      spare = null
      return s
    }
    const u1 = 1 - u()
    const u2 = u()
    const r = Math.sqrt(-2 * Math.log(u1))
    spare = r * Math.sin(2 * Math.PI * u2)
    return r * Math.cos(2 * Math.PI * u2)
  }
}
