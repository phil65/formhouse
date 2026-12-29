/**
 * What a house from a style lacks inside: walls, doors and stairs. A step over the finished house, the same for all styles. All
 * that one sees from outside stays as it is.
 */
import { bounds, groundFloor, pointInPolygon, wallPoint } from '../../house/plan.js'
import { isFurnished } from '../../house/rooms.js'
import { stairsRise } from '../../house/stairs.js'
import type { Floor, House, P2, Rect, Room } from '../../house/schema.js'
import type { Steps } from '../../steps.js'
import type { Wishes } from '../schema.js'
import { mm, reach } from '../dice.js'
import { connect, heightIn } from './doors.js'
import { FEW, layoutOf, partsOf, type Storey, THIN } from './layout.js'
import type { Inner } from './purpose.js'
import { Names, purposes } from './rooms.js'
import { outlineOf, type Shell, shellOf } from './shell.js'
import { needsOf } from './wishes.js'

/**
 * Whether somebody has thought of the inside already: stairs, doors between rooms, things in them, or files that furnish them.
 * What is in a tent, which has no walls, only its style knows.
 */
export const hasInside = ({ floors, objects }: House): boolean =>
  floors.every(({ walls }) => !walls.length) ||
  objects.some(({ floor }) => floor !== undefined) ||
  floors.some(
    ({ walls, rooms }) =>
      rooms.some(isFurnished) || walls.some(({ exterior, openings }) => !exterior && openings.length > 0),
  )

interface Stacked {
  floor: Floor
  room: Room
  /** That room and those beside it. */
  group: Room[]
}
/** The rooms over and beside each other that one gets to from one front door. */
interface Unit {
  /** The one with the stairs, storey by storey from the ground. */
  column: [Stacked, ...Stacked[]]
}

const sizeOf = ({ outline }: Room) => {
  const [w, s, e, n] = bounds(outline)
  return (e - w) * (n - s)
}
const shared = (a: Room, b: Room) => {
  const [p, q] = [bounds(a.outline), bounds(b.outline)]
  const across = Math.min(p[2], q[2]) - Math.max(p[0], q[0])
  const deep = Math.min(p[3], q[3]) - Math.max(p[1], q[1])
  return across > 0 && deep > 0 ? across * deep : 0
}
/** Whether a wall of the house is between them that both share. */
const areBeside = ({ walls }: Floor, a: Room, b: Room) =>
  walls.some((wall) => {
    if (wall.exterior) return false
    const long = reach(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1])
    const sides = [0.2, -0.2].map((off) => wallPoint(wall, long / 2, off))
    return [sides, sides.toReversed()].some(([p, q]) => pointInPolygon(p!, a.outline) && pointInPolygon(q!, b.outline))
  })

const isClosed = (room: Room) => !room.open && room.outline.length > 2

/** The rooms of a storey that belong together. */
function groupsOf(floor: Floor): Room[][] {
  const groups: Room[][] = []
  for (const room of floor.rooms.filter(isClosed)) {
    const near = groups.filter((group) => group.some((one) => areBeside(floor, one, room)))
    for (const one of near) groups.splice(groups.indexOf(one), 1)
    groups.push([...near.flat(), room])
  }
  return groups
}

/** So much of what is over it has to be over a room for the stairs to go on. */
const SMALLEST = 12

/** Metres from floor to floor that stairs can go. */
const LOW = 2
const HIGH = 5

function unitsOf(house: House, ground: Floor): Unit[] {
  const above = house.floors.slice(house.floors.indexOf(ground) + 1)
  const groups = new Map(above.map((floor) => [floor, groupsOf(floor)]))
  return groupsOf(ground).map((group) => {
    // Under the most of what is above.
    const over = above[0]?.rooms.filter(isClosed) ?? []
    const best = group.toSorted((a, b) => {
      const by = (room: Room) => Math.max(0, ...over.map((one) => shared(room, one)))
      return by(b) - by(a) || sizeOf(b) - sizeOf(a)
    })[0]!
    const column: Unit['column'] = [{ floor: ground, room: best, group }]
    for (const floor of above) {
      const { room: below, floor: under } = column.at(-1)!
      // A storey beside this one, or a void: no stairs lead there.
      const rise = stairsRise(house, under.id) ?? 0
      if (rise < LOW || rise > HIGH) break
      const free = groups.get(floor)!
      const room = free
        .flat()
        .filter((one) => shared(one, below) >= SMALLEST)
        .toSorted((a, b) => shared(b, below) - shared(a, below))[0]
      if (!room) break
      // What lies over two of them belongs to the first.
      const [mine] = free.splice(
        free.findIndex((one) => one.includes(room)),
        1,
      )
      column.push({ floor, room, group: mine! })
    }
    return { column }
  })
}

/** Where the roof comes down into a storey so that much of it is of no use: how high it is at each point. */
function underRoof(house: House, floor: Floor, { outline }: Room): ((p: P2) => number) | undefined {
  const high = heightIn(house, floor)
  const [w, s, e, n] = bounds(outline)
  const at = [0.15, 0.5, 0.85]
  const isLow = at.some((a) =>
    at.some((b) => high([w + (e - w) * a, s + (n - s) * b]) < Math.min(1.9, floor.height - 0.2)),
  )
  return isLow ? high : undefined
}

/** So small a house of one storey stays one room. */
const ONE_ROOM = 34

type Line = [from: P2, to: P2]

/** The walls between these rectangles, each as long as it goes straight on. */
function linesOf(rects: readonly Rect[]): Line[] {
  const all: Line[] = []
  for (const across of [0, 1] as const) {
    const [low, high] = across ? ([1, 3] as const) : ([0, 2] as const)
    const [from, to] = across ? ([0, 2] as const) : ([1, 3] as const)
    const places = new Map<number, [number, number][]>()
    for (const a of rects)
      for (const b of rects) {
        const span: [number, number] = [Math.max(a[from], b[from]), Math.min(a[to], b[to])]
        if (Math.abs(a[high] - b[low]) > 0.005 || span[1] - span[0] < 0.05) continue
        places.set(mm(a[high]), [...(places.get(mm(a[high])) ?? []), span])
      }
    for (const [at, spans] of places) {
      const joined: [number, number][] = []
      for (const [start, end] of spans.sort((a, b) => a[0] - b[0])) {
        const last = joined.at(-1)
        if (last && start - last[1] < 0.01) last[1] = Math.max(last[1], end)
        else joined.push([start, end])
      }
      all.push(...joined.map(([a, b]): Line => (across ? [[a, at], [b, at]] : [[at, a], [at, b]]))) // prettier-ignore
    }
  }
  return all
}

/** The rooms of a storey as they are after it was divided; the first one has the stairs. */
function divide(floor: Floor, room: Room, shell: Shell, rects: readonly Rect[], names: Names): Room[] {
  floor.walls.push(
    ...linesOf(rects).map(([from, to]) => ({
      id: names.take(`${floor.id}-inner`),
      from,
      to,
      thickness: THIN,
      exterior: false,
      openings: [],
    })),
  )
  const rooms = rects.map((rect) => ({ ...structuredClone(room), outline: outlineOf(rect, shell, room.outline) }))
  floor.rooms.splice(floor.rooms.indexOf(room), 1, ...rooms)
  return rooms
}

/** The door nearest to the street. */
function frontDoor({ walls }: Floor, group: readonly Room[]): { id: string; room: Room } | undefined {
  const all = walls.flatMap((wall) => {
    if (!wall.exterior) return []
    return wall.openings.flatMap((one) => {
      const room = group.find(({ outline }) =>
        [0.3, -0.3].some((off) => pointInPolygon(wallPoint(wall, one.at, off), outline)),
      )
      const isDoor = one.type === 'door' || one.type === 'glassdoor' || one.type === 'passage'
      return room && isDoor
        ? [{ id: one.id, room, far: wallPoint(wall, one.at)[1] + (one.type === 'door' ? 0 : 100) }]
        : []
    })
  })
  return all.toSorted((a, b) => a.far - b.far)[0]
}

/** The stairs and walls of one unit; what its rooms are is not decided yet. */
function* build(house: House, { column }: Unit, names: Names, wishes: Wishes): Steps<Inner[]> {
  const [{ floor: ground, group }] = column
  const front = frontDoor(ground, group)
  const all: Inner[] = []
  const storeys: (Omit<Storey, 'need'> & Stacked)[] = []
  for (const { floor, room, group } of column) {
    const shell = shellOf(floor, room, (id) => id === front?.id)
    if (!shell) break
    // One comes from the room before it.
    if (floor === ground && front && front.room !== room)
      for (const hole of shell.holes) if (hole.kind === 'room') hole.isWayIn = true
    const high = floor === ground ? undefined : underRoof(house, floor, room)
    storeys.push({ floor, room, group, shell, ...(high && { high }) })
    if (high) break
  }
  const needs = needsOf(
    storeys.flatMap(({ room, high }) => (high ? [] : [sizeOf(room)])),
    wishes,
  )
  // Under the roof there is nothing to divide.
  const needed = storeys.map((one, i): Storey => ({ ...one, need: needs[i] ?? { rooms: FEW, large: 0, small: 0 } }))
  let count = storeys.length
  let layout
  for (; count > 1 && !layout; count--) {
    const rises = storeys.slice(0, count - 1).map(({ floor }) => stairsRise(house, floor.id)!)
    layout = yield* layoutOf(needed.slice(0, count), Math.max(...rises))
    if (layout) break
  }
  const done = new Set<Room>()
  if (layout)
    for (const [i, one] of storeys.slice(0, count).entries()) {
      const { floor, room, shell, high } = one
      const { position, rotation, size, isMirrored } = layout.stairs
      const parts = layout.storeys[i]
      const isLast = i === count - 1
      if (!isLast)
        house.objects.push({
          id: names.take('stairs'),
          type: 'windingstairs',
          floor: floor.id,
          position,
          rotation,
          size: [...size, stairsRise(house, floor.id)!],
          ...(isMirrored && { turn: -180 }),
        })
      const rooms = parts ? divide(floor, room, shell, [parts.hall, ...parts.parts], names) : [room]
      for (const [k, made] of rooms.entries()) {
        const kind = high ? 'attic' : k || !parts ? 'room' : 'hall'
        all.push({ floor, room: made, kind, level: i, ...(!k && { isFirst: true as const }) })
      }
      done.add(room)
      // Upstairs there may be rooms beside it, too.
      if (i)
        for (const beside of one.group)
          if (beside !== room)
            all.push({ floor, room: beside, kind: underRoof(house, floor, beside) ? 'attic' : 'room', level: i })
    }
  else if (storeys[0]) {
    const { floor, room, shell } = storeys[0]
    const parts = sizeOf(room) >= ONE_ROOM ? partsOf(shell, needed[0]!.need) : []
    const rooms = parts.length > 1 ? divide(floor, room, shell, parts, names) : [room]
    for (const made of rooms) all.push({ floor, room: made, kind: 'room', level: 0 })
    done.add(room)
  }
  for (const room of group) if (!done.has(room)) all.push({ floor: ground, room, kind: 'room', level: 0 })
  const start = front && all.find(({ room, level }) => level === 0 && isIn(ground, front.id, room))
  if (start) {
    for (const one of all) if (one.level === 0) delete one.isFirst
    start.isFirst = true
  }
  return all
}
const isIn = (floor: Floor, id: string, { outline }: Room): boolean =>
  floor.walls.some((wall) =>
    wall.openings.some(
      (one) => one.id === id && [0.3, -0.3].some((off) => pointInPolygon(wallPoint(wall, one.at, off), outline)),
    ),
  )

/**
 * The house with inner walls, doors, stairs and rooms that say what they are for. `seed`: another one is another household.
 * One that has an inside of its own keeps that. `unmet` tells which of the wishes haven't come true.
 */
export function* withInside(given: House, seed: string, wishes: Wishes = {}): Steps<House> {
  const house = structuredClone(given)
  const ground = groundFloor(house)
  if (!ground || hasInside(house)) return house
  const names = new Names(house)
  const units = unitsOf(house, ground)
  const sizes = units.map(({ column }) => column.reduce((sum, { room }) => sum + sizeOf(room), 0))
  const largest = sizes.indexOf(Math.max(...sizes))
  const inners: Inner[][] = []
  for (const [i, unit] of units.entries()) inners.push(yield* build(house, unit, names, i === largest ? wishes : {}))
  purposes(inners, seed, names, wishes)
  for (const inner of inners) connect(house, inner, names)
  return house
}
