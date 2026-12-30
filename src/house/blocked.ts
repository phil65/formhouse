/** What one doesn't get to any more after a change: the way to it was there before, and now something stands in it. */
import { objectSize } from './catalog.js'
import { label, listed, sidesIn } from './building-check.js'
import { footprint } from './place.js'
import { bounds, roomAt } from './plan.js'
import type { Fault } from './problem.js'
import type { Floor, House, HouseObject, P2, Rect, Room } from './schema.js'
import { isStairs } from './stairs.js'
import { obstaclesOf, Ways } from './ways.js'

/** Square metres: in a larger hall one gets around everything, and it takes long to look. */
const HALL = 400
/** Of so many changed things it is tried which one is in the way. */
const TRIED = 8
/** So many are told by name. */
const NAMED = 3

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const placeOf = ({ position, rotation, size, lift, type, parts, floor }: HouseObject) => [
  position,
  rotation,
  size,
  lift,
  type,
  parts,
  floor,
]
const meet = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

/** What is beside a room, and its own shape. */
const around = ({ walls, rooms }: Floor, room: Room) => {
  const [w, s, e, n] = bounds(room.outline)
  const isNear = (points: P2[]) => meet(bounds(points), [w - 0.5, s - 0.5, e + 0.5, n + 0.5])
  const outlines = rooms.filter(({ outline }) => isNear(outline)).map(({ id, outline }) => [id, outline])
  return [walls.filter(({ from, to }) => isNear([from, to])), outlines]
}

/** For the rooms that were changed, one line for each in which it got worse. `ids`: the things that were changed. */
export function blockedWays(before: House, after: House, ids: Iterable<string>): Fault[] {
  const old = new Map(before.objects.map((one) => [one.id, one]))
  const only = new Set(ids)
  const changed = after.objects.filter((one) => {
    const was = old.get(one.id)
    return only.has(one.id) && one.floor !== undefined && (!was || !same(placeOf(was), placeOf(one)))
  })
  return after.floors.flatMap((floor) => {
    const was = before.floors.find(({ id }) => id === floor.id)
    if (!was) return []
    const isRebuilt = !same([was.walls, was.rooms], [floor.walls, floor.rooms])
    const moved = changed.filter((one) => one.floor === floor.id && obstaclesOf(one).length)
    if (!isRebuilt && !moved.length) return []
    return floor.rooms.flatMap((room) => {
      const [w, s, e, n] = bounds(room.outline)
      const own = was.rooms.find(({ id }) => id === room.id)
      const inIt = moved.filter((one) => meet(bounds(footprint(one)), [w, s, e, n]))
      if (!own || room.open || (e - w) * (n - s) > HALL) return []
      if (!inIt.length && (!isRebuilt || same(around(was, own), around(floor, room)))) return []
      return lostIn({ house: before, floor: was, room: own }, { house: after, floor, room }, inIt) ?? []
    })
  })
}

interface Place {
  house: House
  floor: Floor
  room: Room
}

function lostIn(before: Place, after: Place, moved: HouseObject[]): Fault | undefined {
  const [was, is] = [lookedAt(before), lookedAt(after)]
  const start = was.ways.reach(was.things, was.open)
  const missing = (things: HouseObject[]) => {
    const now = is.ways.reach(things, is.open)
    const lost = is.things.filter((one) => {
      return start.used.has(one.id) && !now.used.has(one.id) && roomAt(after.floor, one.position) === after.room
    })
    return { lost, cut: cutOff(start.doors, now.doors) }
  }
  const { lost, cut } = missing(is.things)
  if (!lost.length && !cut) return undefined
  // With it back where it was, everything can be reached again.
  const old = new Map(was.things.map((one) => [one.id, one]))
  const causes = moved.slice(0, TRIED).filter((one) => {
    const back = is.things.flatMap((other) => (other === one ? (old.get(one.id) ?? []) : [other]))
    const then = missing(back)
    return !then.lost.length && !then.cut
  })
  const cause = causes.length === 1 ? causes[0]! : undefined
  const { room } = after
  const others = lost.filter((one) => one !== cause)
  const more = others.length - NAMED
  const names = [...others.slice(0, NAMED).map(label), ...(more > 0 ? [`${more} more`] : [])]
  const what = names.length ? `to ${listed(names)}` : cut ? `from ${cut[0]} to ${cut[1]}` : undefined
  const message = !cause
    ? `in ${label(room)} one can't get ${what} any more: leave 60 cm to walk`
    : what
      ? `${label(cause)} is in the way in ${label(room)}: one can't get ${what} any more, leave 60 cm to walk past it`
      : `one can't get to ${label(cause)} where it is now: leave 60 cm to walk there`
  return { kind: 'way', item: cause ?? lost[0] ?? room, message }
}

/** Two doors one could walk between. Where something stands right before one of them, it is told that it blocks it. */
function cutOff(was: Map<string, number>, now: Map<string, number>): [string, string] | undefined {
  const doors = [...was].filter(([id, part]) => part >= 0 && (now.get(id) ?? -1) >= 0)
  for (const [i, [a, part]] of doors.entries())
    for (const [b, other] of doors.slice(i + 1)) if (part === other && now.get(a) !== now.get(b)) return [a, b]
  return undefined
}

/** A room with what stands in it, or reaches into it, and where it goes on without a wall. */
function lookedAt({ house, floor, room }: Place) {
  const box = bounds(room.outline)
  const below = house.floors[house.floors.indexOf(floor) - 1]?.id
  const things = house.objects.filter((one) => {
    if (one.floor !== floor.id && (one.floor === undefined || one.floor !== below || !isStairs(one.type))) return false
    const [w, d] = objectSize(one)
    const [x, y] = one.position
    const reach = Math.hypot(w, d) / 2
    return meet([x - reach, y - reach, x + reach, y + reach], box)
  })
  const open = sidesIn(house, floor, [room]).flatMap(({ from, to }) => pointsBetween(from, to))
  return { ways: new Ways(floor, room), things, open }
}

function pointsBetween([ax, ay]: P2, [bx, by]: P2): P2[] {
  const count = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.4))
  return Array.from({ length: count + 1 }, (_, i): P2 => [ax + ((bx - ax) * i) / count, ay + ((by - ay) * i) / count])
}
