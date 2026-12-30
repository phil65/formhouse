/** How far a house reaches with what is large around it: a stadium beside a small plot has light, ground and a horizon, too. */
import { extentOfParts, objectSize } from './catalog.js'
import { buildingTop } from './building.js'
import { footprint, liftOf } from './place.js'
import { bounds } from './plan.js'
import type { House, HouseObject, P2, Rect } from './schema.js'

/** Metres. What is longer belongs to the place as the plot does; a tree or a car beyond it changes nothing. */
const LARGE = 30

export interface Expanse {
  rect: Rect
  /** Of what is large, the building around a flat included; 0: nothing is. */
  top: number
}

/** What is large of the things outside. */
export function largeThings(house: House): Expanse | undefined {
  const large = house.objects.filter((one) => one.floor === undefined && Math.max(...objectSize(one)) > LARGE)
  if (!large.length) return undefined
  const top = Math.max(...large.map((one) => liftOf(house, one) + objectSize(one)[2]))
  return { rect: bounds(large.flatMap((one) => footprint(one))), top }
}

/** The plot with everything large, also areas on the ground. */
export function expanseOf(house: House): Expanse {
  const { plot, zones } = house.scene
  const things = largeThings(house)
  const areas = zones.map(({ outline }) => bounds(outline)).filter(([w, s, e, n]) => Math.max(e - w, n - s) > LARGE)
  const corners = [plot, ...areas, ...(things ? [things.rect] : [])].flatMap(([w, s, e, n]): P2[] => [[w, s], [e, n]]) // prettier-ignore
  return { rect: bounds(corners), top: Math.max(things?.top ?? 0, house.building ? buildingTop(house) : 0) }
}

/** Half of the way across all of it. */
export function radiusOf({ rect: [w, s, e, n], top }: Expanse): number {
  return Math.hypot(e - w, n - s, top) / 2 + 1 + top / 2
}

/** Beyond this haze hides everything. */
export const sightOf = (radius: number): number => radius * 9

/** Of a shape that is longer, somebody may have meant centimetres. */
const ODD = 50

/** How long a thing is, and along which of its sides. */
function longest(object: HouseObject): { side: number; long: number } {
  const { size, parts } = object
  const boxes = object.type === 'custom' && !size && parts?.length ? extentOfParts(parts).boxes : undefined
  const sides = boxes
    ? [0, 1, 2].map((i) => Math.max(...boxes.map(({ max }) => max[i]!)) - Math.min(...boxes.map(({ min }) => min[i]!)))
    : objectSize(object)
  const side = sides.indexOf(Math.max(...sides))
  return { side, long: sides[side]! }
}

/** The things with these ids that have become as long as a stand: a size in centimetres is, too. Told once. */
export function longFaults(before: House, after: House, ids: Iterable<string>) {
  const only = new Set(ids)
  const old = new Map(before.objects.map((one) => [one.id, one]))
  return after.objects.flatMap((object) => {
    if (!only.has(object.id)) return []
    const { side, long } = longest(object)
    const was = old.get(object.id)
    if (long <= ODD || (was && longest(was).long > ODD)) return []
    const name = object.name ? `${object.name} (${object.id})` : object.id
    const message = `${name} is ${Math.round(long)} m ${side === 2 ? 'high' : 'long'}: sizes are in metres`
    return [{ message, item: object, key: 'size', kind: 'piece' as const, id: object.id }]
  })
}
