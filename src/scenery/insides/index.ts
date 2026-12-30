/**
 * What a house from a style lacks inside: walls, doors and stairs. A step over the finished house, the same for all styles. All
 * that one sees from outside stays as it is.
 */
import { bounds, groundFloor, pointInPolygon, wallPoint } from '../../house/plan.js'
import { isFurnished } from '../../house/rooms.js'
import { stairsRise } from '../../house/stairs.js'
import type { Floor, House, P2, Rect, Room } from '../../house/schema.js'
import type { Steps } from '../../steps.js'
import { SLEEPING } from '../homes/kinds.js'
import type { Wishes } from '../schema.js'
import { chance, mm, reach } from '../dice.js'
import { isUse, type Use, USES } from '../uses.js'
import { connect, heightIn } from './doors.js'
import { type Place, placesOf, type Storey } from './frames.js'
import { fixedOf, homeIn, isOfFlats, type Level } from './home.js'
import type { Inner } from './purpose.js'
import { Names, named } from './rooms.js'
import { fitsInMiddle, hasRoomFor, isBusiness, shopParts } from './business.js'
import { outlineOf, type Shell, shellOf } from './shell.js'
import { THIN } from './walls.js'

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

export interface Stacked {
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
    // From a shop no door leads to those who live beside it.
    const near = isBusiness(room)
      ? []
      : groups.filter((group) => group.some((one) => !isBusiness(one) && areBeside(floor, one, room)))
    for (const one of near) groups.splice(groups.indexOf(one), 1)
    groups.push([...near.flat(), room])
  }
  return groups
}

/** So much of what is over it has to be over a room for the stairs to go on. */
const SMALLEST = 12
/** The same of what is nothing but the way up. */
const SMALLEST_WAY = 6

/** Metres from floor to floor that stairs can go. */
const LOW = 2
const HIGH = 5

function unitsOf(house: House, ground: Floor): Unit[] {
  const above = house.floors.slice(house.floors.indexOf(ground) + 1)
  const groups = new Map(above.map((floor) => [floor, groupsOf(floor)]))
  return groupsOf(ground).map((group) => {
    if (isBusiness(group[0]!)) return { column: [{ floor: ground, room: group[0]!, group }] }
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
        .filter((one) => shared(one, below) >= (under === ground && isWayUp(ground, below) ? SMALLEST_WAY : SMALLEST))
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

/** Metres: what is narrower beside a shop is where one goes up. */
const WAY = 3.4
function isWayUp(ground: Floor, { outline }: Room): boolean {
  const [w, s, e, n] = bounds(outline)
  return Math.min(e - w, n - s) < WAY && ground.rooms.some(isBusiness)
}

/** What rooms are that nobody divides, such as round ones, from the largest to the smallest. */
const PLAIN = ['living', 'kitchen', 'bedroom', 'bath'] as const
function asTheyAre(floor: Floor, group: readonly Room[]): Inner[] {
  const rooms = group.toSorted((a, b) => sizeOf(b) - sizeOf(a))
  return rooms.map((room, i) => ({ floor, room, kind: 'room', level: 0, is: PLAIN[i] ?? 'storeroom' }))
}

/** The stairs, walls and rooms of one unit. */
function* build(house: House, { column }: Unit, names: Names, seed: string, wishes: Wishes): Steps<Inner[]> {
  const [{ floor: ground, group }] = column
  const front = frontDoor(ground, group)
  const all: Inner[] = []
  const storeys: (Storey & Stacked)[] = []
  for (const { floor, room, group } of column) {
    const shell = shellOf(floor, room, (id) => id === front?.id)
    if (!shell) break
    // One comes from the room before it.
    if (floor === ground && front && front.room !== room)
      for (const hole of shell.holes) if (hole.kind === 'room') hole.isWayIn = true
    const high = floor === ground ? undefined : underRoof(house, floor, room)
    const isWay = floor === ground && column.length > 1 && isWayUp(ground, room)
    storeys.push({ floor, room, group, shell, ...(high && { high }), ...(isWay && { isWay }) })
    if (high) break
  }
  if (!storeys[0]) return asTheyAre(ground, group)
  // In a small house the stairs may go up from the living room.
  const total = storeys.reduce((sum, { room, high }) => sum + (high ? 0 : sizeOf(room)), 0)
  if (total < OPEN && chance(seed, 'open stairs') < 0.35) storeys[0].isOpen = true
  const areFlats = isOfFlats(storeys, wishes)
  if (areFlats) for (const one of storeys) if (sizeOf(one.room) > FLAT) one.areFlats = true

  // So small a room behind the front door is where one takes off one's shoes.
  const porch = front && front.room !== storeys[0].room && sizeOf(front.room) < PORCH ? front.room : undefined
  // Over a shop the home begins one storey up.
  const lowest = storeys[0].isWay ? 1 : 0
  let count = storeys.length
  const riseOf = (some: typeof storeys) =>
    Math.max(...some.slice(0, -1).map(({ floor }) => stairsRise(house, floor.id)!))
  let places: Place[] = []
  for (; count > 1 && !places.length; count--) {
    const some = storeys.slice(0, count)
    places = yield* placesOf(some, riseOf(some))
    if (places.length) break
  }
  const reached = storeys.slice(0, places.length ? count : 1)
  const levels = reached.flatMap((one, i): Level[] => {
    if (one.high || one.isWay) return []
    // Upstairs there may be rooms beside it, too.
    const others = one.group.filter((room) => room !== one.room && room !== porch)
    const fixed = others.map((room) => fixedOf(one.floor, room, one.shell, !i && room === front?.room))
    return [{ ...one, level: i - lowest, others, fixed }]
  })
  const isLived = levels.length > 0
  const planned = (some: Place[]) =>
    homeIn(
      levels,
      some.length ? some.map((one) => ({ ...one, storeys: one.storeys.slice(lowest) })) : undefined,
      seed,
      wishes,
      areFlats,
    )
  let home = isLived ? yield* planned(places) : undefined
  if (home?.lacks && places.length && !lowest) {
    // What one needs comes before the hall at the front door.
    const others = yield* placesOf(reached, riseOf(reached), true)
    const other = yield* planned(others)
    if (other.lacks < home.lacks) [home, places] = [other, others]
  }
  if (places.length) {
    const { position, rotation, size, isMirrored } = places[home?.place ?? 0]!.stairs
    for (const { floor } of reached.slice(0, -1))
      house.objects.push({
        id: names.take('stairs'),
        type: 'windingstairs',
        floor: floor.id,
        position,
        rotation,
        size: [...size, stairsRise(house, floor.id)!],
        ...(isMirrored && { turn: -180 }),
      })
  }
  for (const [i, { floor, room, group, high, isWay }] of reached.entries()) {
    const level = Math.max(0, i - lowest)
    const at = levels.findIndex((one) => one.floor === floor)
    if (at < 0) {
      const kind = high ? 'attic' : isWay ? 'hall' : 'room'
      all.push({ floor, room, kind, level, isFirst: true })
      // The roof over a wing, or what lies between the street and the way up.
      if (high || isWay)
        for (const beside of group)
          if (beside !== room && beside !== porch) all.push({ floor, room: beside, kind, level })
      continue
    }
    const { shell, others } = levels[at]!
    const { frame, hub, kind, rooms, fixed } = home!.storeys[at]!
    const made = frame ? divide(floor, room, shell, [frame.hub, ...rooms.map(({ rect }) => rect)], names) : [room]
    const inner = made.map((one, k): Inner => {
      const is = k ? rooms[k - 1]!.kind : frame ? hub : kind
      const flat = k ? rooms[k - 1]!.flat : undefined
      return {
        ...{ floor, room: one, level, kind: is ? 'room' : 'hall' },
        ...(is && { is }),
        ...(flat !== undefined && { flat }),
        ...(!k && { isFirst: true }),
      }
    })
    // The rooms of a flat all have a way in, only its first one comes from the landing.
    for (const [k, { by, flat }] of rooms.entries())
      if (by !== undefined || flat === undefined) inner[k + 1]!.by = inner[by === undefined ? 0 : by + 1]!
    all.push(...inner)
    for (const [k, beside] of others.entries()) {
      const isAttic = i > 0 && underRoof(house, floor, beside)
      all.push({ floor, room: beside, level, ...(isAttic ? { kind: 'attic' } : { kind: 'room', is: fixed[k]! }) })
    }
  }
  if (porch) all.push({ floor: ground, room: porch, kind: 'hall', level: 0 })
  // Over a shop the first storey of the home is at level 0, too, and has its own way in: the stairs.
  const start = front && all.find(({ room, floor }) => floor === ground && isIn(ground, front.id, room))
  if (start) {
    for (const one of all) if (one.floor === ground) delete one.isFirst
    start.isFirst = true
  }
  return all
}

/** Square metres of a house whose stairs may be in the living room, and of a storey with more than one flat. */
const OPEN = 130
const FLAT = 135
/** Square metres: a room that is no larger is none to live in. */
const PORCH = 7.5

/** The rooms of what somebody has there besides living in it. They are named at once. */
function business(house: House, { column: [{ floor, room, group }] }: Unit, seed: string, names: Names): Inner[] {
  const front = frontDoor(floor, group)
  const shell = shellOf(floor, room, (id) => id === front?.id)
  const { use } = room
  // A word nobody knows, or no room for it: it stays an empty room, as the style has made it.
  if (!isUse(use) || !(shell ? hasRoomFor(use, shell) : fitsInMiddle(use, floor, room)))
    return [{ floor, room, kind: 'room', level: 0, isFirst: true }]
  const { name, room: own, back }: Use = USES[use]
  const parts = shell && shopParts(use, shell)
  const rooms = shell && parts && parts.length > 1 ? divide(floor, room, shell, parts, names) : [room]
  for (const [i, one] of rooms.entries()) {
    const { id, ...rest } = i ? back : { id: use, name, ...own }
    Object.assign(one, rest, { id: names.take(id) })
    if (one.from !== undefined) one.seed = `${seed}/${one.id}`
  }
  return rooms.map((one, i) => ({ floor, room: one, kind: 'room', level: 0, ...(!i && { isFirst: true as const }) }))
}

const isIn = (floor: Floor, id: string, { outline }: Room): boolean =>
  floor.walls.some((wall) =>
    wall.openings.some(
      (one) => one.id === id && [0.3, -0.3].some((off) => pointInPolygon(wallPoint(wall, one.at, off), outline)),
    ),
  )

/** What each of several homes in a house does for the wishes, which are for all of them together: the largest one the most. */
function shareOf(wishes: Wishes, sizes: readonly number[], i: number): Wishes {
  const at = sizes.filter((size, k) => size > sizes[i]! || (size === sizes[i] && k < i)).length
  const part = (count: number, nth = at) => Math.floor(count / sizes.length) + Number(nth < count % sizes.length)
  const { bedrooms, baths, rooms = [], ...others } = wishes
  // Who sleeps there is shared out with the number of bedrooms, each home as many as it has.
  let mine = at ? [] : rooms
  if (bedrooms !== undefined) {
    const sleeping = rooms.filter((id) => SLEEPING.includes(id))
    const before = sizes.slice(0, at).reduce((sum, _, nth) => sum + part(bedrooms, nth), 0)
    mine = [
      ...mine.filter((id) => !SLEEPING.includes(id)),
      ...sleeping.slice(before, at === sizes.length - 1 ? undefined : before + part(bedrooms)),
    ]
  }
  return {
    ...(!at && others),
    ...(mine.length && { rooms: mine }),
    ...(bedrooms !== undefined && { bedrooms: part(bedrooms) }),
    ...(baths !== undefined && { baths: part(baths) }),
  }
}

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
  const isShop = ({ column: [{ room }] }: Unit) => isBusiness(room)
  const homes = units.filter((unit) => !isShop(unit))
  const areWays = homes.map(({ column: [{ room }, ...more] }) => more.length > 0 && isWayUp(ground, room))
  const sizes = homes.map(({ column }) => column.reduce((sum, { room }) => sum + sizeOf(room), 0))
  const inners: Inner[][] = []
  for (const [i, unit] of homes.entries())
    inners.push(yield* build(house, unit, names, seed, shareOf(wishes, sizes, i)))
  // A shop has its name before those who live there call a room like that.
  const shops = units.filter(isShop).map((unit) => business(house, unit, seed, names))
  named(inners, seed, names)
  inners.push(...shops)
  for (const [i, inner] of inners.entries()) yield* connect(house, inner, names, areWays[i])
  return house
}
