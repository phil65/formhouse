/** The place without its houses and trees: ways, plots, and which of these get a house. */
import type { P2 } from '../house/schema.js'
import { type Heights, hillsOf } from './ground.js'
import { plotsOf } from './plots.js'
import { type Plot, type Setting, USUAL, type Way } from './schema.js'
import { paving, type Square, squareFor } from './square.js'
import type { Room } from './style.js'
import { waysOf } from './ways.js'

export interface Layout {
  seed: number
  size: number
  room: Room
  hills: Heights
  square: Square
  paving: P2[]
  ways: Way[]
  /** In the order in which they get their houses. */
  plots: Plot[]
  /** Those with a house. */
  used: Plot[]
  /** The one that gets the next house. */
  next: Plot | undefined
}

/** Of a setting whose fields are all right, for houses that need so much room. */
export function layoutOf({ seed = USUAL.seed, ground = {}, village, plots: wishes = {} }: Setting, room: Room): Layout {
  const { size = USUAL.size, hills: high = USUAL.hills } = ground
  const square = squareFor(room)
  const hills = hillsOf(seed, size, high, square)
  const ways = waysOf(seed, size, village.ways ?? USUAL.ways, square)
  const plots = plotsOf({ seed, size, room, hills, square, ways })
  const open = plots.filter(({ id }) => wishes[id] !== 'empty')
  const [used, next] = [open.slice(0, village.houses), open[village.houses]]
  return { seed, size, room, hills, square, paving: paving(seed, square), ways, plots, used, next }
}
