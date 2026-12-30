/**
 * What code can say of a furnished room without judging it: how much of its floor is free, and how wide its emptiest spot
 * is. Whether more of that is better is for whoever chooses. Both take a filled house: only there the pieces have a size
 * and the things of a room that furnishes itself are among the others.
 */
import { STEP } from './grid.js'
import { footprint, stairOpenings, wallFootprint } from './place.js'
import { bounds, clearOutline, pointInPolygon } from './plan.js'
import type { FilledHouse } from './props.js'
import { failureOf, idIn, isFilledRoom, isFurnished } from './rooms.js'
import type { Floor, HouseObject, P2, Rect, Room } from './schema.js'
import { hangs, isInTheWay } from './ways.js'

/** Metres from one line across the floor to the next. */
const LINE = 0.005
/** Lines and points lie this share of their distance off the round number, where the edges of things are. */
const OFF = 0.33

const FILL = 'measure the filled house, (await fillProps(house, files)).house'

/**
 * A room that still names its file has none of its things in the house: empty, it would be the best of all. So would one
 * whose file failed. A copy of a filled house, as a worker sends one, no longer knows that it is filled: its rooms are
 * known by their things, and one that its file left empty is refused there, whether the file failed or made nothing.
 */
function refuseUnfilled({ objects }: FilledHouse, room: Room): void {
  if (!isFurnished(room)) return
  const failure = failureOf(room)
  if (failure)
    throw new RangeError(
      `room "${room.id}": the file "${room.from}" ${failure.message}, so nothing is in it. That is no empty room to measure: the problems that fillProps gave with this house say what is wrong`,
    )
  if (isFilledRoom(room) || objects.some(({ id }) => id.startsWith(idIn(room, '')))) return
  throw new RangeError(
    `room "${room.id}" furnishes itself from "${room.from}", and its things are not in this house: ${FILL}. If this is a copy of the filled one, measure that: a copy can't tell a room that its file left empty from one that nobody furnished`,
  )
}

/** A piece from a file is a box of half a metre until its parts are there, also where its file gave none. */
function refuseUnsized({ id, from, size, parts }: HouseObject): void {
  if (from === undefined || size || parts?.length) return
  throw new RangeError(
    `object "${id}" is from "${from}" and has no parts, so nobody knows its size: ${FILL}. If this is the filled one, its problems say what is wrong with the file`,
  )
}

const touches = ([west, south, east, north]: Rect, [w, s, e, n]: Rect): boolean =>
  west < e && east > w && south < n && north > s

interface Laid {
  /** The room from wall to wall. */
  walls: P2[]
  /** What of that is no floor: where stairs come up from below, and walls that stand in the room. */
  gone: P2[][]
  /** What stands on the floor. */
  things: P2[][]
}

/**
 * Where a room has no floor. The walls around it take nothing: the room from wall to wall ends at them. One that ends in
 * the room is there by all it covers, whatever door it has.
 */
function goneFrom(house: FilledHouse, floor: Floor, box: Rect): P2[][] {
  const holes = stairOpenings(house, house.floors.indexOf(floor))
  return [...holes, ...floor.walls.map(wallFootprint)].filter((shape) => touches(bounds(shape), box))
}

/**
 * What stands on the floor: no rug, no lamp on a table or at the ceiling, no picture and no cupboard on a wall. A thing
 * is there by its outline, not by its middle: one that stands in the next room or in a door and reaches in takes room
 * here, too.
 */
function thingsOn(house: FilledHouse, floor: Floor, box: Rect): P2[][] {
  const near = house.objects.filter((one) => one.floor === floor.id && touches(bounds(footprint(one)), box))
  near.forEach(refuseUnsized)
  return near.filter((one) => isInTheWay(house, one) && !hangs(one)).map((one) => footprint(one))
}

function laidOut(house: FilledHouse, id: string): Laid {
  for (const floor of house.floors) {
    const room = floor.rooms.find((one) => one.id === id)
    if (!room) continue
    refuseUnfilled(house, room)
    const walls = clearOutline(floor, room)
    const box = bounds(walls)
    return { walls, gone: goneFrom(house, floor, box), things: thingsOn(house, floor, box) }
  }
  const rooms = house.floors.flatMap(({ rooms }) => rooms.map((one) => `"${one.id}"`))
  throw new RangeError(`the house has no room "${id}": there ${rooms.length ? `are ${rooms.join(', ')}` : 'is none'}`)
}

/** Numbers from one edge to the other, `step` apart. */
const along = (from: number, to: number, step: number): number[] =>
  Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => from + (i + OFF) * step)

type Span = [from: number, to: number]

/** Where a line from west to east is inside an outline. */
function spansAt(outline: P2[], y: number): Span[] {
  const crossings = outline.flatMap(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!
    return ay > y !== by > y ? [ax + ((y - ay) * (bx - ax)) / (by - ay)] : []
  })
  crossings.sort((a, b) => a - b)
  return crossings.flatMap((from, i) => (i % 2 ? [] : [[from, crossings[i + 1]!] as Span]))
}

const spansOf = (shapes: P2[][], y: number): Span[] => shapes.flatMap((shape) => spansAt(shape, y))

/** A line without the stretches of it that are gone. */
const without = (line: Span[], gone: Span[]): Span[] =>
  gone.reduce(
    (left, [from, to]) =>
      left
        .flatMap(([west, east]): Span[] => [
          [west, Math.min(east, from)],
          [Math.max(west, to), east],
        ])
        .filter(([west, east]) => east > west),
    line,
  )

/** How much of the floor on a line is under a thing, each stretch counted once. */
function lengthUnder(floor: Span[], things: Span[]): number {
  let [length, upTo] = [0, -Infinity]
  for (const [from, to] of things.toSorted((a, b) => a[0] - b[0])) {
    const start = Math.max(from, upTo)
    for (const [west, east] of floor) length += Math.max(0, Math.min(to, east) - Math.max(start, west))
    upTo = Math.max(upTo, to)
  }
  return length
}

/**
 * The share of a room's floor on which nothing stands that one walks around, from 0 to 1 in hundredths. The floor is that
 * of `roomArea`, from wall to wall without the opening of stairs from below, less what a wall covers that stands in the
 * room.
 */
export function freeFloor(house: FilledHouse, room: string): number {
  const { walls, gone, things } = laidOut(house, room)
  const [, south, , north] = bounds(walls)
  let [all, taken] = [0, 0]
  for (const y of along(south, north, LINE)) {
    const floor = without(spansAt(walls, y), spansOf(gone, y))
    all += floor.reduce((sum, [from, to]) => sum + to - from, 0)
    taken += lengthUnder(floor, spansOf(things, y))
  }
  return all ? Math.round((1 - taken / all) * 100) / 100 : 0
}

/** From a point to the nearest edge of an outline. */
function awayFrom([x, y]: P2, outline: P2[]): number {
  let least = Infinity
  for (const [i, [ax, ay]] of outline.entries()) {
    const [bx, by] = outline[(i + 1) % outline.length]!
    const [dx, dy, px, py] = [bx - ax, by - ay, x - ax, y - ay]
    const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
    least = Math.min(least, (px - dx * t) * (px - dx * t) + (py - dy * t) * (py - dy * t))
  }
  return Math.sqrt(least)
}

/**
 * Metres across the largest circle on the floor of a room that touches no wall, no opening of stairs and nothing that
 * stands there: the free middle, wherever in the room it is. It is looked for at points 10 cm apart: right to 20 cm, and
 * rather too little.
 */
export function emptySpot(house: FilledHouse, room: string): number {
  const { walls, gone, things } = laidOut(house, room)
  const [west, south, east, north] = bounds(walls)
  const shut = [...gone, ...things]
  const points = along(south, north, STEP).flatMap((y) => along(west, east, STEP).map((x): P2 => [x, y]))
  const free = points.filter((at) => pointInPolygon(at, walls) && !shut.some((shape) => pointInPolygon(at, shape)))
  const edges = [walls, ...shut]
  const widest = free.reduce((most, at) => Math.max(most, Math.min(...edges.map((shape) => awayFrom(at, shape)))), 0)
  return Math.round(widest * 20) / 10
}
