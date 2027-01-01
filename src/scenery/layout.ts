/** The place without its houses and trees: ways, plots, and which of these get a house. */
import type { P2 } from '../house/schema.js'
import type { Core } from './box.js'
import { freePlots } from './layouts/free.js'
import { networkOf } from './layouts/index.js'
import { landmarksOn, villageSite } from './layouts/sites.js'
import type { Streets } from './layouts/types.js'
import { parkSite } from './city/park.js'
import { cityOf } from './city/index.js'
import { isOpen } from './districts.js'
import { hillOf, isGraded, withLevels } from './grades.js'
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
  free?: ReturnType<typeof freePlots>
  seed: number
  size: number
  room: Room
  hills: Heights
  plots: Plot[]
  /** Those with a house. */
  used: Plot[]
  /** The one that gets the next house. */
  next: Plot | undefined
  /** How many houses there are to be, besides the landmarks. */
  wanted: number
  /** All that the streets keep free, and what a landmark has in a village or a city. `streets.sites` are those without a building. */
  sites?: Streets['sites']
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
  const graded = isGraded(plan.ways)
  const dry = graded ? hillOf(plan.ways, plain) : plain
  // A network reserves room for the river before a single plot is laid out.
  const canals = plan.streets?.canals
  const all = plan.streets && (wished || canals) ? undefined : plotsOn({ hills: dry, ways: plan.ways })
  // The drawing already has the finished houses before a lake or river chooses its place.
  const drawnFree = wished && plan.streets?.plots ? freePlots(plan.streets.plots, scenery) : undefined
  const { basin, missing = [] } = wished
    ? basinOf(wished, {
        seed,
        size,
        hills: dry,
        high,
        ways: plan.ways,
        plots: all ?? [],
        core: core(all ?? []),
        ...(drawnFree && { regions: drawnFree.regions }),
        network: !!plan.streets,
        drawn: typeof scenery.layout === 'object' && 'ways' in scenery.layout,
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
  const every = water || !all ? plotsOn({ hills, ways, water }) : all
  const said =
    village?.houses ?? city?.houses ?? (typeof scenery.layout === 'object' ? scenery.layout.houses : undefined)
  const green =
    village && villageSite(scenery, { size, hills, ways, water, paving: plan.paving, plots: every, houses: said ?? 0 })
  const plots = green?.plots ?? every
  const open = plots.filter((plot) => !plot.free && isOpen(scenery, plot))
  const free = drawnFree ?? freePlots(plots, scenery)
  // What nobody has said is as many as there is room for.
  const wanted = said ?? Math.min(plan.houses ?? MOST_HOUSES, open.length)
  const { streets } = plan
  const park = plan.city && parkSite(plan.city, every, ways, seed, scenery, roomOf, size, { hills, ways, water })
  const kept = streets ?? (green && { open: [], ways: [], sites: green.sites })
  const marks = kept ? landmarksOn(kept, scenery, { hills, ways }) : []
  const isBuilt = park && scenery.changes?.[park.mark.id] !== 'none'
  if (isBuilt) marks.push(park.mark)
  const isFree = ({ id }: { id: string }) => !marks.some((plot) => plot.id === id)
  return {
    ...{ ...plan, seed, size, room, hills, ways, wanted },
    ...(streets?.sites && { sites: streets.sites, streets: { ...streets, sites: streets.sites.filter(isFree) } }),
    ...(park && { sites: [{ ...park.mark, is: 'green' }] }),
    ...(green && { sites: green.sites }),
    plots: isBuilt ? park.plots : kept && marks.length ? [...plots, ...marks] : plots,
    ...(free && { free }),
    used: [...open.slice(0, wanted), ...marks, ...(free?.used ?? [])],
    next: open[wanted],
    ...(water && { water }),
    ...(missing.length && { missing }),
  }
}
