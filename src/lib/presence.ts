// Retail presence and live 60-minute delivery are different things. A city can have stores without Dash.
import type { CityPresence } from '@/data/types'

export type DashState = 'confirmed' | 'reported' | 'claimed' | 'none'

/**
 * Confirmed = marked Yes AND verified first-hand. Reported = Yes from a public source only.
 * Claimed = Yes with no verification. Anything else = not confirmed.
 */
export function dashState(p: CityPresence): DashState {
  if (p.dash60 !== 'Yes') return 'none'
  if (p.dashStatus === 'Verified') return 'confirmed'
  if (p.dashStatus === 'Reported') return 'reported'
  return 'claimed'
}

export const DASH_LABEL: Record<DashState, string> = {
  confirmed: 'Dash confirmed live',
  reported: 'Dash reported, not verified',
  claimed: 'Dash claimed, unverified',
  none: 'Dash not confirmed',
}
