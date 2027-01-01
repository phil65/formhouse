/**
 * The order in which a place would have grown, for whoever shows it growing: from its square outwards, as its layout gave
 * out the plots. Worked out from what has grown, never stored, and without a clock, as that of a house (`buildOrder`).
 */
import { type BuildStep, sortedBy, timed } from '../house/order.js'
import type { P2 } from '../house/schema.js'
import { reach } from './dice.js'
import { nearestOn } from './ground.js'
import type { Grown, GrownHouse, Way } from './schema.js'

export interface GrowthStep extends BuildStep {
  kind: 'way' | 'house' | 'thing' | 'tree'
  /** `ways` are also their bridges and jetties; `landmark` is the one building on a site that was kept for it. */
  step: 'ways' | 'houses' | 'landmark' | 'outside' | 'trees'
}

/** How long each takes beside a lamp at the wayside: the houses are most of the work. */
const TAKES: Record<GrowthStep['step'], number> = { ways: 4, houses: 8, landmark: 16, outside: 1, trees: 0.5 }

/** How far it is from the middle of the square, which lies around [0, 0]. */
const out = (at: P2): number => reach(...at)

/**
 * The houses as their layout had them built: `plots` are in that order, by the way to walk from the square or what else the
 * kind of place goes by. A landmark and the houses beyond the last ways have no turn there: each comes once the place has
 * got as far out as it stands.
 */
function housesOf(grown: Grown): GrownHouse[] {
  const turns = new Map(grown.plots.flatMap(({ id, site }, i) => (site === undefined ? [[id, i] as const] : [])))
  const all = [...grown.houses, ...(grown.city?.outskirts?.houses ?? [])]
  const rows = sortedBy(
    all.filter(({ id }) => turns.has(id)),
    ({ id }) => [turns.get(id)!, id],
  )
  const others = sortedBy(
    all.filter(({ id }) => !turns.has(id)),
    ({ at, id }) => [out(at), id],
  )
  const houses: GrownHouse[] = []
  let next = 0
  for (const house of rows) {
    while (next < others.length && out(others[next]!.at) <= out(house.at)) houses.push(others[next++]!)
    houses.push(house)
  }
  return [...houses, ...others.slice(next)]
}

/**
 * The order in which a place would have grown, every way, house, thing outside and tree of it once. A way comes before the
 * first house at it, or once the houses have got as far out as its nearest point, with its bridges and jetties. The houses
 * follow their layout (`plots`): around the square first, then by the way to walk from it. What stands outside and the
 * trees come after them, both from the square outwards. Water, fields and gardens are land: they are not in it.
 */
export function growthOrder(grown: Grown): GrowthStep[] {
  const plots = new Map(grown.plots.map((plot) => [plot.id, plot]))
  const things = grown.outside?.things ?? []
  const ids = new Set(things.map(({ id }) => id))
  // Of several at one way the nearest to the square first.
  const decks = sortedBy(
    [...(grown.water?.bridges ?? []), ...(grown.water?.jetties ?? [])].filter(({ id }) => ids.has(id)),
    ({ at, id }) => [out(at), id],
  )
  const near = new Map(grown.ways.map((way) => [way.id, nearestOn(way.line, [0, 0]).far]))
  const ways = sortedBy(grown.ways, ({ id }) => [near.get(id)!, id])
  const steps: Omit<GrowthStep, 'at'>[] = []
  const laid = new Set<string>()
  const lay = ({ id }: Way): void => {
    if (laid.has(id)) return
    laid.add(id)
    steps.push({ id, kind: 'way', step: 'ways' })
    for (const deck of decks) if (deck.way === id) steps.push({ id: deck.id, kind: 'thing', step: 'ways' })
  }
  for (const { id, at } of housesOf(grown)) {
    const plot = plots.get(id)
    if (!plot?.free) for (const way of ways) if (way.id === plot?.way || near.get(way.id)! <= out(at)) lay(way)
    steps.push({ id, kind: 'house', step: plot?.site === undefined ? 'houses' : 'landmark' })
  }
  for (const way of ways) lay(way)
  const crossed = new Set(decks.filter(({ way }) => laid.has(way)).map(({ id }) => id))
  for (const { id } of sortedBy(
    things.filter((thing) => !crossed.has(thing.id)),
    (thing) => [out(thing.at), thing.id],
  ))
    steps.push({ id, kind: 'thing', step: 'outside' })
  const trees = grown.trees.map(({ at }, index) => ({ at, index }))
  for (const { index } of sortedBy(trees, ({ at, index }) => [out(at), index]))
    steps.push({ id: String(index), kind: 'tree', step: 'trees' })
  return timed(steps, ({ step }) => TAKES[step])
}
