/** Doors between the rooms, so that one gets into each of them from where one comes into the storey. */
import { stepOffs } from '../../house/blocked.js'
import { stairsGround } from '../../house/stairs.js'
import { roofAt } from '../../house/roof.js'
import { bounds, floorElevation, pointInPolygon, wallJunctions, wallLength, wallPoint } from '../../house/plan.js'
import { Ways } from '../../house/ways.js'
import type { Floor, House, HouseObject, Opening, P2, Room, Wall } from '../../house/schema.js'
import type { Steps } from '../../steps.js'
import { cm } from '../dice.js'
import { openingRooms } from '../../house/place.js'
import { wayCost } from '../homes/judge.js'
import type { KindName } from '../homes/kinds.js'
import { DOORWAY } from './walls.js'
import type { Inner } from './purpose.js'
import type { Names } from './rooms.js'

const WIDE = 0.86
const HIGH = 2.05
const STEP = 0.05
/** So little of a wall will do for a door where there is no more. */
const TIGHT = 0.95
/** Metres before a door where one has to stand. */
const BEFORE = [0.15, 0.45, 0.75]

/** How high a door is on this storey. */
const doorIn = (floor: Floor) => Math.min(HIGH, cm(floor.height - 0.15))

/** Part of a wall with the same room on each side, where a door can be. */
interface Run {
  wall: Wall
  /** To the left of the wall and to the right of it. */
  rooms: [Room, Room]
  from: number
  to: number
}

/** From the floor to the roof, as far as that comes down into a storey. */
export function heightIn(house: House, floor: Floor): (p: P2) => number {
  const level = floorElevation(house, floor.id)
  return ([x, y]) => (roofAt(house, x, y) ?? Infinity) - level
}

function runsOf(floor: Floor, taken: P2[][], high: (p: P2) => number): Run[] {
  const { walls, rooms } = floor
  const roomOf = (p: P2) => rooms.find(({ outline, open }) => !open && pointInPolygon(p, outline))
  return walls.flatMap((wall) => {
    if (wall.exterior || wall.openings.length) return []
    const runs: Run[] = []
    let last: Run | undefined
    const met = wallJunctions(floor, wall)
    for (let at = STEP / 2; at < wallLength(wall); at += STEP) {
      const isShut =
        high(wallPoint(wall, at)) < doorIn(floor) + 0.1 ||
        met.some(({ from, to }) => at > from && at < to) ||
        BEFORE.some((off) =>
          [off, -off].some((by) => taken.some((outline) => pointInPolygon(wallPoint(wall, at, by), outline))),
        )
      const [left, right] = [0.2, -0.2].map((off) => roomOf(wallPoint(wall, at, off)))
      if (isShut || !left || !right || left === right) {
        last = undefined
        continue
      }
      if (last?.rooms[0] !== left || last.rooms[1] !== right) {
        last = { wall, rooms: [left, right], from: at - STEP / 2, to: at }
        runs.push(last)
      }
      last.to = at + STEP / 2
    }
    return runs.filter(({ from, to }) => to - from >= TIGHT)
  })
}

/** Where a door may be, the best place first: near one end, so that the rest of the wall stays free. */
function placesIn({ from, to, wall }: Run, room: Room, wide = DOORWAY): number[] {
  const [start, end] = [from, to].map((at) => wallPoint(wall, at))
  /** How far it is to the nearest corner of the room behind it. */
  const off = ([x, y]: P2) => Math.min(...room.outline.map((p) => Math.abs(p[0] - x) + Math.abs(p[1] - y)))
  const half = wide / 2 + 0.06
  if (to - from < 2 * half) return [cm((from + to) / 2)]
  const ends = [from + half, to - half]
  if (off(start!) > off(end!) + 0.02) ends.reverse()
  const between = []
  for (let at = from + half + 0.4; at < to - half; at += 0.4) between.push(at)
  return [...ends, ...between].map(cm)
}

const isTight = ({ from, to }: Run) => to - from < DOORWAY

/** What it costs to come into a room through that one; from a hall all is well. */
function wayInto(next: Inner, near: Inner): number {
  if (next.by === near) return -1
  // Between a landing and a flat there is only the door of its hall.
  if (next.flat !== near.flat) return (next.flat === undefined ? near : next).by ? 3 * BAD : 0
  if (!next.is) return 0
  // Planned another way, and still better than most.
  return wayCost(next.is, near.is ?? 'hall') + (next.by ? 1.5 : 0)
}
/** A way in that is worse is taken only when there is no other for any room. */
const BAD = 4

/** Whether one gets to this door from where one steps on or off the stairs in a room. */
function isLedTo(door: Opening, floor: Floor, room: Room, stairs: readonly HouseObject[]): boolean {
  const ends = new Map(
    stairs.map((one) => {
      const [foot, head] = stepOffs(one)
      return [one.id, (one.floor === floor.id ? foot : head).filter((end) => pointInPolygon(end, room.outline))]
    }),
  )
  const { doors } = new Ways(floor, room).reach(stairs, [], ends)
  const parts = doors.get(door.id)
  return stairs.every(({ id }) => {
    const there = doors.get(id)!
    return !there.size || [...there].some((part) => parts?.has(part))
  })
}

/** Puts a door there; not where nobody gets to it past the stairs. */
function putIn(
  { run, next, wide }: { run: Run; next: Room; wide?: number },
  { floor, stairs, names }: { floor: Floor; stairs: readonly HouseObject[]; names: Names },
): boolean {
  const { openings } = run.wall
  for (const at of placesIn(run, next, wide && wide + 0.3)) {
    const isEarly = at - run.from < run.to - at
    const door: Opening = {
      id: `${next.id}-door`,
      type: wide ? 'passage' : 'door',
      at,
      width: wide ?? WIDE,
      height: doorIn(floor),
      sill: 0,
      // It opens against the nearer corner.
      ...(!wide && { hinge: isEarly ? 'right' : 'left' }),
    }
    openings.push(door)
    const isFine = run.rooms.every((room) => {
      const there = stairs.filter(({ position }) => pointInPolygon(position, room.outline))
      if (!there.length) return true
      return there.every((one) => new Ways(floor, room).leaves([], one)) && isLedTo(door, floor, room, there)
    })
    if (!isFine) {
      openings.pop()
      continue
    }
    door.id = names.take(door.id)
    // The next door in this part would stand in it.
    const half = Math.max(DOORWAY, (wide ?? 0) + 0.2) / 2
    if (isEarly) run.from = at + half
    else run.to = at - half
    return true
  }
  return false
}

/** Metres one needs to go past the stairs. */
const PAST = 0.7
/** Of a hall no wider than its stairs, what lies beside and behind them: nobody gets to a door there. They begin in the south. */
function behind({ rooms }: Floor, { position: [x, y], size }: HouseObject): P2[] {
  const [wide, deep] = [size![0]!, size![1]!]
  const hall = rooms.find(({ outline }) => pointInPolygon([x, y], outline))
  if (!hall) return []
  const [w, , e, n] = bounds(hall.outline)
  const front = y - deep / 2 - 0.05
  if (Math.max(x - wide / 2 - w, e - x - wide / 2) > PAST) return []
  return [[w, front], [e, front], [e, n], [w, n]] // prettier-ignore
}

/** Puts them in; `inner`: the rooms one can get to by the stairs or a door from outside. */
export function* connect(house: House, inner: readonly Inner[], names: Names, isWay = false): Steps {
  for (const floor of new Set(inner.map((one) => one.floor))) {
    const mine = inner.filter((one) => one.floor === floor)
    const first = mine.find(({ isFirst }) => isFirst) ?? mine[0]!
    const below = house.floors[house.floors.indexOf(floor) - 1]?.id
    const stairs = house.objects.filter(
      ({ type, floor: on }) => type === 'windingstairs' && (on === floor.id || (below !== undefined && on === below)),
    )
    const shut = isWay ? stairs.map((one) => behind(floor, one)).filter(({ length }) => length) : []
    const runs = runsOf(floor, [...stairs.flatMap(stairsGround), ...shut], heightIn(house, floor))
    const reached = [first]
    const left = new Set(mine)
    left.delete(first)
    const at = (room: Room) => mine.find((one) => one.room === room)
    const tools = { floor, stairs, names }
    while (left.size) {
      yield
      const ways = runs.flatMap((run) => {
        const [a, b] = run.rooms.map(at)
        if (!a || !b || (a.flat !== undefined && b.flat !== undefined && a.flat !== b.flat)) return []
        const [near, next] = reached.includes(a) ? [a, b] : [b, a]
        if (!reached.includes(near) || !left.has(next)) return []
        return [{ run, near, next, cost: wayInto(next, near) }]
      })
      // First where one is to go, then wherever one can.
      const sorted = ways.toSorted(
        (a, b) =>
          Number(a.cost > BAD) - Number(b.cost > BAD) ||
          Number(isTight(a.run)) - Number(isTight(b.run)) ||
          a.cost - b.cost ||
          b.run.to - b.run.from - (a.run.to - a.run.from),
      )
      const way = sorted.find((one) => putIn({ run: one.run, next: one.next.room, ...openTo(one) }, tools))
      if (!way) break
      left.delete(way.next)
      reached.push(way.next)
    }
    if (!isWay) openUp(runs, mine, tools)
  }
}

/** Metres: a way through without a door between two rooms one lives in, and the wall it needs. */
const PASSAGE = 1.4
const FOR_PASSAGE = 2.4
/** Rooms that are open to each other, the first pairs first. A kitchen needs its other walls. */
const TOGETHER: readonly [KindName, KindName][] = [
  ['kitchen', 'dining'],
  ['dining', 'living'],
  ['kitchen', 'living'],
  ['living', 'sitting'],
  ['living', 'library'],
]
const isPair = (a: Inner, b: Inner) =>
  TOGETHER.some(([p, q]) => (a.is === p && b.is === q) || (a.is === q && b.is === p))

const openTo = ({ run, near, next }: { run: Run; near: Inner; next: Inner }): { wide?: number } =>
  isPair(near, next) && run.to - run.from >= FOR_PASSAGE ? { wide: PASSAGE } : {}

/** More ways through than one needs: from the kitchen to the table, and from there to the sofa. */
function openUp(
  runs: readonly Run[],
  mine: readonly Inner[],
  tools: { floor: Floor; stairs: readonly HouseObject[]; names: Names },
): void {
  const { floor } = tools
  const isJoined = (a: Room, b: Room) =>
    floor.walls.some((wall) =>
      wall.openings.some((one) => {
        const both = openingRooms(floor, wall, one)
        return both.includes(a) && both.includes(b)
      }),
    )
  const opened = new Set<Inner>()
  const flats = [...new Set(mine.map(({ flat }) => flat))]
  for (const [flat, pair] of flats.flatMap((flat) => TOGETHER.map((pair) => [flat, pair] as const))) {
    const [a, b] = pair.map((is) => mine.find((one) => one.is === is && one.flat === flat))
    if (!a || !b || isJoined(a.room, b.room) || [a, b].some((one) => one.is === 'kitchen' && opened.has(one))) continue
    const run = runs
      .filter(({ rooms, from, to }) => rooms.includes(a.room) && rooms.includes(b.room) && to - from >= DOORWAY)
      .toSorted((p, q) => q.to - q.from - (p.to - p.from))[0]
    if (!run || !putIn({ run, next: a.room, ...openTo({ run, near: b, next: a }) }, tools)) continue
    opened.add(a).add(b)
  }
}
