/** What is on the horizon, far beyond the edge of a place: only to look at, nobody gets there. */
import { joined } from '../sandbox/words.js'

export const HORIZONS = ['hills', 'mountains', 'mesas'] as const
export type Horizon = (typeof HORIZONS)[number]

const isHorizon = (v: unknown): v is Horizon => (HORIZONS as readonly unknown[]).includes(v)
export const horizonFault = (v: unknown): string | undefined =>
  isHorizon(v) ? undefined : `${joined(HORIZONS.map((one) => `"${one}"`))}, or left out for none`
