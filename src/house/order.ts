/**
 * The order in which a house or a piece would be built, for whoever shows it rising. It is worked out from what is there
 * and never stored, and it knows no seconds: `at` is a share of the whole, and a host with a clock of its own takes the
 * list.
 */
import { isAtHouse } from './at-house.js'
import { CATALOG } from './catalog.js'
import { isModel } from './model.js'
import { frontDoors } from './names.js'
import { houseBounds, inOrder, middleIn, openingPoint, pointInPolygon } from './plan.js'
import { liftOf, readStands } from './rests.js'
import type { Floor, House, HouseObject, Line, P2, Part, Roof, RoofItem, Room, Wall } from './schema.js'
import { isStairs } from './stairs.js'

/** One thing in such an order. */
export interface BuildStep {
  /** Its id. Of a part its name, or its number from 1 where it has none; of a tree, which has no id, its number from 0. */
  id: string
  /** What it is: in a house as `find` says it, which is also how what was built of it is marked. */
  kind: string
  /** The work it is part of. */
  step: string
  /**
   * The share of the whole from which on it is there: above 0, and 1 for the last one. Each takes as long beside the others
   * as such a thing does: a roof longer than a chair, a house longer than a lamp.
   */
  at: number
}

/** The work on a house, in its order. */
export const HOUSE_WORK = [
  'slab',
  'walls',
  'openings',
  'stairs',
  'roof',
  'facade',
  'lines',
  'inside',
  'garden',
] as const

export interface HouseStep extends BuildStep {
  kind: 'zone' | 'room' | 'wall' | 'opening' | 'roof' | 'roofItem' | 'object' | 'line'
  step: (typeof HOUSE_WORK)[number]
  /** The storey it is built with, of what belongs to one. */
  floor?: string
}

/** Each is there once it is done: after its own share of all the work, so the first above 0 and the last at 1. */
export function timed<T extends Omit<BuildStep, 'at'>>(
  steps: readonly T[],
  takes: (step: T) => number,
): (T & { at: number })[] {
  let done = 0
  const ends = steps.map((step) => (done += takes(step)))
  return steps.map((step, i) => ({ ...step, at: ends[i]! / done }))
}

/** How long a thing of a house takes beside a piece of furniture. */
const TAKES: Record<HouseStep['kind'], number> = {
  room: 2,
  wall: 2,
  opening: 1,
  roof: 6,
  roofItem: 1,
  object: 1,
  line: 1,
  zone: 1,
}

/** The catalog type a thing is built as: of a piece of one's own the one it names. */
const typeOf = ({ type, as }: HouseObject): string => as ?? type

type Key = readonly (number | string)[]

function compare(a: Key, b: Key): number {
  for (const [i, one] of a.entries()) if (one !== b[i]) return one < b[i]! ? -1 : 1
  return 0
}

/** By their keys, one after the other. The last one is the id: nothing is left to the order of the file. */
export const sortedBy = <T>(list: readonly T[], key: (one: T) => Key): T[] =>
  list
    .map((one) => ({ one, key: key(one) }))
    .sort((a, b) => compare(a.key, b.key))
    .map(({ one }) => one)

/**
 * Grows with the angle around the origin, from 0 in the east over the north to 4 all the way round. It needs no tangent,
 * so it is the same number in every engine.
 */
function turnOf(x: number, y: number): number {
  const east = x / (Math.abs(x) + Math.abs(y) || 1)
  return y >= 0 ? 1 - east : 3 + east
}

/** What the order of a house goes by: its front door, and its middle to go around. */
interface Site {
  door: P2
  middle: P2
  /** Where the way around begins. */
  start: number
}

const middleOf = ({ from, to }: Wall): P2 => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]

function siteOf(house: House): Site {
  const [w, s, e, n] = houseBounds(house)
  const middle: P2 = [(w + e) / 2, (s + n) / 2]
  const from = ([x, y]: P2) => turnOf(x - middle[0], y - middle[1])
  // Of several that are as good the first by its id, not the first of the file.
  const id = frontDoors(house).toSorted()[0]
  for (const { walls } of house.floors)
    for (const wall of walls) {
      const door = wall.openings.find((opening) => opening.id === id)
      // The wall with the door in it is the first.
      if (door) return { door: openingPoint(wall, door), middle, start: from(middleOf(wall)) }
    }
  // Without a door the front is in the south, as that of a thing.
  const door: P2 = [middle[0], s]
  return { door, middle, start: from(door) }
}

/**
 * How far around the house a point is, against the clock from the front door. What is a hair before it begins there, too:
 * a wall above that of the door.
 */
function around({ middle, start }: Site, [x, y]: P2): number {
  const turn = (turnOf(x - middle[0], y - middle[1]) - start + 4) % 4
  return turn > 3.999 ? 0 : turn
}

/** How far a point is from the front door, squared: only to tell what is nearer. */
const far = ({ door }: Site, [x, y]: P2): number => (x - door[0]) * (x - door[0]) + (y - door[1]) * (y - door[1])

/** How far the nearest edge of an outline is from the front door, squared and to a millimetre; 0 for one the door is in. */
function off(site: Site, outline: P2[]): number {
  if (pointInPolygon(site.door, outline)) return 0
  const [x, y] = site.door
  const edges = outline.map(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    return far(site, [ax + dx * t, ay + dy * t])
  })
  return Math.round(Math.min(...edges) * 1e6) / 1e6
}

/** From the front door outwards: what begins there first, then by its middle. */
const outwards = (site: Site, { outline, id }: { outline: P2[]; id: string }): Key => [
  off(site, outline),
  far(site, middleIn(outline)),
  id,
]

/** Slabs are laid from the front door inwards: the room one comes into first. */
const roomsOf = (floor: Floor, site: Site): Room[] => sortedBy(floor.rooms, (room) => outwards(site, room))

/** Outer walls go up once around the house, those inside from the front door inwards. */
const wallsOf = (floor: Floor, site: Site): Wall[] => [
  ...sortedBy(
    floor.walls.filter((wall) => wall.exterior),
    (wall) => [around(site, middleOf(wall)), wall.id],
  ),
  ...sortedBy(
    floor.walls.filter((wall) => !wall.exterior),
    (wall) => [far(site, middleOf(wall)), wall.id],
  ),
]

/** The lower roof first, of two as high the larger one. */
const roofsOf = ({ roofs }: House): Roof[] =>
  sortedBy(roofs, ({ eaves, rect: [w, s, e, n], id }) => [eaves, -(e - w) * (n - s), id])

/** What is of stone before what is of glass, and that before what lies on the tiles. */
const ITEMS: RoofItem['type'][] = ['chimney', 'skylight', 'solar']
const itemsOf = (roof: Roof): RoofItem[] =>
  sortedBy(roof.items, ({ type, position: [x, y], id }) => [ITEMS.indexOf(type), x, y, id])

/** Pipes before cables, as on a site. */
const PIPES_FIRST: Line['type'][] = ['waste', 'cold', 'warm', 'heating', 'power', 'network']
const linesOf = (house: House, site: Site): Line[] =>
  sortedBy(house.lines ?? [], ({ floor, type, path, id }) => [
    house.floors.findIndex((one) => one.id === floor),
    PIPES_FIRST.indexOf(type),
    path[0] ? far(site, [path[0][0], path[0][1]]) : 0,
    id,
  ])

/** The thing another one stands on. */
const baseOf = ({ stands }: HouseObject) => (stands === undefined ? undefined : readStands(stands).id)

/** What stands on a thing comes right after it, and what stands on that after it in turn. */
function withRiders(list: readonly HouseObject[]): HouseObject[] {
  const ids = new Set(list.map(({ id }) => id))
  const riders = new Map<string, HouseObject[]>()
  for (const one of list) {
    const base = baseOf(one)
    if (base !== undefined) riders.set(base, [...(riders.get(base) ?? []), one])
  }
  const out: HouseObject[] = []
  const seen = new Set<string>()
  const add = (one: HouseObject): void => {
    if (seen.has(one.id)) return
    seen.add(one.id)
    out.push(one)
    for (const rider of riders.get(one.id) ?? []) add(rider)
  }
  for (const one of list) if (!ids.has(baseOf(one) ?? '')) add(one)
  // Two that are said to stand on each other.
  for (const one of list) add(one)
  return out
}

/**
 * Room by room from the front door inwards. In a room what lies on the floor comes first, then what stands on it, then
 * what hangs on a wall and what hangs from the ceiling.
 */
function insideOf(house: House, floor: Floor, site: Site): HouseObject[] {
  const rooms = roomsOf(floor, site)
  const tier = (object: HouseObject) => {
    const entry = CATALOG[typeOf(object)]
    if (entry?.stands === 'ceiling') return 3
    return liftOf(house, object) > 0.05 ? 2 : entry?.flat ? 0 : 1
  }
  const things = house.objects.filter((object) => object.floor === floor.id && !isStairs(typeOf(object)))
  return withRiders(
    sortedBy(things, (object) => {
      // Of two rooms that lie over each other the one that is built first.
      const room = rooms.findIndex(({ outline }) => pointInPolygon(object.position, outline))
      return [room < 0 ? rooms.length : room, tier(object), far(site, object.position), object.id]
    }),
  )
}

/**
 * What is fixed to the house outside: pieces of one's own at its walls, such as beams and a porch, and what hangs there. One
 * from a file is of one's own before it is filled, too.
 */
const isFixed = (house: House, object: HouseObject): boolean =>
  (object.type === 'custom' || CATALOG[object.type]?.stands === 'hung') && isAtHouse(house, object)

/**
 * Which of the things outside come with the house. What stands on another one comes when that does, down to the one on
 * the ground: a pot on a bench at the wall is of the garden as its bench.
 */
function fixedOf(house: House, outside: readonly HouseObject[]): Set<string> {
  const things = new Map(outside.map((one) => [one.id, one]))
  const bottom = (one: HouseObject, seen: Set<string>): HouseObject => {
    const base = things.get(baseOf(one) ?? '')
    return base && !seen.has(one.id) ? bottom(base, seen.add(one.id)) : one
  }
  return new Set(outside.filter((one) => isFixed(house, bottom(one, new Set()))).map(({ id }) => id))
}

/**
 * The order in which a house would be built, every thing of it once: storey by storey its slab, its walls, their windows
 * and doors and the stairs up, then the roofs, what is fixed to the house outside, cables and pipes, what stands inside,
 * and the garden last. Within each of these it goes around the house or from the front door inwards, never by the order of
 * the file. Floors, fuses, plans to draw over and films are nothing one builds: they are not in it.
 *
 * It is the order of the house it is given, so take it from the one that is drawn, filled as that one is: a room that
 * furnishes itself has its things only then, and a piece from a file without a size counts as half a metre wide until it is
 * filled, which can decide whether it is fixed to the house.
 */
export function buildOrder(written: House): HouseStep[] {
  // A house from when a cellar came last: its storeys from the bottom, as a store has them.
  const house = inOrder(written)
  const site = siteOf(house)
  const steps: Omit<HouseStep, 'at'>[] = []
  const add = (step: HouseStep['step'], kind: HouseStep['kind'], things: readonly { id: string }[], floor?: string) => {
    for (const { id } of things) steps.push({ id, kind, step, ...(floor !== undefined && { floor }) })
  }
  const known = new Set(house.floors.map(({ id }) => id))
  const outside = house.objects.filter(({ floor }) => floor === undefined)
  const fixed = fixedOf(house, outside)
  for (const floor of house.floors) {
    const walls = wallsOf(floor, site)
    const stairs = house.objects.filter((object) => object.floor === floor.id && isStairs(typeOf(object)))
    add('slab', 'room', roomsOf(floor, site), floor.id)
    add('walls', 'wall', walls, floor.id)
    add(
      'openings',
      'opening',
      walls.flatMap((wall) => sortedBy(wall.openings, ({ at, id }) => [at, id])),
      floor.id,
    )
    add(
      'stairs',
      'object',
      sortedBy(stairs, ({ position, id }) => [far(site, position), id]),
      floor.id,
    )
  }
  for (const roof of roofsOf(house)) {
    add('roof', 'roof', [roof])
    add('roof', 'roofItem', itemsOf(roof))
  }
  add(
    'facade',
    'object',
    withRiders(
      sortedBy(
        outside.filter(({ id }) => fixed.has(id)),
        ({ position, id }) => [around(site, position), id],
      ),
    ),
  )
  add('lines', 'line', linesOf(house, site))
  for (const floor of house.floors) add('inside', 'object', insideOf(house, floor, site), floor.id)
  // On a storey that isn't there: the house is wrong, but all of it is in the order.
  add(
    'inside',
    'object',
    sortedBy(
      house.objects.filter(({ floor }) => floor !== undefined && !known.has(floor)),
      ({ id }) => [id],
    ),
  )
  add(
    'garden',
    'zone',
    sortedBy(house.scene.zones, (zone) => outwards(site, zone)),
  )
  const free = outside.filter(({ id }) => !fixed.has(id))
  add('garden', 'object', withRiders(sortedBy(free, ({ position, id }) => [far(site, position), id])))
  return timed(steps, ({ kind, step }) => (step === 'stairs' ? 2 : TAKES[kind]))
}

/** What a part is called in the order of its piece: its name, or its number from 1. */
export const partName = (part: Part, index: number): string => part.name ?? String(index + 1)

/**
 * The parts of a piece in the order of its list, which is that in which its file gave them back: what a file puts on a
 * piece comes after the piece's own parts. Parts of the same name come together, and so does one without a name with one
 * that is named as its number. A finished model has none: it is there as a whole.
 */
export function partOrder({ parts = [], from }: Pick<HouseObject, 'parts' | 'from'>): BuildStep[] {
  if (isModel(from)) return []
  const names = [...new Set(parts.map(partName))]
  return timed(
    names.map((id) => ({ id, kind: 'part', step: 'part' })),
    () => 1,
  )
}
