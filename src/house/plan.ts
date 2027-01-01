import { partBoxes, partsSize } from './catalog.js'
import type { Floor, House, Opening, P2, Rect, Room, Side, View, Wall } from './schema.js'
import { PLINTH, SLAB } from './schema.js'

/** A cellar is looked at without the garden on top of it: no ground, no zones and nothing that stands outside. */
export function buried(house: House, view: View): boolean {
  return house.floors.some((floor) => floor.id === view) && floorElevation(house, view) < 0
}

/** Height of a floor's surface above the ground. */
export function floorElevation(house: House, floorId: string): number {
  let z = PLINTH + (house.building ? house.building.storey * ((house.floors[0]?.height ?? 0) + SLAB) : 0)
  for (const floor of house.floors) {
    z = floor.elevation ?? z
    if (floor.id === floorId) return z
    z += floor.height + SLAB
  }
  throw new Error(`No floor "${floorId}"`)
}

/**
 * The house with its floors from the bottom up, each as high as it was; the same one when they are. Everything takes
 * the floor after another one for the one above it.
 */
export function inOrder(house: House): House {
  const heights = house.floors.map((floor) => floorElevation(house, floor.id))
  if (!heights.every(Number.isFinite) || heights.every((z, i) => !i || z >= heights[i - 1]!)) return house
  const order = [...heights.keys()].sort((a, b) => heights[a]! - heights[b]!)
  const floors = order.map((i, k): Floor => {
    const floor = house.floors[i]!
    // On top of another floor than before it needs a height of its own, or a higher cellar would lift the house.
    const same = floor.elevation !== undefined || i === (order[k - 1] ?? -1) + 1
    return same ? floor : { ...floor, elevation: Math.round(heights[i]! * 1e4) / 1e4 }
  })
  return { ...house, floors }
}

/** Where a wall or an opening in it is seen: an outer one from outside, unless most of it is under the ground. */
export function wallView(house: House, floor: Floor, wall: Wall, opening?: Opening): View {
  const middle = opening ? opening.sill + opening.height / 2 : floor.height / 2
  return wall.exterior && floorElevation(house, floor.id) + middle > 0 ? 'outside' : floor.id
}

export function wallLength(wall: Wall): number {
  return Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1])
}

/** Unit vector from `from` to `to`. */
export function wallDirection(wall: Wall): P2 {
  const l = wallLength(wall) || 1
  return [(wall.to[0] - wall.from[0]) / l, (wall.to[1] - wall.from[1]) / l]
}

/** Point at `distance` along the centre line, `offset` metres to the left of the direction. */
export function wallPoint(wall: Wall, distance: number, offset = 0): P2 {
  const [dx, dy] = wallDirection(wall)
  return [wall.from[0] + dx * distance - dy * offset, wall.from[1] + dy * distance + dx * offset]
}

export function openingPoint(wall: Wall, opening: Opening): P2 {
  return wallPoint(wall, opening.at)
}

export function pointInPolygon([x, y]: P2, polygon: P2[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!
    const [xj, yj] = polygon[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** A point well inside of an outline: the middle of its widest part, seen from south to north. */
export function innerPoint(outline: P2[]): P2 {
  const levels = [...new Set(outline.map(([, y]) => y))].sort((a, b) => a - b)
  let widest = 0
  let point = outline[0]!
  for (const [i, low] of levels.slice(0, -1).entries()) {
    const y = (low + levels[i + 1]!) / 2
    const crossings = outline
      .flatMap(([xa, ya], k) => {
        const [xb, yb] = outline[(k + 1) % outline.length]!
        return ya > y !== yb > y ? [xa + ((xb - xa) * (y - ya)) / (yb - ya)] : []
      })
      .sort((a, b) => a - b)
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const [from, to] = [crossings[k]!, crossings[k + 1]!]
      if (to - from > widest) [widest, point] = [to - from, [(from + to) / 2, y]]
    }
  }
  return point
}

/** The middle of an outline; where that lies outside of it or at its edge (an L), a point well inside. */
export function middleIn(outline: P2[]): P2 {
  const [w, s, e, n] = bounds(outline)
  const middle: P2 = [(w + e) / 2, (s + n) / 2]
  const around = [-0.1, 0.1].flatMap((dx) => [-0.1, 0.1].map((dy): P2 => [middle[0] + dx, middle[1] + dy]))
  return around.every((p) => pointInPolygon(p, outline)) ? middle : innerPoint(outline)
}

export function roomAt(floor: Floor, point: P2): Room | undefined {
  return floor.rooms.find((room) => pointInPolygon(point, room.outline))
}

export function bounds(points: P2[]): Rect {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

/** What one can use outside: the plot, and what was drawn beyond it (a street in front of it). */
export function groundsOf({ scene }: House): Rect {
  const [w, s, e, n] = scene.plot
  return bounds([[w, s], [e, n], ...scene.zones.flatMap((zone) => zone.outline)])
}

/** Signed area: positive when counter-clockwise. */
export function area(polygon: P2[]): number {
  let sum = 0
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    sum += polygon[j]![0] * polygon[i]![1] - polygon[i]![0] * polygon[j]![1]
  }
  return sum / 2
}

/** A rectangle along the axes. */
export function isBox(outline: P2[]): boolean {
  const [w, s, e, n] = bounds(outline)
  return outline.length === 4 && Math.abs(area(outline) - (e - w) * (n - s)) < 0.01
}

/** Drops consecutive identical points and a closing copy of the first point. */
export function dedupeOutline(points: P2[]): P2[] {
  const out: P2[] = []
  for (const p of points) {
    const prev = out.at(-1)
    if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 1e-6) continue
    out.push(p)
  }
  while (out.length > 1 && Math.hypot(out[0]![0] - out.at(-1)![0], out[0]![1] - out.at(-1)![1]) < 1e-6) {
    out.pop()
  }
  return out
}

/** Spots along `wall` where another wall of `floor` ends on or crosses it. */
export function wallJunctions(floor: Floor, wall: Wall): { wall: Wall; from: number; to: number }[] {
  const [dx, dy] = wallDirection(wall)
  const length = wallLength(wall)
  const reach = wall.thickness / 2 + 0.05
  const local = ([x, y]: P2): P2 => {
    const [px, py] = [x - wall.from[0], y - wall.from[1]]
    return [px * dx + py * dy, px * -dy + py * dx]
  }
  const hits: { wall: Wall; from: number; to: number }[] = []
  for (const other of floor.walls) {
    if (other.id === wall.id) continue
    const [a0, b0] = local(other.from)
    const [a1, b1] = local(other.to)
    if (Math.abs(b1 - b0) < 1e-4) continue
    const t0 = (-reach - b0) / (b1 - b0)
    const t1 = (reach - b0) / (b1 - b0)
    const loT = Math.max(0, Math.min(t0, t1))
    const hiT = Math.min(1, Math.max(t0, t1))
    if (loT > hiT) continue
    const aLo = Math.min(a0 + loT * (a1 - a0), a0 + hiT * (a1 - a0))
    const aHi = Math.max(a0 + loT * (a1 - a0), a0 + hiT * (a1 - a0))
    if (aHi < -0.05 || aLo > length + 0.05) continue
    hits.push({ wall: other, from: aLo - other.thickness / 2, to: aHi + other.thickness / 2 })
  }
  return hits
}

/** Shorter pieces of a side are where walls meet, not steps in it. */
const STEP = 0.3

/** The sides of a room with how far the walls beside them reach into it, piece by piece. */
function sidesOf(floor: Floor, room: Room) {
  const outline = dedupeOutline(room.outline)
  return outline.map((from, i) => {
    const to = outline[(i + 1) % outline.length]!
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
    const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const beside = floor.walls.flatMap((wall) => {
      const [a, b] = [wall.from, wall.to].map(([x, y]) => {
        const [px, py] = [x - from[0], y - from[1]]
        return { along: px * dx + py * dy, off: Math.abs(py * dx - px * dy) }
      }) as [{ along: number; off: number }, { along: number; off: number }]
      const [start, end] = [Math.max(0, Math.min(a.along, b.along)), Math.min(length, Math.max(a.along, b.along))]
      return a.off < 0.06 && b.off < 0.06 && end - start > 0.1 ? [{ start, end, depth: wall.thickness / 2 }] : []
    })
    const stops = [...new Set([0, ...beside.flatMap(({ start, end }) => [start, end]), length])].sort((a, b) => a - b)
    const pieces = stops.slice(1).map((end, k) => {
      const start = stops[k]!
      const middle = (start + end) / 2
      const here = beside.filter((wall) => wall.start < middle && wall.end > middle).map((wall) => wall.depth)
      return { start, end, depth: Math.max(0, ...here) }
    })
    const long = pieces.filter((piece) => piece.end - piece.start >= STEP)
    const parts: { start: number; depth: number }[] = []
    // A side with short pieces only is as deep as the thickest wall there.
    for (const { start, depth } of long.length
      ? long
      : [{ start: 0, depth: Math.max(...pieces.map((p) => p.depth)) }]) {
      if (Math.abs((parts.at(-1)?.depth ?? -1) - depth) > 1e-6) parts.push({ start: parts.length ? start : 0, depth })
    }
    return { from, dx, dy, parts }
  })
}

/** A room from wall to wall: its outline runs along the middle of the walls. */
export function clearOutline(floor: Floor, room: Room): P2[] {
  const edges = sidesOf(floor, room).flatMap(({ from, dx, dy, parts }) =>
    parts.map(({ start, depth }) => ({ x: from[0] + dx * start, y: from[1] + dy * start, dx, dy, depth })),
  )
  // Counter-clockwise: the room is on the left.
  const inside = (x: number, y: number, { dx, dy, depth }: (typeof edges)[0]): P2 => [x - dy * depth, y + dx * depth]
  return edges.flatMap((edge, i) => {
    const before = edges.at(i - 1)!
    const cross = before.dx * edge.dy - before.dy * edge.dx
    const own = inside(edge.x, edge.y, edge)
    // One goes on where the other ends; a thicker wall there makes a step.
    if (Math.abs(cross) < 0.01)
      return Math.abs(before.depth - edge.depth) < 1e-6 ? [own] : [inside(edge.x, edge.y, before), own]
    const [x, y] = inside(before.x, before.y, before)
    const t = ((own[0] - x) * edge.dy - (own[1] - y) * edge.dx) / cross
    return [[x + before.dx * t, y + before.dy * t]]
  })
}

/** Width and depth of a room with four walls along the axes, as large as they are everywhere in it. */
export function clearSize(floor: Floor, room: Room): P2 {
  const [w, s, e, n] = bounds(room.outline)
  const size: P2 = [e - w, n - s]
  for (const { dx, parts } of sidesOf(floor, room))
    size[Math.abs(dx) > 0.5 ? 1 : 0] -= Math.max(...parts.map((part) => part.depth))
  return size
}

/** From wall to wall, in square metres; `roomArea` leaves out where stairs come up. */
export const clearArea = (floor: Floor, room: Room): number => Math.max(0, area(clearOutline(floor, room)))

/** Whether the floor above has a room over this point. */
export function hasFloorAbove(house: House, floorId: string, point: P2): boolean {
  const above = house.floors[house.floors.findIndex((f) => f.id === floorId) + 1]
  return above !== undefined && roomAt(above, point) !== undefined
}

/** The floor one enters from the garden: the lowest one that isn't a cellar. */
export function groundFloor(house: House): Floor | undefined {
  return house.floors.find((floor) => floorElevation(house, floor.id) >= 0) ?? house.floors[0]
}

/** The floor one enters from the street or garden; none when the house is a flat upstairs. */
export const streetFloor = (house: House): Floor | undefined =>
  house.building?.storey ? undefined : groundFloor(house)

/** The compass side a direction points to. */
export function sideOf([dx, dy]: P2): Side {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'east' : 'west'
  return dy > 0 ? 'north' : 'south'
}

export const SIDE_VECTOR: Record<Side, P2> = { north: [0, 1], east: [1, 0], south: [0, -1], west: [-1, 0] }

/** Between two sides: from there one sees both. */
export type Corner = 'north-east' | 'south-east' | 'south-west' | 'north-west'

/** The way to each side and each corner, of length 1. */
export const DIRECTION_VECTOR: Record<Side | Corner, P2> = {
  ...SIDE_VECTOR,
  'north-east': [Math.SQRT1_2, Math.SQRT1_2],
  'south-east': [Math.SQRT1_2, -Math.SQRT1_2],
  'south-west': [-Math.SQRT1_2, -Math.SQRT1_2],
  'north-west': [-Math.SQRT1_2, Math.SQRT1_2],
}

export const isCorner = (from: string | undefined): from is Corner =>
  from !== undefined && Object.hasOwn(DIRECTION_VECTOR, from) && !Object.hasOwn(SIDE_VECTOR, from)

/** Bounds of the building on the plan (centre lines of all walls); without walls its rooms or shell parts, else a spot on the plot. */
export function houseBounds({ floors, objects, scene }: House): Rect {
  const walls = floors.flatMap((f) => f.walls.flatMap((w) => [w.from, w.to]))
  if (walls.length) return bounds(walls)
  const rooms = floors.flatMap((f) => f.rooms.flatMap((room) => room.outline))
  if (rooms.length) return bounds(rooms)
  const shellPts = objects.flatMap((object): P2[] => {
    if (object.floor !== undefined || object.type !== 'custom' || !object.parts?.length) return []
    const natural = partsSize(object.parts)
    const [sx, sy] = object.size ? [object.size[0] / natural[0], object.size[1] / natural[1]] : [1, 1]
    const rad = (object.rotation * Math.PI) / 180
    const [c, s] = [Math.cos(rad), Math.sin(rad)]
    return object.parts
      .flatMap(partBoxes)
      .flatMap(({ min, max }): P2[] => [
        [min[0] * sx, min[1] * sy],
        [max[0] * sx, min[1] * sy],
        [max[0] * sx, max[1] * sy],
        [min[0] * sx, max[1] * sy],
      ])
      .map(([x, y]): P2 => [object.position[0] + x * c - y * s, object.position[1] + x * s + y * c])
  })
  if (shellPts.length) return bounds(shellPts)
  const [w, s, e, n] = scene.plot
  return bounds([[(w + e) / 2, (s + n) / 2]])
}
