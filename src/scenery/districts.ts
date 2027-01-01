/** What `changes` says about many houses at once: all along a way, or in a block. The inner one is laid over the outer one. */
import { isWayChange } from './outside/ids.js'
import type { Plot, PlotChange, Scenery } from './schema.js'
import { SHIPPED } from './styles/index.js'
import { wayId } from './ways.js'

/** What a way or a block can say; the rest is for one house. */
export const OF_MANY = ['from', 'options', 'look', 'seed', 'garden', 'wishes', 'use'] as const

export const blockId = (column: number, row: number): string => `block-${column}-${row}`
export const isBlockId = (id: string): boolean => /^block-\d+-\d+$/.test(id)

/** One entry of `changes` that counts for a plot. */
export interface Told {
  id: string
  change: PlotChange
}

type Changed = Pick<Scenery, 'changes' | 'landmark' | 'layout'>

/** In a drawn layout, only actual way ids (not open plaza ids) participate in way-level district changes. */
function isKnownWay(scenery: Changed, id: string): boolean {
  const { layout } = scenery
  if (layout && typeof layout === 'object' && !('kind' in layout)) {
    const wayIds = layout.ways.map((way) => way.id ?? wayId(way.name))
    return isWayChange(id, wayIds)
  }
  return isWayChange(id, [id])
}

/** The entry for what `landmark` says about a site. Nothing in a place can have this id. */
export const LANDMARK = '(landmark)'

/**
 * The style that a site is chosen for: the one its change names, if it is one of ours, whose needs are known. Else it is the landmark.
 */
export const styleOnSite = (landmark: string, change: PlotChange | 'none' | undefined): string =>
  typeof change === 'object' && change.from !== undefined && Object.hasOwn(SHIPPED, change.from)
    ? change.from
    : landmark

/** What is said about a way or a block. */
export const saidOf = (scenery: Changed, id: string): PlotChange | 'none' | undefined => {
  const { changes = {} } = scenery
  return Object.hasOwn(changes, id) && (isBlockId(id) || isKnownWay(scenery, id)) ? changes[id] : undefined
}

function entriesFor(scenery: Changed, { way, block, id, site }: Plot): { id: string; change: PlotChange | 'none' }[] {
  const own = scenery.changes?.[id]
  const { landmark: from } = scenery
  // One that names what stands there has nothing to do with the landmark of the place.
  const isOwn = typeof own === 'object' && (own.from ?? own.house) !== undefined
  const outer = site
    ? from === undefined || isOwn
      ? []
      : [{ id: LANDMARK, change: { from } }]
    : [way, block].flatMap((one) => {
        const change = one === undefined ? undefined : saidOf(scenery, one)
        return change === undefined ? [] : [{ id: one!, change }]
      })
  return [...outer, ...(own === undefined ? [] : [{ id, change: own }])]
}

/** Whether a house may stand there: the innermost word counts. */
export const isOpen = (scenery: Changed, plot: Plot): boolean => entriesFor(scenery, plot).at(-1)?.change !== 'none'

/** All that is said about the house on a plot, the outer first. A finished house takes nothing from its way and its block that would make another one. */
export function toldOf(scenery: Changed, plot: Plot): Told[] {
  const all = entriesFor(scenery, plot).filter((one): one is Told => typeof one.change === 'object')
  return all.at(-1)?.change.house ? all.slice(-1) : all
}

/** The last word about one of its fields. */
export const lastOf = <K extends keyof PlotChange>(told: readonly Told[], key: K): PlotChange[K] =>
  told.findLast(({ change }) => change[key] !== undefined)?.change[key]
