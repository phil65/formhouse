/**
 * What things stand on: table tops, the boards of a shelf, seats. A thing says it in `stands` ("shelf/middle"), and how high
 * it is follows from there, so it stays on its board when that gets another height.
 */
import { CATALOG, objectSize, partBoxes, restHeight, sinkOf, wallCupboards } from './catalog.js'
import { stretchOf } from './joints.js'
import type { House, HouseObject, P2, P3, Part, Rect } from './schema.js'

type Thing = Pick<HouseObject, 'type' | 'as' | 'size' | 'parts' | 'from'>
type Things = Pick<House, 'objects'>

/** A surface of a thing, in its own frame and as large as it is there. */
export interface Rest {
  /** The part it is, as `stands` has it behind the id; without one it is the top of the thing, which can be several parts. */
  name?: string
  /** Above the lower edge of the thing. */
  height: number
  /** [left, front, right, back] from its middle, front and left are negative; more than one where a part has copies. */
  areas: Rect[]
}

interface Level extends Rest {
  /** It says itself that one can stand on it. */
  isSaid: boolean
}

const levels = new WeakMap<Part[], Level[]>()

/** What a part is called that says one can stand on it, but has no name. */
const NAMELESS = 'board'

/**
 * The tops of all parts, as they were drawn. What has the same name at several heights (copies one above the other, or parts
 * that are called alike) is numbered from the bottom up: "board 2".
 */
function levelsOf(parts: Part[]): Level[] {
  const known = levels.get(parts)
  if (known) return known
  const byName = new Map<string, Map<number, Level>>()
  for (const part of parts) {
    const { rest = false, shape, piece } = part
    const name = part.name ?? (rest ? NAMELESS : undefined)
    // Nobody can say that one stands on it.
    if (name === undefined) continue
    // Of a finished thing that is a part of this one its own seat or table top counts.
    const topOfBox = ({ min, max }: { min: P3; max: P3 }) =>
      Math.round((shape === 'piece' && piece ? min[2] + restHeight(piece, max[2] - min[2]) : max[2]) * 1000) / 1000
    const boxes = partBoxes(part)
    // The spokes of a wheel are no copies.
    const highest = part.repeat ? undefined : Math.max(...boxes.map(topOfBox))
    const own = byName.get(name) ?? new Map<number, Level>()
    byName.set(name, own)
    for (const box of boxes) {
      const height = highest ?? topOfBox(box)
      const { min, max } = box
      const level = own.get(height) ?? { height, areas: [], isSaid: false }
      level.areas.push([min[0], min[1], max[0], max[1]])
      level.isSaid ||= rest
      own.set(height, level)
    }
  }
  const all = [...byName].flatMap(([name, own]) => {
    const sorted = [...own.values()].sort((a, b) => a.height - b.height)
    return sorted.map((one, i) => ({ ...one, name: sorted.length > 1 ? `${name} ${i + 1}` : name }))
  })
  levels.set(parts, all)
  return all
}

/** Whether one is known by what the thing says, not only by its shape. */
const saysRests = ({ parts }: Thing): boolean => parts?.some(({ rest }) => rest) === true

const wholeOf = (object: Thing): Rect => {
  const [w, d] = objectSize(object)
  return [-w / 2, -d / 2, w / 2, d / 2]
}

function stretched(object: Thing, { height, areas, ...own }: Level): Level {
  const [x, y, z] = stretchOf(object)
  return { ...own, height: height * z, areas: areas.map(([l, f, r, b]) => [l * x, f * y, r * x, b * y]) }
}

/** Types with a surface to put things on. */
export const TOPS = new Set([
  ...['coffeetable', 'table', 'roundtable', 'desk', 'counter', 'gardentable', 'dresser', 'sofa', 'armchair', 'chair'],
  ...['bed', 'stove', 'washer', 'piano', 'fireplace', 'bench'],
])

/** On top of the wall cupboards of a kitchen. */
const CUPBOARDS = 'cupboards'

/**
 * Where things can stand on this one, the highest first: the parts that say so (`rest`), else its top. Of a piece from a
 * file its parts have to be there.
 */
export function restsOf(object: Thing): Rest[] {
  const [, depth, high] = objectSize(object)
  if (object.type === 'custom' && saysRests(object)) {
    const all = levelsOf(object.parts!)
      .filter(({ isSaid }) => isSaid)
      .map((one) => stretched(object, one))
      .sort((a, b) => b.height - a.height)
    // A worktop remains the default even with cupboards above it. Keep those boards addressable too.
    if (object.as === 'kitchen' && all.some(({ name }) => name === 'worktop'))
      return all.map(({ isSaid: _, ...one }) => one)
    // The seats of a sofa, the boards of a bench: what is as high as the highest is the top with it, and needs no name.
    const { height } = all[0]!
    const isTop = (one: Rest) => one.height > height - 0.01
    const top: Rest = { height, areas: all.filter(isTop).flatMap(({ areas }) => areas) }
    return [top, ...all.flatMap(({ isSaid: _, ...one }) => (one.name && !isTop(one) ? [one] : []))]
  }
  const whole = wholeOf(object)
  const top: Rest = { height: restHeight(object.as ?? object.type, high), areas: [whole] }
  if (object.type !== 'kitchen' || !wallCupboards(high)) return [top]
  return [{ name: CUPBOARDS, height: high, areas: [[whole[0], depth / 2 - 0.35, whole[2], whole[3]]] }, top]
}

/** The surface of a thing with this name, also of a part that doesn't say that one can stand on it; without a name its top. */
export function restNamed(object: Thing, name?: string): Rest | undefined {
  const rests = restsOf(object)
  if (name === undefined && object.as === 'kitchen') return rests.find((one) => one.name === 'worktop') ?? rests[0]
  if (name === undefined) return object.type === 'kitchen' ? rests.at(-1) : rests[0]
  const said = rests.find((one) => one.name === name)
  if (said || !object.parts) return said
  const other = levelsOf(object.parts).find((one) => one.name === name)
  if (!other) return undefined
  const { isSaid: _, ...one } = stretched(object, other)
  return one
}

/** "shelf/middle" as the id of the thing and the name of its part. No id has a slash, but a name may. */
export function readStands(stands: string): { id: string; name?: string } {
  const cut = stands.indexOf('/')
  return cut < 0 ? { id: stands } : { id: stands.slice(0, cut), name: stands.slice(cut + 1) }
}

const DEEPEST = 20

/**
 * How high the lower edge of a thing is above its floor (of what hangs from the ceiling: how far its upper one is below that):
 * its `lift`, what it stands on, or as usual for its type. What it stands on has to be in the house, a piece from a file with its parts.
 */
export function liftOf(house: Things, object: HouseObject): number {
  return liftWithin(house, object, DEEPEST)
}

function liftWithin(house: Things, { lift, stands, type }: HouseObject, deepest: number): number {
  if (lift === undefined && stands !== undefined && deepest) {
    const { id, name } = readStands(stands)
    const base = house.objects.find((one) => one.id === id)
    // A part that isn't there any more: still on that thing, not under it.
    const rest = base && (restNamed(base, name) ?? restNamed(base))
    if (rest) return Math.round((liftWithin(house, base, deepest - 1) + rest.height) * 1e4) / 1e4
  }
  return lift ?? CATALOG[type]?.lift ?? 0
}

/** Height above the floor where things put `on` this object rest. */
export const topOf = (house: Things, object: HouseObject): number =>
  liftOf(house, object) + (restNamed(object)?.height ?? 0)

/** A point of the room in the frame of a thing: how far to the right of its middle and to the back. */
export function pointOn({ position, rotation }: Pick<HouseObject, 'position' | 'rotation'>, [x, y]: P2): P2 {
  const turn = (-rotation * Math.PI) / 180
  const [dx, dy] = [x - position[0], y - position[1]]
  return [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)]
}

/** Whether a point of the room is over a surface of a thing. */
export function isOver(object: HouseObject, { areas, name }: Rest, point: P2, margin = 0.02): boolean {
  const [x, y] = pointOn(object, point)
  if (object.as === 'kitchen' && name === 'worktop') {
    const { at, width, depth, back = 0 } = sinkOf(objectSize(object), object.parts)
    if (Math.abs(x - at) < width / 2 && Math.abs(y - back) < depth / 2) return false
  }
  return areas.some(([l, f, r, b]) => x > l - margin && x < r + margin && y > f - margin && y < b + margin)
}

/** What of a thing has its top at this height (above its lower edge) under a point, as `stands` names it; undefined: nothing, or nothing with a name. */
export function restAt(object: HouseObject, height: number, point: P2): { stands: string; off: number } | undefined {
  const { id, parts } = object
  const near = (one: Rest) => Math.abs(one.height - height) < 0.02 && isOver(object, one, point)
  const others = parts ? levelsOf(parts).map((one) => stretched(object, one)) : []
  const top = restNamed(object)
  const best = [...restsOf(object), ...others.filter(({ name }) => name)]
    .filter(near)
    .sort((a, b) => Math.abs(a.height - height) - Math.abs(b.height - height))[0]
  if (!best) return undefined
  const off = Math.abs(best.height - height)
  if (top && near(top) && Math.abs(top.height - best.height) < 1e-6) return { stands: id, off }
  return best.name === undefined ? undefined : { stands: `${id}/${best.name}`, off }
}
