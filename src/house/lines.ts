/**
 * Cables and pipes: where a tap on a wall means, the way from one point to the next, and how far it is from what
 * one can measure from. Lines run on the faces of the walls, at right angles; heights count from the line's floor.
 */
import { CATALOG, objectSize } from './catalog.js'
import { find } from './find.js'
import { distance } from './measure.js'
import { atFace, type Face, faceT, frontOf, holes, HUNG_GAP, roomFaces, depthAt, faceOff } from './place.js'
import { clearOutline, floorElevation, pointInPolygon, roomAt } from './plan.js'
import { liftOf } from './rests.js'
import type { Floor, House, HouseObject, Line, P2, P3, Room } from './schema.js'

/** Where electricians put things (DIN 18015-3), the middle of each zone: above the floor, below the ceiling, beside doors. */
export const ZONE = 0.3
export const SWITCH = 1.05
const BESIDE = 0.15
/** Half as wide as a zone is. */
const WIDE = 0.15

/** What a line begins and ends at. */
export const OUTLETS = ['socket', 'lightswitch', 'lampoutlet', 'fusebox'] as const
export const isOutlet = (type: string): boolean => (OUTLETS as readonly string[]).includes(type)
/** What something is plugged into. */
export const isPlug = (type: string): boolean => type === 'socket' || type === 'lampoutlet'

const round = (n: number, to = 1000) => Math.round(n * to) / to + 0
const flat = (a: P3 | P2, b: P3 | P2) => Math.hypot(a[0] - b[0], a[1] - b[1])
const xy = (p: P3): P2 => [p[0], p[1]]

export const lineLength = (path: P3[]): number =>
  path.reduce((sum, point, i) => (i ? sum + distance(path[i - 1]!, point) : 0), 0)

/** Without points twice or in the middle of a straight piece. */
export function tidyPath(path: P3[]): P3[] {
  const out: P3[] = []
  for (const point of path.map((p) => p.map((n) => round(n)) as P3)) {
    if (out.length && distance(out.at(-1)!, point) < 0.004) continue
    const [a, b] = [out.at(-2), out.at(-1)]
    if (a && b && Math.abs(distance(a, b) + distance(b, point) - distance(a, point)) < 0.0005) out.pop()
    out.push(point)
  }
  return out
}

// ---------------------------------------------------------------- points on walls

/** A point on the face of a wall, as seen from its room. */
export interface OnWall {
  room: Room
  face: Face
  t: number
}

function facePoint(face: Face, t: number, z: number): P3 {
  const depth = depthAt(face, t)
  const at = (i: 0 | 1) => round(face.origin[i] + face.dir[i] * t + face.out[i] * depth)
  return [at(0), at(1), round(z)]
}

/** How far a point is in front of a face (behind it: negative). Where a thicker wall begins all of the step is on it. */
function before(face: Face, p: P2): number {
  const [t, off] = [faceT(face, p), faceOff(face, p)]
  const [low, high] = [depthAt(face, t - 0.002), depthAt(face, t + 0.002)].sort((a, b) => a - b) as P2
  return off - Math.min(high, Math.max(low, off))
}

/** The wall a point lies on, at most `reach` away. */
export function onWall(floor: Floor, point: P2, reach = 0.03): OnWall | undefined {
  let best: (OnWall & { off: number }) | undefined
  for (const room of floor.rooms) {
    if (room.open) continue
    for (const face of roomFaces(floor, room)) {
      const t = faceT(face, point)
      const off = Math.abs(before(face, point))
      if (off > reach || t < face.lo - 0.02 || t > face.hi + 0.02 || (best && best.off <= off)) continue
      best = { room, face, t: Math.min(face.hi, Math.max(face.lo, t)), off }
    }
  }
  return best && { room: best.room, face: best.face, t: best.t }
}

/** Where a line ends at a thing: its middle on the wall, or where it hangs from the ceiling. */
export function anchorOf(house: House, object: HouseObject): P3 {
  const stands = CATALOG[object.type]?.stands
  const [, depth, height] = objectSize(object)
  const [x, y] = object.position
  const lift = liftOf(house, object)
  if (stands === 'ceiling') return [x, y, house.floors.find((f) => f.id === object.floor)?.height ?? 0]
  if (stands !== 'hung') return [x, y, lift]
  const [fx, fy] = frontOf(object.rotation)
  const back = depth / 2 + HUNG_GAP
  const point: P3 = [round(x - fx * back), round(y - fy * back), round(lift + height / 2)]
  // Positions are whole centimetres, walls aren't.
  const floor = house.floors.find((f) => f.id === object.floor)
  const wall = floor && onWall(floor, xy(point), 0.06)
  return wall ? facePoint(wall.face, wall.t, point[2]) : point
}

/** How something hangs with its middle at a point of a wall, whole between its corners, the floor and the ceiling. */
export function hang(house: House, object: HouseObject, [x, y, z]: P3) {
  const floor = house.floors.find((f) => f.id === object.floor)
  const wall = floor && onWall(floor, [x, y])
  if (!wall) return undefined
  const { face, t } = wall
  const [width, , height] = objectSize(object)
  if (face.hi - face.lo < width || floor.height < height) return undefined
  const along = Math.min(face.hi - width / 2, Math.max(face.lo + width / 2, t))
  const lift = Math.min(floor.height - height, Math.max(0, z - height / 2))
  return { ...atFace(face, along, object), lift: round(lift) }
}

/** Where a socket for something would go: on the nearest wall of its room, beside doors and not in them. */
export function besideIt(house: House, object: HouseObject) {
  const floor = house.floors.find((f) => f.id === object.floor)
  const room = floor && roomAt(floor, object.position)
  if (!floor || !room || room.open) return undefined
  const [half, z] = [0.04, ZONE]
  let best: { off: number; point: P3 } | undefined
  for (const face of roomFaces(floor, room)) {
    const gaps = holes(floor, face).filter(([, , sill, top]) => sill < z + half && top > z - half)
    const taken = house.objects.flatMap((o) => {
      if (!isOutlet(o.type) || o.floor !== floor.id) return []
      const [x, y, height] = anchorOf(house, o)
      const wide = objectSize(o)[0] / 2 + half + 0.02
      const near = Math.abs(before(face, [x, y])) < 0.05 && Math.abs(height - z) < 0.12
      return near ? [[faceT(face, [x, y]) - wide, faceT(face, [x, y]) + wide] as const] : []
    })
    const blocks = [...gaps.map(([a, b]) => [a - half, b + half] as const), ...taken]
    const [lo, hi] = [face.lo + half, face.hi - half]
    const at = Math.min(hi, Math.max(lo, faceT(face, object.position)))
    const free = [at, ...blocks.flat()].filter(
      (t) => t >= lo && t <= hi && !blocks.some(([a, b]) => t > a + 1e-6 && t < b - 1e-6),
    )
    for (const t of free) {
      const point = facePoint(face, t, z)
      const off = flat(point, object.position)
      if (!best || off < best.off - 1e-6) best = { off, point }
    }
  }
  const socket: HouseObject = { id: 'new', type: 'socket', floor: floor.id, position: object.position, rotation: 0 }
  return best && hang(house, socket, best.point)
}

// ---------------------------------------------------------------- what a tap means

export interface WallSpot {
  point: P3
  on: 'wall' | 'floor' | 'ceiling'
}

/**
 * Where a look from the eye (its height above the ground) meets the inside of a floor whose walls one sees through:
 * the nearest wall that faces the eye, the floor or the ceiling. From above, `high` means the ceiling instead of
 * the floor, and the upper zone of a wall one sees from its edge; `edge`: another height there. `only`: something
 * for the ceiling is meant, whatever wall is behind it.
 */
export function spotOn(
  house: House,
  floorId: string,
  eye: P3,
  way: P3,
  high: boolean | 'only' = false,
  edge?: number,
): WallSpot | undefined {
  const floor = house.floors.find((f) => f.id === floorId)
  if (!floor) return undefined
  const ground = floorElevation(house, floorId)
  const from: P3 = [eye[0], eye[1], eye[2] - ground]
  const at = (s: number) => from.map((n, i) => n + way[i]! * s) as P3
  const level = (z: number) => {
    const s = (z - from[2]) / way[2]
    return s > 0 && roomAt(floor, xy(at(s))) ? { s, point: at(s) } : undefined
  }
  if (high === 'only') {
    // Who walks around may also tap the floor under it.
    const hit = level(floor.height) ?? level(0)
    return hit && { on: 'ceiling', point: [round(hit.point[0]), round(hit.point[1]), floor.height] }
  }
  let best: (WallSpot & { s: number }) | undefined
  const take = (s: number, on: WallSpot['on'], point: P3) => {
    if (s > 0 && (!best || s < best.s)) best = { s, on, point }
  }
  for (const room of floor.rooms) {
    if (room.open) continue
    for (const face of roomFaces(floor, room)) {
      const facing = way[0] * face.out[0] + way[1] * face.out[1]
      if (facing > -1e-6) continue
      for (const depth of new Set(face.walls.map((wall) => wall.depth))) {
        const s = (depth - faceOff(face, xy(from))) / facing
        const point = at(s)
        const t = faceT(face, xy(point))
        if (t < face.lo - 0.02 || t > face.hi + 0.02 || point[2] < 0 || point[2] > floor.height) continue
        // Deeper there: it went in at the side, where the thicker wall begins.
        if (depthAt(face, t) >= depth) take(s, 'wall', facePoint(face, t, point[2]))
      }
    }
  }
  if (Math.abs(way[2]) > 1e-6) {
    const up = way[2] > 0
    const hit = level(up ? floor.height : 0)
    if (hit) take(hit.s, up ? 'ceiling' : 'floor', hit.point)
  }
  if (!best) return undefined
  let { on, point } = best as WallSpot
  if (on === 'wall') return { on, point }
  const above = from[2] > floor.height
  if (high && above) {
    const hit = level(floor.height)
    if (hit) [on, point] = ['ceiling', hit.point]
  }
  // Straight from above one sees no wall, only its edge.
  const steep = above && Math.abs(way[2]) > 0.9 * Math.hypot(...way)
  const wall = onWall(floor, xy(point), steep ? 0.2 : 0.06)
  if (wall && steep)
    return { on: 'wall', point: facePoint(wall.face, wall.t, edge ?? (high ? floor.height - ZONE : ZONE)) }
  if (wall) return { on, point: facePoint(wall.face, wall.t, point[2]) }
  return { on, point: point.map((n) => round(n)) as P3 }
}

const nearest = (value: number, to: number[], reach: number) =>
  to.filter((n) => Math.abs(n - value) <= reach).sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0]

/** A spot as it was meant: level with the point before, in a corner, and with `zones` where such lines usually are. */
export function settleSpot(house: House, floorId: string, spot: WallSpot, last?: P3, zones = false): P3 {
  const floor = house.floors.find((f) => f.id === floorId)!
  const [x, y, z] = spot.point
  if (spot.on !== 'wall') {
    const line = (value: number, other: number | undefined) =>
      other !== undefined && Math.abs(value - other) < 0.08 ? other : round(value, 100)
    // On the edge to a wall it stays there.
    return onWall(floor, [x, y]) ? spot.point : [line(x, last?.[0]), line(y, last?.[1]), z]
  }
  const wall = onWall(floor, [x, y])
  if (!wall) return spot.point
  const { face, t } = wall
  const level =
    nearest(z, last ? [last[2]] : [], 0.06) ??
    nearest(z, zones ? [ZONE, SWITCH, floor.height - ZONE] : [], 0.12) ??
    nearest(z, [0, floor.height], 0.03) ??
    round(z, 100)
  const same = last && Math.abs(before(face, xy(last))) < 0.03 ? [faceT(face, xy(last))] : []
  const beside = holes(floor, face).flatMap(([a, b]) => [a - BESIDE, b + BESIDE])
  const usual = [...beside, face.lo + BESIDE, face.hi - BESIDE].filter((one) => one >= face.lo && one <= face.hi)
  const along =
    nearest(t, same, 0.06) ??
    nearest(t, [face.lo, face.hi], 0.04) ??
    nearest(t, zones ? usual : [], 0.08) ??
    // Whole centimetres from the corner: that is what one measures.
    face.lo + round(t - face.lo, 100)
  return facePoint(face, along, level)
}

// ---------------------------------------------------------------- the way from one point to the next

/** Rather a longer way than through a door. */
const THROUGH = 100
const BEND = 0.2
const OFF_ZONE = 1.5

export interface RouteOptions {
  /** Between rooms: through the ceiling or through the floor. */
  over?: 'ceiling' | 'floor'
  /** In the zones where such lines usually are; without it only level and upright at the heights of the two points. */
  zones?: boolean
}

/** From one point to another at right angles, along the walls where both are on them. Begins with `a`, ends with `b`. */
export function route(house: House, floorId: string, a: P3, b: P3, options: RouteOptions = {}): P3[] {
  const floor = house.floors.find((f) => f.id === floorId)!
  const { over = 'ceiling', zones = true } = options
  // From another floor straight up or down first.
  const inside = (z: number) => Math.min(floor.height, Math.max(0, z))
  const rise = leaving(house, floorId, a, xy(b), zones)
  const [x, y] = rise.at(-1)!
  const start: P3 = [x, y, inside(a[2])]
  const end: P3 = [b[0], b[1], inside(b[2])]
  return tidyPath([...rise, ...within(floor, start, end, over, zones), b])
}

/** From a point on another floor to the ceiling or the floor of that one, towards the floor of the line. */
function leaving(house: House, floorId: string, a: P3, goal: P2, zones: boolean): P3[] {
  const { floor: id, by } = levelOf(house, floorId, a[2])
  const floor = id !== floorId && house.floors.find((f) => f.id === id)
  const wall = floor && onWall(floor, xy(a))
  if (!wall) return [a]
  return upright(floor, wall, lifted(a, -by), by < 0 ? floor.height : 0, goal, zones).map((p) => lifted(p, by))
}

function within(floor: Floor, a: P3, b: P3, over: 'ceiling' | 'floor', zones: boolean): P3[] {
  // The other end of the same upright, around what is between them.
  if (flat(a, b) < 0.01) {
    const wall = blocked(floor, a, b) && onWall(floor, xy(a))
    if (!wall) return [a, b]
    const [low, high] = a[2] < b[2] ? [a, b] : [b, a]
    const rise = [...upright(floor, wall, low, high[2], xy(high), zones), high]
    return low === a ? rise : rise.toReversed()
  }
  const [first, second] = [onWall(floor, xy(a)), onWall(floor, xy(b))]
  const [from, to] = [first?.room ?? roomAt(floor, xy(a)), second?.room ?? roomAt(floor, xy(b))]
  if (from && from === to) {
    if (first && second) return alongWalls(floor, from, a, b, zones)
    const level = (z: number) => z < 0.01 || z > floor.height - 0.01
    if (first && level(b[2])) {
      const rise = upright(floor, first, a, b[2], xy(b), zones)
      return [...rise, ...across(b, rise.at(-1)!, first.face).reverse(), b]
    }
    if (second && level(a[2])) {
      const fall = upright(floor, second, b, a[2], xy(a), zones)
      return [a, ...across(a, fall.at(-1)!, second.face), ...fall.toReversed()]
    }
    if (a[2] === b[2]) return [a, ...across(a, b)]
  }
  // Through a wall into the next room.
  if (from && first && second && from !== to) {
    const through = onWall({ ...floor, rooms: [from] }, xy(b), 0.6)
    const near = through && facePoint(through.face, through.t, b[2])
    const straightThrough =
      near && (Math.abs(near[0] - b[0]) < 0.02 || Math.abs(near[1] - b[1]) < 0.02) && !blocked(floor, near, near)
    if (near && straightThrough) return [...alongWalls(floor, from, a, near, zones), b]
  }
  const z = over === 'ceiling' ? floor.height : 0
  const straight = (p: P3): P3[] => [p, [p[0], p[1], z]]
  const rise = first ? upright(floor, first, a, z, xy(b), zones) : straight(a)
  const fall = second ? upright(floor, second, b, z, xy(a), zones) : straight(b)
  const [up, down] = [rise.at(-1)!, fall.at(-1)!]
  const above = first ? across(down, up, first.face).reverse() : across(up, down, second?.face)
  return [...rise, ...above, ...fall.toReversed()]
}

/**
 * From a point on a wall to a level, mostly the ceiling or the floor: straight up or down, or where a door or window
 * is in the way first along the wall to beside it, on the side that is better for the way to the goal.
 */
function upright(floor: Floor, { room, face }: OnWall, from: P3, z: number, goal: P2, zones: boolean): P3[] {
  const straight: P3[] = [from, [from[0], from[1], z]]
  if (!blocked(floor, straight[0]!, straight[1]!)) return straight
  const t = faceT(face, xy(from))
  const beside = holes(floor, face)
    .flatMap(([a, b]) => [a - BESIDE, b + BESIDE])
    .concat(face.lo, face.hi)
    .filter((one) => one >= face.lo && one <= face.hi)
    .sort((p, q) => Math.abs(p - t) - Math.abs(q - t))
  let best: { cost: number; path: P3[] } | undefined
  for (const one of beside) {
    const [x, y]: P2 = [from[0] + face.dir[0] * (one - t), from[1] + face.dir[1] * (one - t)]
    for (const height of new Set([from[2], ...(zones ? usualIn(floor) : [])])) {
      const path = tidyPath([from, [from[0], from[1], height], [x, y, height], [x, y, z]])
      const cost = costOf(floor, room, path, height, zones)
      if (cost >= THROUGH) continue
      const whole = cost + Math.abs(x - goal[0]) + Math.abs(y - goal[1])
      if (!best || whole < best.cost - 1e-6) best = { cost: whole, path }
    }
  }
  // With nothing but doors and windows there is no way around them.
  return best?.path ?? straight
}

/** Two pieces at right angles on one level; the last one straight towards the wall of `face`. Without `a`. */
function across(a: P3, b: P3, face?: Face): P3[] {
  const corner: P3 = face && Math.abs(face.out[1]) > Math.abs(face.out[0]) ? [b[0], a[1], a[2]] : [a[0], b[1], a[2]]
  return [a, corner, b]
}

/** Whether a straight piece on a wall goes through a door or window. */
function blocked(floor: Floor, a: P3, b: P3): boolean {
  const middle: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const wall = onWall(floor, middle)
  if (!wall) return false
  const [t, u] = [faceT(wall.face, xy(a)), faceT(wall.face, xy(b))].sort((p, q) => p - q) as P2
  const [low, high] = [a[2], b[2]].sort((p, q) => p - q) as P2
  return holes(floor, wall.face).some(([from, to, sill, top]) => t < to && u > from && low < top && high > sill)
}

/**
 * Whether a point is on the last piece of a wall before a corner that juts into the room: a face ends at the middle of
 * the wall behind that corner, what one sees of it goes on by half of that wall's thickness.
 */
function atCorner(floor: Floor, room: Room, p: P2): boolean {
  const faces = roomFaces(floor, room)
  const past = (face: Face) => Math.max(0, face.lo - faceT(face, p), faceT(face, p) - face.hi)
  return faces.some(
    (face) =>
      Math.abs(before(face, p)) <= 0.05 &&
      faces.some((next) => {
        const off = before(next, p)
        const behind = next !== face && off < 0.02 && off > -next.depth - 0.02
        return behind && past(face) <= next.depth + 0.02 && past(next) <= face.depth + 0.02
      }),
  )
}

const usualIn = (floor: Floor) => [ZONE, floor.height - ZONE]

/** What a way on the walls of a room costs that goes along them at a height. */
function costOf(floor: Floor, room: Room, path: P3[], z: number, zones: boolean): number {
  let cost = lineLength(path) + BEND * path.length
  if (zones && !usualIn(floor).some((zone) => Math.abs(z - zone) <= WIDE)) cost += OFF_ZONE
  path.forEach((p, k) => {
    const next = path[k + 1]
    if (!next) return
    if (blocked(floor, p, next)) cost += THROUGH
    // Where the room is open to the next one there is no wall.
    const middle: P2 = [(p[0] + next[0]) / 2, (p[1] + next[1]) / 2]
    if (!onWall(floor, middle, 0.05) && !atCorner(floor, room, middle)) cost += THROUGH
  })
  return cost
}

/** Around the room on its walls, the cheaper way round and at the best height. */
function alongWalls(floor: Floor, room: Room, a: P3, b: P3, zones: boolean): P3[] {
  const outline = clearOutline(floor, room)
  const n = outline.length
  const sideOfRoom = (p: P3) => {
    const off = outline.map((from, i) => {
      const to = outline[(i + 1) % n]!
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
      const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
      const along = Math.min(length, Math.max(0, (p[0] - from[0]) * dx + (p[1] - from[1]) * dy))
      return Math.hypot(from[0] + dx * along - p[0], from[1] + dy * along - p[1])
    })
    return off.indexOf(Math.min(...off))
  }
  const [i, j] = [sideOfRoom(a), sideOfRoom(b)]
  const corners = (start: number, end: number) => {
    const list: P2[] = []
    for (let k = start; k !== end; k = (k + 1) % n) list.push(outline[(k + 1) % n]!)
    return list
  }
  // On one wall there is a short way; else around to the left or to the right.
  const ways = i === j ? [[]] : [corners(i, j), corners(j, i).reverse()]
  const heights = [...new Set([a[2], b[2], ...(zones ? usualIn(floor) : [])])]
  let best: { cost: number; path: P3[] } | undefined
  for (const way of ways) {
    for (const z of heights) {
      const path = tidyPath([a, [a[0], a[1], z], ...way.map((p): P3 => [p[0], p[1], z]), [b[0], b[1], z], b])
      const cost = costOf(floor, room, path, z, zones)
      if (!best || cost < best.cost - 1e-6) best = { cost, path }
    }
  }
  return best!.path
}

/** The way through several stops: points, or ids of things the line goes to. */
export function routeStops(house: House, floorId: string, stops: (P3 | string)[], options: RouteOptions = {}): P3[] {
  const points = stops.map((stop): P3 => {
    if (typeof stop !== 'string') return stop
    const object = find(house, stop, 'object')
    if (!object) throw new Error(`stops: there is no object "${stop}"`)
    const [x, y, z] = anchorOf(house, object.item)
    const own = object.item.floor
    if (!own) return [x, y, z - floorElevation(house, floorId)]
    return [x, y, round(z + floorElevation(house, own) - floorElevation(house, floorId))]
  })
  return tidyPath(points.flatMap((p, i) => (i ? extend(house, floorId, points[i - 1]!, p, options) : [p])))
}

const lifted = ([x, y, z]: P3, by: number): P3 => [x, y, round(z + by)]

/** The floor a point of a line is on, which may lead to others, and how much higher that is than the line's own. */
export function levelOf(house: House, floorId: string, z: number): { floor: string; by: number } {
  const own = floorElevation(house, floorId)
  const height = house.floors.find((f) => f.id === floorId)?.height ?? 0
  if (z > -0.01 && z < height + 0.01) return { floor: floorId, by: 0 }
  const floor = house.floors.findLast((f) => floorElevation(house, f.id) <= z + own + 0.01)?.id ?? floorId
  return { floor, by: floorElevation(house, floor) - own }
}

/** Like `route`, but the end may be on another floor: heights count from the line's own floor. */
export function extend(house: House, floorId: string, a: P3, b: P3, options: RouteOptions = {}): P3[] {
  const { floor, by } = levelOf(house, floorId, b[2])
  return route(house, floor, lifted(a, -by), lifted(b, -by), options).map((p) => lifted(p, by))
}

// ---------------------------------------------------------------- what one measures

export interface Measures {
  /** Above the floor. */
  height: number
  /** To the nearer corner of the room, along the wall. */
  corner?: { distance: number; side: 'left' | 'right' }
}

/** Where a point is, as somebody measures it who stands before the wall, on the floor it is on. */
export function measuresAt(house: House, lineFloor: string, onLine: P3): Measures {
  const { floor: floorId, by } = levelOf(house, lineFloor, onLine[2])
  const point = lifted(onLine, -by)
  const floor = house.floors.find((f) => f.id === floorId)
  const wall = floor && onWall(floor, xy(point))
  if (!wall) return { height: point[2] }
  const { face, t } = wall
  const [low, high] = [t - face.lo, face.hi - t]
  // Looking at the wall, against `out`.
  const upIsRight = face.dir[0] * -face.out[1] + face.dir[1] * face.out[0] > 0
  const distance = Math.min(low, high)
  return { height: point[2], corner: { distance, side: low <= high === upIsRight ? 'left' : 'right' } }
}

/** The same point at another distance from that corner. */
export function fromCorner(house: House, lineFloor: string, point: P3, distance: number): P3 | undefined {
  const { floor: floorId } = levelOf(house, lineFloor, point[2])
  const floor = house.floors.find((f) => f.id === floorId)
  const wall = floor && onWall(floor, xy(point))
  if (!wall) return undefined
  const { face, t } = wall
  const goal = t - face.lo <= face.hi - t ? face.lo + distance : face.hi - distance
  return facePoint(face, Math.min(face.hi, Math.max(face.lo, goal)), point[2])
}

/** The place on a line nearest to a point: the number of the piece and the point on it. */
export function nearestOn(path: P3[], point: P3): { piece: number; at: P3 } {
  let best = { piece: 0, at: path[0]!, off: Infinity }
  path.slice(1).forEach((end, piece) => {
    const from = path[piece]!
    const way = end.map((n, i) => n - from[i]!) as P3
    const length = way.reduce((sum, n) => sum + n * n, 0) || 1
    const share = way.reduce((sum, n, i) => sum + n * (point[i]! - from[i]!), 0) / length
    const at = from.map((n, i) => n + way[i]! * Math.min(1, Math.max(0, share))) as P3
    const off = distance(at, point)
    if (off < best.off) best = { piece, at, off }
  })
  return { piece: best.piece, at: best.at.map((n) => round(n)) as P3 }
}

/**
 * Moves a piece of a line sideways, with those that go on straight across that direction; what leads there gets
 * longer or shorter. An end with a thing at it stays there. Undefined: the pieces beside it would get slanted.
 */
export function movePiece(house: House, line: Line, piece: number, by: P3): P3[] | undefined {
  const { path } = line
  const size = Math.hypot(...by)
  if (size < 0.0005) return path
  const along = (i: number) => {
    const way = path[i + 1]!.map((n, k) => n - path[i]![k]!) as P3
    return Math.abs(way.reduce((sum, n, k) => sum + n * by[k]!, 0)) / size / (Math.hypot(...way) || 1)
  }
  if (along(piece) > 0.01) return undefined
  let [first, last] = [piece, piece]
  while (first > 0 && along(first - 1) < 0.01) first--
  while (last < path.length - 2 && along(last + 1) < 0.01) last++
  // Around a corner it can go up and down, but not along one of the walls.
  if (Math.abs(by[2]) < size - 0.0005 && last > first) return undefined
  if ((first > 0 && along(first - 1) < 0.99) || (last < path.length - 2 && along(last + 1) < 0.99)) return undefined
  const moved = path.map((p, i): P3 => (i >= first && i <= last + 1 ? (p.map((n, k) => n + by[k]!) as P3) : p))
  const own = floorElevation(house, line.floor)
  const ends = house.objects.flatMap((o) =>
    o.floor ? [lifted(anchorOf(house, o), floorElevation(house, o.floor) - own)] : [],
  )
  const held = (p: P3) => ends.some((end) => distance(end, p) < 0.03)
  return tidyPath([
    ...(first === 0 && held(path[0]!) ? [path[0]!] : []),
    ...moved,
    ...(last === path.length - 2 && held(path.at(-1)!) ? [path.at(-1)!] : []),
  ])
}

const near = (a: P3, b: P3) => distance(a, b) <= 0.03

/** Where the lines end, above the ground. */
const endsOf = (house: House) =>
  (house.lines ?? []).map(({ id, type, floor, path }) => {
    const ground = floorElevation(house, floor)
    return { id, type, ends: [lifted(path[0]!, ground), lifted(path.at(-1)!, ground)] as const }
  })

/**
 * Whether a line only goes past a place on its way. All lines run in the same zones, so that says nothing by itself; but
 * where one of another kind ends, or one that comes from the same place as this one, that one is meant for it.
 */
function goesPast(house: House, line: Line, place: P3, all: ReturnType<typeof endsOf>): boolean {
  const ground = floorElevation(house, line.floor)
  const [at, first, last] = [place, line.path[0]!, line.path.at(-1)!].map((p) => lifted(p, ground)) as [P3, P3, P3]
  if (near(at, first) || near(at, last)) return false
  return all.some(({ id, type, ends: [a, b] }) => {
    if (id === line.id || (!near(a, at) && !near(b, at))) return false
    const other = near(a, at) ? b : a
    return type !== line.type || near(other, first) || near(other, last)
  })
}

/**
 * The way of a line that still runs as `routeStops` lays it, laid again with the stop at `old` moved to `end`.
 * Undefined: somebody has measured or drawn it otherwise, and only the piece that leads to the thing may change.
 */
function laidAgain(house: House, line: Line, old: P3, end: P3, between: P3[]): P3[] | undefined {
  if (line.state === 'measured') return undefined
  const { path } = line
  const [first, last] = [path[0]!, path.at(-1)!]
  const middle = [...between, old]
    .filter((p) => !near(p, first) && !near(p, last))
    .flatMap((p) => {
      const { piece, at } = nearestOn(path, p)
      // The point on the line: something may hang a centimetre beside it.
      return near(at, p) ? [{ at, way: lineLength([...path.slice(0, piece + 1), at]) }] : []
    })
    .sort((a, b) => a.way - b.way)
    .map(({ at }) => at)
  const stops = [first, ...middle, last]
  for (const over of ['ceiling', 'floor'] as const) {
    const laid = routeStops(house, line.floor, stops, { over })
    if (laid.length !== path.length || laid.some((p, i) => distance(p, path[i]!) > 0.004)) continue
    const moved = stops.map((p) => (near(p, old) ? end : p))
    return routeStops(house, line.floor, moved, { over })
  }
  return undefined
}

/** Lines go along (`followLines`) with all things of these ids that are elsewhere now; `before`: the house as it was. */
export function followAll(before: House, after: House, ids: ReadonlySet<string>): string[] {
  if (!after.lines?.length) return []
  const was = new Map(before.objects.flatMap((one) => (ids.has(one.id) && one.floor ? [[one.id, one] as const] : [])))
  let moves = after.objects.flatMap((now, i) => {
    const old = was.get(now.id)
    if (!old || old.floor !== now.floor) return []
    const [end, to] = [anchorOf(before, old), anchorOf(after, now)]
    return distance(end, to) < 0.002 ? [] : [{ i, now, old, end, to, lines: new Set<Line>() }]
  })
  // Which line is whose is known now; later one thing may be where another one was.
  for (const line of after.lines) {
    const own = moves.filter(({ old, end }) => {
      const at = lifted(end, floorElevation(before, old.floor!) - floorElevation(before, line.floor))
      return distance(nearestOn(line.path, at).at, at) < 0.03
    })
    // Between two that have changed places it is right as it is.
    if (!own.every(({ to }) => own.some(({ end }) => distance(end, to) < 0.03)))
      for (const { lines } of own) lines.add(line)
  }
  moves = moves.filter(({ lines }) => lines.size)
  for (const { i, old } of moves) after.objects[i] = old
  const changed: string[] = []
  while (moves.length) {
    // First one that comes to where no other one still is: two on one line would be taken for one.
    const free = moves.findIndex(({ to }) => !moves.some(({ end }) => distance(end, to) < 0.03))
    const [{ i, now, end, to, lines }] = moves.splice(Math.max(0, free), 1) as [(typeof moves)[number]]
    after.objects[i] = now
    changed.push(...followLines(after, now, end, to, lines))
  }
  return [...new Set(changed)]
}

/** The lines that ended at a thing before it was moved, or led through it, go to where it is now; their ids. */
export function followLines(
  house: House,
  object: HouseObject,
  before: P3,
  now = object.floor && Array.isArray(object.position) ? anchorOf(house, object) : before,
  only?: ReadonlySet<Line>,
): string[] {
  if (!object.floor) return []
  if (distance(now, before) < 0.002) return []
  const ground = floorElevation(house, object.floor)
  // As they were before the first of them changed.
  const all = endsOf(house)
  return (house.lines ?? []).flatMap((line) => {
    if (only && !only.has(line)) return []
    const by = ground - floorElevation(house, line.floor)
    const [old, end] = [lifted(before, by), lifted(now, by)]
    const { piece, at } = nearestOn(line.path, old)
    if (distance(at, old) > 0.03 || goesPast(house, line, old, all)) return []
    // What leads there from both sides; an end has only one.
    const left = line.path.slice(0, piece + 1).filter((p) => distance(p, old) > 0.03)
    const right = line.path.slice(piece + 1).filter((p) => distance(p, old) > 0.03)
    const things = house.objects.filter((o) => o.floor && o.id !== object.id)
    const placeOf = (o: HouseObject) =>
      lifted(anchorOf(house, o), floorElevation(house, o.floor!) - floorElevation(house, line.floor))
    const others = things.map(placeOf)
    const between = others.filter((p) => !goesPast(house, line, p, all))
    const again = laidAgain(house, line, old, end, between)
    if (again && again.length > 1) {
      line.path = again
      return [line.id]
    }
    /** From `end` to the rest of the line; not first to a corner of the way before and then back again. */
    const joined = (rest: P3[]): P3[] => {
      if (!rest.length) return []
      const way = extend(house, line.floor, rest[0]!, end, { zones: line.state !== 'measured' }).toReversed()
      const path = tidyPath([...way, ...rest])
      for (let i = path.findIndex((p) => distance(p, rest[0]!) < 0.004); i > 0 && i < path.length - 1;) {
        const [a, b, c] = [path[i - 1]!, path[i]!, path[i + 1]!]
        const back = Math.abs(Math.abs(distance(a, b) - distance(b, c)) - distance(a, c)) < 0.0005
        if (!back || others.some((other) => distance(other, b) < 0.03)) break
        path.splice(i, 1)
      }
      return path
    }
    const path = tidyPath([...joined(left.toReversed()).toReversed(), ...joined(right)])
    if (path.length < 2) return []
    line.path = path
    return [line.id]
  })
}

/**
 * After a floor got another height or elevation: every point of a line stays as high above its floor as it was, at the
 * ceiling it stays there. `before`: the house until then. The ids of the lines that changed.
 */
export function followFloors(before: House, house: House): string[] {
  return (house.lines ?? []).flatMap((line) => {
    const own = floorElevation(house, line.floor)
    const path = line.path.map(([x, y, z]): P3 => {
      const { floor: id, by } = levelOf(before, line.floor, z)
      const [was, is] = [before, house].map((one) => one.floors.find((f) => f.id === id)!.height) as [number, number]
      const height = z - by
      const now = height > was - 0.011 ? is + height - was : Math.min(height, is)
      return [x, y, round(now + floorElevation(house, id) - own)]
    })
    if (path.every((p, i) => Math.abs(p[2] - line.path[i]![2]) < 0.0015)) return []
    const tidy = tidyPath(path)
    line.path = tidy.length > 1 ? tidy : path
    return [line.id]
  })
}

/** Whether a floor has a part of the line. */
export function onFloor(house: House, line: Line, floorId: string): boolean {
  if (line.floor === floorId) return true
  const floor = house.floors.find((f) => f.id === floorId)
  if (!floor || !house.floors.some((f) => f.id === line.floor)) return false
  const by = floorElevation(house, line.floor) - floorElevation(house, floorId)
  const heights = line.path.map((p) => p[2] + by)
  return Math.max(...heights) > 0.05 && Math.min(...heights) < floor.height - 0.05
}

/** The sockets, switches and lamp outlets among these things that no cable goes to or past. */
export function withoutCable(house: House, ids: Iterable<string>): string[] {
  const wanted = new Set(ids)
  const above = new Map(house.floors.map((f) => [f.id, floorElevation(house, f.id)]))
  const cables = (house.lines ?? []).filter((l) => (l.type === 'power' || l.type === 'network') && above.has(l.floor))
  return house.objects
    .filter((o) => wanted.has(o.id) && isOutlet(o.type) && o.type !== 'fusebox' && above.has(o.floor ?? ''))
    .filter((o) => {
      const [x, y, z] = anchorOf(house, o)
      return !cables.some((line) => {
        const point: P3 = [x, y, z + above.get(o.floor!)! - above.get(line.floor)!]
        return distance(nearestOn(line.path, point).at, point) < 0.1
      })
    })
    .map((o) => o.id)
}

/** The room a line is mostly in. */
export function roomOfLine(house: House, line: Line): Room | undefined {
  const floor = house.floors.find((f) => f.id === line.floor)
  const middle = floor && line.path[Math.floor(line.path.length / 2)]!
  return middle && floor.rooms.find((room) => pointInPolygon(xy(middle), room.outline))
}
