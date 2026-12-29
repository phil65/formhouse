/** The place without its houses and trees: ways, plots, and which of these get a house. */
import type { P2 } from '../house/schema.js'
import { type Heights, hillsOf } from './ground.js'
import { plotsOf } from './plots.js'
import { type Plot, type Scenery, USUAL, type Way } from './schema.js'
import { paving, type Square, squareFor } from './square.js'
import type { Room } from './style.js'
import { type Basin, basinOf } from './water/index.js'
import type { WaterKind, Wished } from './water/words.js'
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
  /** Not there where there is no water. */
  water?: Basin
  /** What of the water that is wished for has no room. */
  missing?: WaterKind[]
}

/** Of a scenery whose fields are all right, for houses that need so much room, with the water there is to be. */
export function layoutOf(
  { seed = USUAL.seed, ground = {}, village, changes = {} }: Scenery,
  room: Room,
  wished?: Wished,
): Layout {
  const { size = USUAL.size, hills: high = USUAL.hills } = ground
  const square = squareFor(room)
  const dry = hillsOf(seed, size, high, square)
  const straight = waysOf(seed, size, village.ways ?? USUAL.ways, square)
  const all = plotsOf({ seed, size, room, hills: dry, square, ways: straight })
  const { basin: water, missing = [] } = wished
    ? basinOf(wished, { seed, size, hills: dry, high, ways: straight, plots: all })
    : {}
  const { hills, ways } = water ?? { hills: dry, ways: straight }
  const plots = water ? plotsOf({ seed, size, room, hills, square, ways, water }) : all
  const open = plots.filter(({ id }) => changes[id] !== 'none')
  const [used, next] = [open.slice(0, village.houses), open[village.houses]]
  const around = paving(seed, square)
  return {
    ...{ seed, size, room, hills, square, paving: around, ways, plots, used, next },
    ...(water && { water }),
    ...(missing.length && { missing }),
  }
}
