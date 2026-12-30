/** The place without its houses and trees: ways, plots, and which of these get a house. */
import type { P2 } from '../house/schema.js'
import type { Core } from './box.js'
import { networkOf } from './layouts/index.js'
import type { Streets } from './layouts/types.js'
import { cityOf } from './city/index.js'
import { isOpen } from './districts.js'
import { hillOf, withLevels } from './grades.js'
import { type Heights, hillsOf } from './ground.js'
import { type City, MOST_HOUSES, type Plot, type Scenery, USUAL, type Way } from './schema.js'
import type { Square } from './square.js'
import type { Room } from './style.js'
import { villageOf } from './village.js'
import { withCanals } from './water/canals.js'
import { type Basin, basinOf } from './water/index.js'
import type { WaterKind, Wished } from './water/words.js'
import type { OutsideWords } from './outside/words.js'

/** A spot beside a way: metres from where it begins, on which side of it, and how far from its middle. */
export type Beside = readonly [metres: number, side: 1 | -1, off: number]

/** What there may be of hills and water, for the plots. */
export interface Lie {
  hills: Heights
  ways: Way[]
  water?: Basin
}

/** How a place is laid out. Villages, cities and street networks all supply a plan. */
export interface Plan {
  square: Square
  /** Its outline. */
  paving: P2[]
  ways: Way[]
  city?: City
  streets?: Streets
  houses?: number
  /** All plots, in the order in which they get their houses. */
  plotsOn(lie: Lie): Plot[]
  /** What no water may take, by the plots there are without any. */
  core(plots: readonly Plot[]): Core
  /** 1 at the square, 0 at the edge. */
  central(p: P2): number
  /** Whether one walks on stones there. */
  isPaved(p: P2): boolean
  /** Where the name of a way may stand, the best spot first. */
  signs(way: Way): readonly Beside[]
  /** The ids of the ways with trees along them, when nobody says a word about that. */
  lined: readonly string[]
  /** Where trees stand first: in parks. */
  groves: readonly P2[]
  /** From 0 to 1, how much of its hills the ground has there. Left out, all of them. */
  slopes?(p: P2): number
  /** What is around the houses, where that isn't up to the ground. */
  usual: Partial<OutsideWords>
  /** Metres a side the ground needs for all of it, if that is more than it has. */
  short?: number
}

export interface Layout extends Omit<Plan, 'plotsOn' | 'core'> {
  seed: number
  size: number
  room: Room
  hills: Heights
  plots: Plot[]
  /** Those with a house. */
  used: Plot[]
  /** The one that gets the next house. */
  next: Plot | undefined
  /** How many houses there are to be. */
  wanted: number
  /** Not there where there is no water. */
  water?: Basin
  /** What of the water that is wished for has no room. */
  missing?: WaterKind[]
}

/** How much room the houses of a style need, if that is known. */
export type RoomOf = (style: string) => Room | undefined

/** What a plan is made from. */
export interface Ask {
  scenery: Scenery
  seed: number
  size: number
  /** For the style of the place, and for others that a way or a block has. */
  room: Room
  roomOf: RoomOf
  wished: Wished | undefined
}

/** Of a scenery whose fields are all right, for houses that need so much room, with the water there is to be. */
export function layoutOf(scenery: Scenery, room: Room, wished?: Wished, roomOf: RoomOf = () => undefined): Layout {
  const { seed = USUAL.seed, ground = {}, village, city } = scenery
  const { size = USUAL.size, hills: high = USUAL.hills } = ground
  const make = scenery.layout ? networkOf : city ? cityOf : villageOf
  const { plotsOn, core, ...plan } = make({ scenery, seed, size, room, roomOf, wished })
  const plain = hillsOf(seed, size, high, plan.square, plan.slopes)
  const graded = plan.ways.some((w) => w.levels)
  const dry = graded ? hillOf(plan.ways, plain) : plain
  // A network reserves room for the river before a single plot is laid out.
  const canals = plan.streets?.canals
  const all = plan.streets && (wished || canals) ? undefined : plotsOn({ hills: dry, ways: plan.ways })
  const { basin, missing = [] } = wished
    ? basinOf(wished, {
        seed,
        size,
        hills: dry,
        high,
        ways: plan.ways,
        plots: all ?? [],
        core: core(all ?? []),
        network: !!plan.streets,
      })
    : {}
  const water = canals ? withCanals(canals, basin?.ways ?? plan.ways, basin?.hills ?? dry, basin) : basin
  const { hills, ways } = water ?? { hills: dry, ways: plan.ways }
  if (water && graded)
    for (const [i, way] of ways.entries()) {
      const original = plan.ways[i]!
      if (way.line !== original.line && original.levels)
        ways[i] = { ...way, levels: withLevels(original, way.line).levels }
    }
  const plots = water || !all ? plotsOn({ hills, ways, water }) : all
  const open = plots.filter((plot) => isOpen(scenery, plot))
  const wanted = village?.houses ?? city?.houses ?? plan.houses ?? Math.min(MOST_HOUSES, open.length)
  return {
    ...{ ...plan, seed, size, room, hills, ways, plots, wanted },
    used: open.slice(0, wanted),
    next: open[wanted],
    ...(water && { water }),
    ...(missing.length && { missing }),
  }
}
