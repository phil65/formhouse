/** All that stands around the houses of a place, once these are there: gardens, things on the square and along the ways, fields. */
import { closest } from '../../house/find.js'
import { overlaid, rolled } from '../../house/look.js'
import type { P2 } from '../../house/schema.js'
import type { FindProp } from '../../house/props.js'
import { joined } from '../../sandbox/words.js'
import type { Turns } from '../../steps.js'
import { farFrom, onPlan } from '../box.js'
import { planting } from '../climate.js'
import { treesOfFile } from '../foliage.js'
import { lastOf, toldOf } from '../districts.js'
import { nearestOn } from '../ground.js'
import { isTint } from '../kinds.js'
import type { Layout } from '../layout.js'
import type { RailTrack } from '../layouts/types.js'
import type { Grown, Outside, Scenery, Tree } from '../schema.js'
import { landmarks } from './church.js'
import { aroundOf, doorsOf } from './around.js'
import { gardensOf } from './gardens.js'
import { approaches, onGreens } from './greens.js'
import { isThingId, thingHalf } from './ids.js'
import { fieldsOf } from './land.js'
import { plantedRows, shelter } from './plant.js'
import { parksOf } from './parks.js'
import { type PieceWork, withShapes } from './pieces.js'
import { Site, trunkOf } from './site.js'
import { cars, onPavements, parkedCars, trafficLights } from './streets.js'
import { avenueOf, lamps, onSquare, signposts, type Wanted } from './things.js'
import { boats, overWater } from './water.js'
import { type OutsideSaid, wordsOf } from './words.js'

/** From the trunk of a tree to a path, a border and a hedge, and to a field. */
const CLEAR = { path: 0.5, border: 0.6, field: 1 }

/** The place with all of that (`proposed` by its style), and with its trees: those in the way of a path, a border or a field are gone. */
export async function withOutside(
  grown: Grown,
  layout: Layout,
  scenery: Scenery,
  { turns, proposed, ...work }: PieceWork & { turns: Turns; proposed?: OutsideSaid },
): Promise<{ grown: Grown; of?: FindProp }> {
  const { changes = {} } = scenery
  const plots = new Map(layout.plots.map((plot) => [plot.id, plot]))
  const kind = grown.ground.kind ?? 'meadow'
  const { values } = rolled(overlaid(work.looks), String(layout.seed))
  const said = treesOfFile(scenery.trees)
  const local = planting(scenery.climate, kind, said)
  const usual = {
    ...layout.usual,
    ...(local.avenue && { avenue: local.avenue }),
  }
  const words = wordsOf(layout.seed, kind, scenery.outside, values, proposed, usual)
  const ordinary = grown.houses.filter(({ id }) => !plots.get(id)!.free)
  const arounds = ordinary.map((house) => aroundOf(house, plots.get(house.id)!))
  await turns.next()
  if (layout.streets?.frontage === 'garden') grown = { ...grown, fronts: approaches(layout, ordinary, arounds) }
  const site = new Site(layout, grown, arounds, grown.trees)
  if (layout.free)
    for (const { id, house } of grown.houses) {
      const plot = plots.get(id)!
      if (!plot.free) continue
      for (const door of doorsOf(house))
        site.takeDoor(door, ([x, y]) => onPlan(plot, [x - plot.half[0], y - plot.half[1]]))
    }
  if (layout.streets?.frontage === 'garden') for (const front of grown.fronts ?? []) site.takeBox(front)
  for (const reserved of layout.streets?.sites ?? []) site.takeBox(reserved)
  for (const lot of grown.city?.outskirts?.lots ?? []) site.takeBox(lot)
  for (const rail of layout.streets?.rails ?? []) {
    if (rail.kind !== 'tram') site.takeLine(rail.line, (rail.gauge ?? 1.435) + 1.8)
  }
  const rawThings =
    typeof scenery.layout === 'object' && !('kind' in scenery.layout) ? scenery.layout.things : undefined
  const explicit: Wanted[] = (layout.streets?.things ?? []).map((thing) => {
    if (changes[thing.id] !== 'none') {
      site.takeBox({
        at: thing.at,
        rotation: thing.rotation,
        half: thingHalf(thing.from, thing.options),
      })
    }
    return {
      id: thing.id,
      from: thing.from,
      at: thing.at,
      rotation: thing.rotation,
      seed: `${layout.seed}-${thing.id}`,
      source: rawThings?.find((one) => one.id === thing.id) ?? thing,
      ...(thing.name ? { name: thing.name } : {}),
      ...(thing.options ? { options: thing.options } : {}),
    }
  })
  const gardens = await turns.run(
    gardensOf(site, {
      gardens: words.gardens,
      ground: kind,
      wood: isTint(values.wood) ? values.wood : undefined,
      kindAt: (id) => lastOf(toldOf(scenery, plots.get(id)!), 'garden') ?? (plots.get(id)!.site ? 'none' : undefined),
    }),
  )
  for (const { path, border } of gardens) {
    if (path) site.takeLine(path.line, path.wide)
    for (const line of border?.lines ?? []) site.takeLine(line, 0.3)
  }
  const parks = scenery.outside === 'none' ? [] : [...parksOf(site)]
  gardens.push(...parks.map(({ garden }) => garden))
  const { bridges = [], jetties = [] } = grown.water ?? {}
  const needed = overWater(grown, bridges, 'bridge')
  // Without anything outside a way just ends at the shore.
  const led = scenery.outside === 'none' ? [] : overWater(grown, jetties, 'jetty')
  for (const { at } of led) site.take(at, 1)
  const wanted: Wanted[] = [
    ...needed,
    ...led,
    ...explicit,
    ...onSquare(site, words, kind),
    ...parks.flatMap(({ benches }) => benches),
  ]
  await turns.next()
  if (scenery.outside !== 'none') wanted.push(...onGreens(site, gardens))
  if (words.signposts) wanted.push(...signposts(site))
  if (words.lamps) wanted.push(...lamps(site))
  await turns.next()
  wanted.push(...trafficLights(site, words), ...onPavements(site, words))
  const hasExplicitTrees = Boolean(layout.streets?.trees?.length)
  const avenue = hasExplicitTrees && !words.isAsked ? [] : avenueOf(site, words, !!local.avenue || !!said.species)
  await turns.next()
  const parked = [...parkedCars(site, words)]
  wanted.push(...cars(site, { ...words, cars: words.cars - parked.length }, gardens), ...parked)
  if (words.boats) wanted.push(...boats(site, led.length ? jetties : []))
  const fields = words.fields ? await turns.run(fieldsOf(site)) : []
  // All is as it would be without changes, and they come over it.
  const isNeeded = (id: string) => needed.some((one) => one.id === id)
  const isThere = ({ id = '' }: { id?: string }) => changes[id] !== 'none' || isNeeded(id)
  for (const { id } of needed)
    if (changes[id] === 'none') {
      const message = `changes "${id}": a way needs it, so it can't be none: give it other options, a look or another piece with from`
      work.found.push({ message, item: changes, key: id })
    }
  const { of, ...made } = await withShapes(wanted.filter(isThere), scenery, site, work)
  const outside: Outside = { ...made, gardens, fields: fields.filter(isThere) }
  landmarks(grown, outside, changes)
  for (const { id } of fields)
    if (changes[id!] !== undefined && isThere({ id }))
      work.found.push({
        message: `changes "${id}": a field can only be none`,
        item: changes,
        key: id,
      })
  idle(
    scenery,
    layout,
    [...wanted, ...fields].map(({ id }) => id!),
    work,
  )
  const explicitIds = new Set(explicit.map(({ id }) => id))
  const explicitBoxes = outside.things.filter((thing) => explicitIds.has(thing.id))
  const rails = layout.streets?.rails ?? []
  const trees = grown.trees.filter((tree) => !isInWay(tree, outside, explicitBoxes, rails))
  if (local.orchard && local.orchard !== 'none') plantedRows(site, trees, outside, local.orchard)
  if (local.brush) shelter(site, trees, outside)
  trees.push(...avenue)
  // Nobody walks on a jetty that isn't there.
  const water = grown.water && {
    ...grown.water,
    jetties: jetties.filter((one) => led.some(({ id }) => id === one.id) && isThere(one)),
  }
  return {
    grown: { ...grown, ...(water && { water }), trees, outside },
    ...(of && { of }),
  }
}

const isNear = (lines: readonly P2[][], tree: Tree, far: number) =>
  lines.some((line) => nearestOn(line, tree.at).far < far)
const isInWay = (
  tree: Tree,
  { gardens, fields }: Outside,
  explicit: readonly Outside['things'][number][] = [],
  rails: readonly RailTrack[] = [],
): boolean =>
  gardens.some(
    ({ path, border }) =>
      (path && isNear([path.line], tree, path.wide / 2 + CLEAR.path)) ||
      isNear(border?.lines ?? [], tree, CLEAR.border),
  ) ||
  fields.some((field) => farFrom(field, tree.at) < CLEAR.field || isNear(field.hedges ?? [], tree, CLEAR.border)) ||
  explicit.some((thing) => farFrom(thing, tree.at) < trunkOf(tree) + 0.3) ||
  rails.some((rail) => rail.kind !== 'tram' && nearestOn(rail.line, tree.at).far < (rail.gauge ?? 1.435) / 2 + 1.0)

/** Changes to things that aren't there. */
function idle({ changes = {} }: Scenery, { ways, plots, streets }: Layout, ids: string[], { found }: PieceWork): void {
  for (const id of Object.keys(changes)) {
    if (
      ids.includes(id) ||
      !isThingId(id, ways, streets?.frontage === 'garden') ||
      plots.some((plot) => plot.id === id)
    )
      continue
    const like = closest(id, ids, 3)
    const message = `changes "${id}": there is no such thing outside${like.length ? `; there is ${joined(like)}` : ''}`
    found.push({ message, item: changes, key: id })
  }
}
