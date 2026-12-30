/**
 * How a thing holds on while a person drags it: to walls (its back turns to them), to its neighbours and the middle of
 * the room, and to the top of a table. Without all this, `slide` only keeps it inside.
 */
import { CATALOG, objectSize, partBoxes, partsSize } from './catalog.js'
import { isOutlet } from './lines.js'
import { bounds, pointInPolygon, roomAt, wallPoint } from './plan.js'
import {
  type Face,
  atFace,
  depthAt,
  faceOff,
  faceT,
  footprint,
  liftOf,
  normalRotation,
  openingRooms,
  restsOn,
  roomFaces,
  slide,
} from './place.js'
import { isOver, restsOf, TOPS } from './rests.js'
import { isStairs } from './stairs.js'
import type { Floor, House, HouseObject, P2, Room } from './schema.js'

export type Guide = [P2, P2]
export interface Spot {
  position: P2
  rotation: number
  /** Only when it changes: the height of what it was put on, or null on the floor again. */
  lift?: number | null
  /** What it was put on, as `stands` of a thing; `lift` is how high that is. */
  stands?: string | undefined
  /** What it holds on to, as lines on the plan. */
  guides?: Guide[]
}

/** Nearer to a wall than this, in metres, a thing goes to it. */
const TO_WALL = 0.15
/** Things further away than this are nothing to line up with. */
const NEIGHBOUR = 5
/** Beside one another: they may miss each other by this much along the other axis. */
const BESIDE = 0.1
/** They look where they want. */
const ANIMALS = new Set(['cat', 'dog', 'reindeer'])

const round = (n: number) => Math.round(n * 100) / 100 + 0
const stands = (object: HouseObject) => CATALOG[object.type]?.stands ?? 'free'
const straight = (rotation: number) => Math.abs(rotation / 90 - Math.round(rotation / 90)) < 0.01
const flat = (object: HouseObject) => CATALOG[object.type]?.flat || objectSize(object)[2] < 0.05

/**
 * Where a thing comes to stand that is dragged. `start`: as it was before, `last`: where it was a moment ago.
 * `at`: where the pointer holds its middle, as far above its old height as asked for (one looks at it from the side,
 * so on a table that is another place). `reach`: how near it has to come to line up, in metres; 0: it holds on to
 * nothing, and only what stands on something already may stay up there.
 */
export function drag(
  house: House,
  start: HouseObject,
  last: Spot,
  at: (above: number) => P2 | undefined,
  reach: number,
): Spot | undefined {
  const base = restsOn(house, start)
  if (base || (reach && canStandOn(start))) {
    const spot = onTop(house, start, at)
    if (spot) return spot
  }
  // From its table it comes down to the floor, still under the pointer.
  const point = at(base ? -liftOf(house, start) : 0)
  if (!point) return undefined
  const down = base ? { lift: null, stands: undefined } : {}
  const here = { ...start, position: last.position, ...(base && { lift: 0 }) }
  if (stands(start) === 'hung') return slide(house, { ...here, rotation: last.rotation }, point)
  const spot = (reach && toWall(house, here, last.rotation, start, point)) || slide(house, here, point, start)
  return spot && { ...(reach ? align(house, { ...here, ...spot }, reach) : spot), ...down }
}

/** Something small that has nothing against a table; what floats somewhere stays at its height. */
export function canStandOn(object: HouseObject): boolean {
  const [w, d, h] = objectSize(object)
  const isUp = Boolean(object.lift ?? CATALOG[object.type]?.lift)
  return (object.type === 'candles' || object.type === 'custom') && Math.max(w, d) <= 0.6 && h <= 0.8 && !isUp
}

/** On the highest surface under the pointer: the top of a thing, or a board of a shelf where it has room up to the next one. */
export function onTop(house: House, object: HouseObject, at: (above: number) => P2 | undefined): Spot | undefined {
  const own = liftOf(house, object)
  const height = objectSize(object)[2]
  const all = house.objects
    .filter((o) => o.id !== object.id && o.floor === object.floor && (TOPS.has(o.type) || o.type === 'custom'))
    .flatMap((base) => {
      const low = liftOf(house, base)
      const isSaid = base.parts?.some(({ rest }) => rest) === true
      const rests = restsOf(base)
      return rests.flatMap((rest) => {
        const lift = low + rest.height
        return (isSaid ? lift > 0.05 && lift < 2.2 : lift > 0.2 && lift < 1.5)
          ? [{ base, rest, rests, lift, isSaid }]
          : []
      })
    })
    .sort((a, b) => b.lift - a.lift)
  for (const { base, rest, rests, lift, isSaid } of all) {
    const point = at(lift - own)
    if (!point || !isOver(base, rest, point, 0) || (!isSaid && !holds(base, point))) continue
    const isLow = rests.some(
      (one) => one.height > rest.height + 0.05 && one.height < rest.height + height && isOver(base, one, point),
    )
    // What it carries itself is no place for it, and it has to go along when the base is moved.
    if (isLow || carries(house, object, base)) continue
    const position: P2 = [round(point[0]), round(point[1])]
    const stands = rest.name === undefined ? base.id : `${base.id}/${rest.name}`
    return { position, rotation: object.rotation, lift: round(lift), stands }
  }
  return undefined
}

/** Whether one thing stands on another, at any level. */
function carries(house: House, object: HouseObject, other: HouseObject): boolean {
  const seen = new Set<string>()
  for (let under = restsOn(house, other); under && !seen.has(under.id); under = restsOn(house, under)) {
    if (under.id === object.id) return true
    seen.add(under.id)
  }
  return false
}

/** Whether the top of a thing is really there at this point: a built desk may have a screen on it. */
function holds(base: HouseObject, point: P2): boolean {
  if (base.type !== 'custom' || !base.parts?.length) return true
  const { parts } = base
  const size = objectSize(base)
  const by = partsSize(parts).map((n, i) => size[i]! / n)
  const turn = (-base.rotation * Math.PI) / 180
  const [dx, dy] = [point[0] - base.position[0], point[1] - base.position[1]]
  const x = (dx * Math.cos(turn) - dy * Math.sin(turn)) / by[0]!
  const y = (dx * Math.sin(turn) + dy * Math.cos(turn)) / by[1]!
  // Not on the edge of a screen or a rail.
  const wide = (from: number, to: number, scale: number) => (to - from) * scale > 0.15
  return parts
    .flatMap(partBoxes)
    .filter(({ min, max }) => wide(min[0], max[0], by[0]!) && wide(min[1], max[1], by[1]!))
    .some(({ min, max }) => max[2] * by[2]! > size[2] - 0.03 && x > min[0] && x < max[0] && y > min[1] && y < max[1])
}

/** How far a point is before a wall. */
const before = (face: Face, p: P2) => faceOff(face, p) - depthAt(face, faceT(face, p))

/** The walls a point is at that is the middle of something this deep. */
function near(room: Room, faces: Face[], point: P2, depth: number, reach: number): Face[] {
  // Held behind a wall it stands before it. Inside, a wall behind the point is one of another wing of the room.
  const inside = pointInPolygon(point, room.outline)
  return faces
    .filter((face) => {
      const [t, off] = [faceT(face, point), before(face, point)]
      return (!inside || off > -2 * face.depth) && off - depth / 2 < reach && t > face.lo && t < face.hi
    })
    .sort((a, b) => Math.abs(before(a, point)) - Math.abs(before(b, point)))
}

/**
 * With its back to a wall it is dragged to. Not at the walls where it stood in another way: somebody wanted it so.
 * Undefined: no such wall; then it looks where it did in the beginning.
 */
function toWall(house: House, object: HouseObject, last: number, start: HouseObject, point: P2): Spot | undefined {
  const floor = house.floors.find((f) => f.id === start.floor)
  const room = floor && (roomAt(floor, point) ?? roomAt(floor, object.position))
  if (!room || stands(start) === 'ceiling' || flat(start) || isStairs(start.type) || ANIMALS.has(start.type))
    return undefined
  const [width, depth] = objectSize(start)
  const back = (face: Face) => atFace(face, 0, start).rotation
  const faces = roomFaces(floor, room)
  // The corners of what stands askew reach further than its sides.
  const [w, s, e, n] = bounds(footprint(start))
  const home =
    roomAt(floor, start.position) === room ? near(room, faces, start.position, Math.max(e - w, n - s), 0.35) : []
  const leaned = home.some((face) => back(face) === normalRotation(start.rotation))
  const found = near(room, faces, point, depth, TO_WALL)
    .filter((face) => face.hi - face.lo >= width && (leaned || !home.includes(face)))
    // In a corner it stays with the wall it has.
    .sort((a, b) => Number(back(b) === last) - Number(back(a) === last))
  for (const face of found) {
    const along = Math.min(face.hi - width / 2, Math.max(face.lo + width / 2, faceT(face, point)))
    const { position, rotation } = atFace(face, along, start)
    const spot = slide(house, { ...object, rotation }, position)
    // Pushed aside along the wall is fine, away from it is not.
    if (spot && Math.abs(faceOff(face, spot.position) - faceOff(face, position)) < 0.02) return spot
  }
  return undefined
}

interface Hold {
  /** Where the middle would be on this axis. */
  value: number
  /** Where the line is drawn, and what it touches. */
  line: number
  rect: [number, number, number, number]
}

/** Lines a thing up with what is around it; what stands at a wall keeps its distance to that wall. */
export function align(house: House, object: HouseObject, reach: number): Spot {
  const { position, rotation } = object
  const plain: Spot = { position, rotation }
  const floor = house.floors.find((f) => f.id === object.floor)
  const room = floor && roomAt(floor, position)
  if ((floor && !room) || stands(object) === 'hung') return plain
  // Askew, only its middle means something.
  const square = straight(rotation) && stands(object) !== 'ceiling' && !flat(object)
  const [w, s, e, n] = bounds(footprint(object))
  const half: P2 = [(e - w) / 2, (n - s) / 2]
  const walls = room && stands(object) !== 'ceiling' ? wallsFor(floor, room, object, half) : [[], []]
  const next: P2 = [...position]
  const held: (Hold | undefined)[] = [undefined, undefined]
  const neighbours = house.objects.filter((o) => {
    if (o.id === object.id || o.floor !== object.floor || isOutlet(o.type)) return false
    if (Math.hypot(o.position[0] - position[0], o.position[1] - position[1]) > NEIGHBOUR) return false
    if (restsOn(house, o)) return false
    return !floor || roomAt(floor, o.position) === room
  })
  for (const axis of [0, 1] as const) {
    const wall = walls[axis]!.find((value) => Math.abs(value - position[axis]) < 0.015)
    if (wall !== undefined) continue
    const magnet = walls[axis]!.filter((value) => Math.abs(value - position[axis]) < Math.max(reach, TO_WALL))
    if (magnet.length && square) {
      next[axis] = magnet.reduce((a, b) => (Math.abs(b - position[axis]) < Math.abs(a - position[axis]) ? b : a))
      continue
    }
    const holds = [
      ...neighbours.flatMap((o) => beside(o, position, half, axis, square)),
      ...(room ? middles(floor, room, position, axis) : []),
    ].filter(({ value }) => Math.abs(value - position[axis]) <= reach)
    const far = ({ value, rect }: Hold) =>
      Math.abs(value - position[axis]) +
      0.01 * Math.hypot((rect[0] + rect[2]) / 2 - position[0], (rect[1] + rect[3]) / 2 - position[1])
    if (!holds.length) continue
    held[axis] = holds.reduce((a, b) => (far(b) < far(a) - 1e-6 ? b : a))
    next[axis] = round(held[axis]!.value)
  }
  if (next[0] === position[0] && next[1] === position[1] && !held[0] && !held[1]) return plain
  // It must be able to stand there, too: with both, else with one of them.
  const tries: [P2, (0 | 1)[]][] = [
    [next, [0, 1]],
    [[next[0], position[1]], [0]],
    [[position[0], next[1]], [1]],
  ]
  let spot: Pick<HouseObject, 'position' | 'rotation'> | undefined
  let kept: (0 | 1)[] = []
  for (const [to, axes] of tries) {
    const found = slide(house, object, to)
    if (!found || Math.hypot(found.position[0] - to[0], found.position[1] - to[1]) > 0.011) continue
    ;[spot, kept] = [found, axes]
    break
  }
  if (!spot) return plain
  const stood = spot.position
  const guides = held.flatMap((hold, axis): Guide[] => {
    if (!hold || !kept.includes(axis as 0 | 1)) return []
    const other = 1 - axis
    const from = Math.min(hold.rect[other]!, stood[other]! - half[other]!)
    const to = Math.max(hold.rect[other + 2]!, stood[other]! + half[other]!)
    const on = (value: number): P2 => (axis === 0 ? [hold.line, value] : [value, hold.line])
    return [[on(from), on(to)]]
  })
  return { ...spot, ...(guides.length && { guides }) }
}

/** Where the middle is on each axis when it stands at a wall that goes along the other one. */
function wallsFor(floor: Floor, room: Room, object: HouseObject, half: P2): [number[], number[]] {
  const out: [number[], number[]] = [[], []]
  for (const face of roomFaces(floor, room)) {
    const axis = Math.abs(face.out[0]) > 0.999 ? 0 : Math.abs(face.out[1]) > 0.999 ? 1 : undefined
    const t = faceT(face, object.position)
    if (axis === undefined || t < face.lo || t > face.hi) continue
    const depth = depthAt(face, t, half[1 - axis])
    out[axis].push(round(face.origin[axis] + Math.sign(face.out[axis]) * (depth + 0.02 + half[axis])))
  }
  return out
}

/** Its middle or its sides in line with those of another thing, or side by side with it. */
function beside(other: HouseObject, position: P2, half: P2, axis: 0 | 1, square: boolean): Hold[] {
  const rect = bounds(footprint(other))
  const [low, high] = [rect[axis], rect[axis + 2]!]
  const middle: Hold = { value: (low + high) / 2, line: (low + high) / 2, rect }
  const only = ['hung', 'ceiling'].includes(CATALOG[other.type]?.stands ?? 'free') || flat(other)
  // A picture lines up what stands under it, not what is on its wall's axis.
  if (CATALOG[other.type]?.stands === 'hung' && high - low < rect[1 - axis + 2]! - rect[1 - axis]!) return []
  if (only || !square || !straight(other.rotation)) return [middle]
  const by = half[axis]
  const across = 1 - axis
  const meets =
    position[across]! + half[across]! > rect[across]! - BESIDE &&
    position[across]! - half[across]! < rect[across + 2]! + BESIDE
  return [
    middle,
    { value: low + by, line: low, rect },
    { value: high - by, line: high, rect },
    ...(meets
      ? [
          { value: low - by, line: low, rect },
          { value: high + by, line: high, rect },
        ]
      : []),
  ]
}

/** The middle of the room, and of the windows and doors in its walls when it stands near them. */
function middles(floor: Floor, room: Room, position: P2, axis: 0 | 1): Hold[] {
  const rect = bounds(room.outline)
  const middle = (rect[axis] + rect[axis + 2]!) / 2
  const openings = floor.walls.flatMap((wall): Hold[] => {
    const across = 1 - axis
    if (Math.abs(wall.from[across]! - wall.to[across]!) > 0.001) return []
    const off = Math.abs(wall.from[across]! - position[across]!)
    if (off > 1.5) return []
    return wall.openings.flatMap((opening) => {
      if (!openingRooms(floor, wall, opening).includes(room)) return []
      const [value, side] = [wallPoint(wall, opening.at)[axis], wall.from[across]!]
      return [{ value, line: value, rect: axis ? [side, value, side, value] : [value, side, value, side] }]
    })
  })
  return [{ value: middle, line: middle, rect }, ...openings]
}
