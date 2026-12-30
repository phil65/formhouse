import { buildingRect } from './building.js'
import { CATALOG, objectSize } from './catalog.js'
import { outsideBy } from './motion.js'
import { isFlight } from './meant.js'
import { liftOf } from './rests.js'
import { isStairs, upStairs } from './stairs.js'
import { isWalledOff } from './terrain.js'
import { find } from './find.js'
import { footprint, frontOf, openingRooms } from './place.js'
import {
  area,
  bounds,
  groundsOf,
  floorElevation,
  innerPoint,
  middleIn,
  pointInPolygon,
  roomAt,
  streetFloor,
  wallDirection,
  wallLength,
  wallPoint,
} from './plan.js'
import type { Floor, House, HouseObject, Opening, P2, Rect, Room, Wall } from './schema.js'

/** Where someone stands who walks through the house. */
export interface Walker {
  position: P2
  /** Undefined = outside. */
  floor: string | undefined
  /** Height of the feet above the ground. */
  height: number
}

/** Nobody walks nearer to a wall than this. */
const BODY = 0.28
/** Half of what gets through a door: less than the body, or narrow doors would need aiming. */
const SHOULDER = 0.12
/** From the outline of a flat's room to the face of the building at most. */
const FACADE = 0.35
const DOORS = ['door', 'glassdoor', 'passage', 'garage']

const levelOf = (house: House, id: string | undefined) => house.floors.find((f) => f.id === id) ?? streetFloor(house)

/** More than a step up or down nobody goes from the side. */
const STEP = 0.45
/** Under stairs as high as this one can walk. */
const HEADROOM = 2

/** The stairs that begin or end on a floor and what they join. */
function flights(house: House, floor: string | undefined) {
  return house.objects.flatMap((stairs) => {
    const index = isFlight(stairs) ? house.floors.findIndex((f) => f.id === stairs.floor) : -1
    const [low, high] = [house.floors[index], house.floors[index + 1]]
    return low && high && (low.id === floor || high.id === floor) ? [{ stairs, low, high }] : []
  })
}

/** Whether a wall is in the way at a point; doors let through. */
function blocked(level: Floor, [x, y]: P2): boolean {
  return level.walls.some((wall) => {
    const [dx, dy] = wallDirection(wall)
    const [px, py] = [x - wall.from[0], y - wall.from[1]]
    const along = px * dx + py * dy
    const off = Math.abs(px * -dy + py * dx)
    const reach = wall.thickness / 2 + BODY
    if (off > reach || along < -BODY || along > wallLength(wall) + BODY) return false
    return !wall.openings.some(
      (o) => DOORS.includes(o.type) && o.sill < 0.3 && Math.abs(along - o.at) < Math.max(0.2, o.width / 2 - SHOULDER),
    )
  })
}

/** The floor and height someone has at a point, coming from `floor` at this height; undefined = can't go there. */
function standAt(house: House, floor: string | undefined, point: P2, from?: number): Walker | undefined {
  // In a stairwell one flight lies above the other: the one within reach counts, whichever comes first.
  let best: { stand: Walker; off: number } | undefined
  let refused = false
  for (const { stairs, low, high } of flights(house, floor)) {
    const t = upStairs(stairs, point)
    if (t === undefined) continue
    const [bottom, top] = [floorElevation(house, low.id), floorElevation(house, high.id)]
    const height = bottom + (top - bottom) * t
    const off = Math.abs(height - (from ?? (floor === low.id ? bottom : top)))
    // Beneath them where they are high enough.
    if (from !== undefined && height - from > HEADROOM) continue
    // Not from the side; somewhere to begin is not in the middle of the air, nor under the stairs.
    if (from === undefined ? (floor === low.id ? t > 0.75 : t < 0.25) : off > STEP) refused = true
    else if (!best || off < best.off)
      best = { stand: { position: point, floor: t < 0.5 ? low.id : high.id, height }, off }
  }
  if (best || refused) return best?.stand
  const level = levelOf(house, floor)
  if (level && blocked(level, point)) return undefined
  const ground = streetFloor(house)
  const inside = level && roomAt(level, point)
  // Off the stairs only where they begin and end.
  const far = level && from !== undefined ? Math.abs(floorElevation(house, level.id) - from) : 0
  if (floor !== undefined && inside && far > STEP) return undefined
  if (inside) return { position: point, floor: level.id, height: floorElevation(house, level.id) }
  // Through a door on the ground floor one gets outside; upstairs there is nothing to stand on.
  if (floor !== undefined && level !== ground) {
    // In a doorway, on the line between two rooms.
    const near = level?.rooms.some((r) => !r.open && outsideBy(point, r.outline) <= 0.2)
    return near ? { position: point, floor, height: floorElevation(house, floor) } : undefined
  }
  const block = buildingRect(house)
  if (block && inside === undefined) {
    // Into the building only through the doors of a flat on the ground floor.
    const [x0, y0, x1, y1] = block
    const [x, y] = point
    const solid = x > x0 - BODY && x < x1 + BODY && y > y0 - BODY && y < y1 + BODY
    if (solid && !ground?.rooms.some((r) => leadsInto(ground, r, point, block))) return undefined
  }
  const [w, s, e, n] = groundsOf(house)
  if (point[0] < w || point[0] > e || point[1] < s || point[1] > n) return undefined
  const zone = house.scene.zones.findLast((z) => pointInPolygon(point, z.outline))
  return { position: point, floor: undefined, height: zone?.elevation ?? 0 }
}

/** Whether only the facade is between a point and a room, with a door in it: beside the flat the building is solid. */
function leadsInto(floor: Floor, { outline }: Room, [x, y]: P2, [w, s, e, n]: Rect): boolean {
  return outline.some(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length]!
    const [dx, dy] = [bx - ax, by - ay]
    const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    const [toX, toY] = [ax + dx * k - x, ay + dy * k - y]
    const far = Math.hypot(toX, toY)
    const [outX, outY] = [x + toX - (toX / (far || 1)) * FACADE, y + toY - (toY / (far || 1)) * FACADE]
    if (outX > w && outX < e && outY > s && outY < n) return false
    // A little further than its edge, which is the middle of the wall.
    const more = 1 + 0.01 / (far || 1)
    return far <= FACADE + BODY && !isWalledOff(floor, [x, y], [x + toX * more, y + toY * more])
  })
}

/** One step: as far as the walls allow, along them where they are in the way. */
export function step(house: House, from: Walker, [dx, dy]: P2): Walker {
  const [x, y] = from.position
  const parts = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.08))
  if (parts > 1) {
    let at = from
    for (let i = 0; i < parts; i++) at = step(house, at, [dx / parts, dy / parts])
    return at
  }
  return (
    standAt(house, from.floor, [x + dx, y + dy], from.height) ??
    standAt(house, from.floor, [x + dx, y], from.height) ??
    standAt(house, from.floor, [x, y + dy], from.height) ??
    from
  )
}

/** A spot near a point where one can stand; for a room its middle. */
export function standNear(
  house: House,
  floor: string | undefined,
  [x, y]: P2,
  fits: (spot: Walker) => boolean = () => true,
): Walker | undefined {
  for (let r = 0; r < 3; r += 0.25) {
    for (let i = 0; i < (r ? 12 : 1); i++) {
      const a = (i / 12) * Math.PI * 2
      const spot = standAt(house, floor, [x + Math.cos(a) * r, y + Math.sin(a) * r])
      if (spot && spot.floor === floor && fits(spot)) return spot
    }
  }
  return undefined
}

/** Just inside the front door of a flat, looking into it. */
function behindDoor(house: House, level: Floor): (Walker & { facing: P2 }) | undefined {
  for (const wall of level.walls) {
    const door = wall.openings.find((o) => o.type === 'door' && /front|entr|eingang|wohnung/i.test(o.id))
    if (!door) continue
    const [dx, dy] = wallDirection(wall)
    const at = (by: number): P2 => [wall.from[0] + dx * door.at - dy * by, wall.from[1] + dy * door.at + dx * by]
    // From the hall one gets on into other rooms, from the stairwell only into the flat.
    const worth = (by: number) => {
      const room = roomAt(level, at(by))
      if (!room) return -1
      const ways = level.walls.flatMap((other) =>
        other.openings.filter((o) => openingRooms(level, other, o).includes(room)),
      )
      return ways.length * 1000 + area(room.outline)
    }
    const side = worth(0.6) >= worth(-0.6) ? 1 : -1
    const stand = standNear(house, level.id, at(side * 0.9))
    if (!stand) continue
    // Towards most of the other doors and windows; without any, straight on.
    const [x, y] = stand.position
    const room = roomAt(level, stand.position)
    const others = level.walls.flatMap((other) =>
      other.openings.flatMap((o): P2[] =>
        o !== door && openingRooms(level, other, o).includes(room) ? [wallPoint(other, o.at)] : [],
      ),
    )
    const [ax, ay]: P2 = [-dy * side, dx * side]
    const views = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].map((turn) => {
      const way: P2 = [ax * Math.cos(turn) - ay * Math.sin(turn), ay * Math.cos(turn) + ax * Math.sin(turn)]
      const seen = others.reduce((sum, [a, b]) => {
        const far = Math.hypot(a - x, b - y) || 1
        // Well in the picture, and not right beside one's shoulder.
        const middle = ((a - x) * way[0] + (b - y) * way[1]) / far
        return sum + (middle > 0.75 ? middle * Math.min(1, far / 1.5) : 0)
      }, 0)
      return { seen, facing: [x + way[0] * 3, y + way[1] * 3] as P2 }
    })
    const { facing } = views.reduce((best, view) => (view.seen > best.seen + 0.05 ? view : best))
    return { ...stand, facing }
  }
  return undefined
}

/** Where a walk begins: outside in front of the front door, on a floor in the middle of its largest room. */
export function startAt(house: House, floor: string | undefined): Walker & { facing: P2 } {
  const level = house.floors.find((f) => f.id === floor)
  const inFlat = level && house.building && behindDoor(house, level)
  if (inFlat) return inFlat
  if (level) {
    const size = (o: P2[]) => {
      const xs = o.map((p) => p[0])
      const ys = o.map((p) => p[1])
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const
    }
    const [w, s, e, n] = level.rooms
      .map((room) => size(room.outline))
      .sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0] ?? [0, 0, 0, 0]
    // From its south side: the whole room is in front.
    const spot = standNear(house, floor, [(w + e) / 2, s + 0.9])
    if (spot) return { ...spot, facing: [(w + e) / 2, n] }
  }
  const block = buildingRect(house)
  if (block) {
    const middle = (block[0] + block[2]) / 2
    const spot = standNear(house, undefined, [middle, block[1] - 9])
    if (spot) return { ...spot, facing: [middle, block[1]] }
  }
  const ground = streetFloor(house)
  for (const wall of ground?.walls ?? []) {
    const door = wall.exterior && wall.openings.find((o) => o.type === 'door')
    if (!door) continue
    const [dx, dy] = wallDirection(wall)
    const middle: P2 = [wall.from[0] + dx * door.at, wall.from[1] + dy * door.at]
    for (const side of [1, -1]) {
      const spot: P2 = [middle[0] - dy * side * 4.5, middle[1] + dx * side * 4.5]
      if (roomAt(ground!, [middle[0] - dy * side * 0.4, middle[1] + dx * side * 0.4])) continue
      const stand = standNear(house, undefined, spot)
      if (stand) return { ...stand, facing: middle }
    }
  }
  const [w, s, e, n] = house.scene.plot
  return { position: [(w + e) / 2, s + 1], floor: undefined, height: 0, facing: [(w + e) / 2, (s + n) / 2] }
}

/**
 * Where to stand to see a room: as far from its middle as one can, with nothing tall right before one's eyes, looking
 * across it.
 */
export function standIn(house: House, floor: Floor, { outline }: Room): (Walker & { facing: P2 }) | undefined {
  const middle = innerPoint(outline)
  const [w, s, e, n] = bounds(outline)
  // Not in a doorway: its frame would fill half the picture.
  const closed = { ...floor, walls: floor.walls.map((wall) => ({ ...wall, openings: [] })) }
  let best: { spot: Walker; far: number } | undefined
  for (let x = w + 0.4; x < e; x += 0.4) {
    for (let y = s + 0.4; y < n; y += 0.4) {
      const far = Math.hypot(x - middle[0], y - middle[1])
      if (far <= (best?.far ?? 0) || !pointInPolygon([x, y], outline) || blocked(closed, [x, y])) continue
      const spot = standAt(house, floor.id, [x, y])
      if (spot?.floor !== floor.id) continue
      // Half a step, a step and two ahead, and what lies between: around a corner one sees only a wall.
      const free = [0, 0.4, 0.8, 1.6, far / 2].every((by) => {
        const t = Math.min(1, by / far)
        const position: P2 = [x + (middle[0] - x) * t, y + (middle[1] - y) * t]
        return pointInPolygon(position, outline) && !boxedIn(house, { ...spot, position })
      })
      if (free) best = { spot, far }
    }
  }
  if (best && best.far >= 0.5) return { ...best.spot, facing: middle }
  // In a tiny room one stands in the middle and looks along it. Never in the next one, behind its wall.
  const inside = ({ position }: Walker) => pointInPolygon(position, outline)
  const spot =
    best?.spot ??
    standNear(house, floor.id, middle, (at) => inside(at) && !boxedIn(house, at)) ??
    standNear(house, floor.id, middle, inside)
  return spot && { ...spot, facing: across([w, s, e, n], spot.position) }
}

/** Whether one would look at the inside of a wardrobe there. */
function boxedIn(house: House, { floor, position }: Walker): boolean {
  return house.objects.some((object) => {
    if (object.floor === undefined || object.floor !== floor || isStairs(object.type)) return false
    const entry = CATALOG[object.type]
    const from = liftOf(house, object)
    if (entry?.stands === 'ceiling' || from > 1.7 || from + objectSize(object)[2] < 1.4) return false
    return pointInPolygon(position, footprint(object, 0.1))
  })
}

/** A point in the direction of `goal`, or as near to that as one sees some metres far and not only a wall. */
function pastWalls(house: House, { position: [x, y] }: Walker, goal: P2): P2 {
  const level = streetFloor(house)
  const block = buildingRect(house)
  const ahead = Math.atan2(goal[1] - y, goal[0] - x)
  for (let i = 0; i < 12; i++) {
    const a = ahead + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6)
    const at = (far: number): P2 => [x + Math.cos(a) * far, y + Math.sin(a) * far]
    const free = [0.5, 1, 1.5, 2, 2.5].every((far) => {
      const [px, py] = at(far)
      if (block && px > block[0] && px < block[2] && py > block[1] && py < block[3]) return false
      return !level?.walls.some((wall) => {
        const [dx, dy] = wallDirection(wall)
        const [ox, oy] = [px - wall.from[0], py - wall.from[1]]
        const along = ox * dx + oy * dy
        return along > -BODY && along < wallLength(wall) + BODY && Math.abs(oy * dx - ox * dy) < BODY
      })
    })
    if (free) return i ? at(3.5) : goal
  }
  return goal
}

/**
 * Where someone stands who is set down at a point: there or right beside it, looking into the room; outside
 * towards the house. On the ground floor the garden around it can be meant, too.
 */
export function dropAt(house: House, floor: string | undefined, point: P2): (Walker & { facing: P2 }) | undefined {
  const level = house.floors.find((f) => f.id === floor)
  const garden = level === streetFloor(house) && !level?.rooms.some((r) => outsideBy(point, r.outline) <= 0.35)
  const free = (spot: Walker) => !boxedIn(house, spot)
  const spot =
    (garden ? standNear(house, undefined, point) : undefined) ??
    standNear(house, floor, point, free) ??
    standNear(house, floor, point)
  if (!spot) return undefined
  const inside = house.floors.find((f) => f.id === spot.floor)
  const room = inside && roomAt(inside, spot.position)
  const walls = streetFloor(house)?.walls.flatMap((wall) => [wall.from, wall.to]) ?? []
  const [w, s, e, n] = room
    ? bounds(room.outline)
    : (buildingRect(house) ?? (walls.length ? bounds(walls) : house.scene.plot))
  if (!room) return { ...spot, facing: pastWalls(house, spot, [(w + e) / 2, (s + n) / 2]) }
  return { ...spot, facing: across([w, s, e, n], spot.position) }
}

/** What to look at in a room with these bounds: its middle, or, when one stands there, along it, where there is more. */
function across([w, s, e, n]: Rect, [x, y]: P2): P2 {
  const middle: P2 = [(w + e) / 2, (s + n) / 2]
  if (Math.hypot(middle[0] - x, middle[1] - y) > 1) return middle
  if (e - w > n - s) return [x > middle[0] ? w : e, y]
  return [x, y > middle[1] ? s : n]
}

/** Where to stand to look at a thing: in front of it, in the same room. */
export function inFrontOf(house: House, object: HouseObject): Walker | undefined {
  const front = frontOf(object.rotation)
  const level = house.floors.find((f) => f.id === object.floor)
  const room = level && roomAt(level, object.position)
  const depth = objectSize(object)[1] / 2
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2, Math.PI]) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const way: P2 = [front[0] * cos - front[1] * sin, front[0] * sin + front[1] * cos]
    for (const far of [2.6, 2, 1.5]) {
      const spot: P2 = [object.position[0] + way[0] * (depth + far), object.position[1] + way[1] * (depth + far)]
      if (room && !pointInPolygon(spot, room.outline)) continue
      const stand = standAt(house, object.floor, spot)
      if (stand && stand.floor === object.floor) return stand
    }
  }
  return standNear(house, object.floor, object.position)
}

/** Usually somebody stands so far from what they stand at. */
const BEFORE = 0.8

/**
 * Where somebody stands for what has this id, for a figure on a stage: at a door outside of it (between two rooms on the
 * right of its wall), at a thing in front of it, in a room or on a path in its middle. `before`: metres from the face of the
 * door's wall, or from the front of the thing; 0 is in the doorway or in the middle of the thing (on a chair), below 0 behind
 * it, inside the house. The spot is exact, whatever else stands there; `standNear` finds a free one. Undefined for all other
 * kinds, and where there is nothing to stand on: outside a door upstairs.
 */
export function standFor(house: House, id: string, before = BEFORE): (Walker & { facing: P2 }) | undefined {
  const found = find(house, id, 'object', 'opening', 'room', 'zone')
  if (!found) return undefined
  if (found.kind === 'room' || found.kind === 'zone') {
    const position = middleIn(found.item.outline)
    const floor = found.kind === 'room' ? found.floor.id : undefined
    return { ...spotOn(house, floor, position), facing: across(bounds(found.item.outline), position) }
  }
  const { middle, out, half } = found.kind === 'object' ? beforeThing(found.item) : beforeDoor(found)
  const by = (metres: number): P2 => [middle[0] + out[0] * metres, middle[1] + out[1] * metres]
  const position = by(before + Math.sign(before) * half)
  // Who sits on it, stands in the doorway or behind it looks out.
  const facing = by(before > 0 ? 0 : before + 1)
  if (found.kind === 'object') return { ...spotOn(house, found.item.floor, position), facing }
  const { floor } = found
  if (before <= 0 || roomAt(floor, position)) return { ...spotOn(house, floor.id, position), facing }
  return floor === streetFloor(house) ? { ...spotOn(house, undefined, position), facing } : undefined
}

export function spotOn(house: House, floor: string | undefined, position: P2): Walker {
  if (floor !== undefined) return { position, floor, height: floorElevation(house, floor) }
  const zone = house.scene.zones.findLast((one) => pointInPolygon(position, one.outline))
  return { position, floor, height: zone?.elevation ?? 0 }
}

const beforeThing = (thing: HouseObject) => ({
  middle: thing.position,
  out: frontOf(thing.rotation),
  half: objectSize(thing)[1] / 2,
})

/** A terrace or a balcony is outside. */
function beforeDoor({ floor, wall, item }: { floor: Floor; wall: Wall; item: Opening }) {
  const [left, right] = openingRooms(floor, wall, item).map((room) => room && !room.open)
  const side = right && !left ? 1 : -1
  const [dx, dy] = wallDirection(wall)
  return { middle: wallPoint(wall, item.at), out: [-dy * side, dx * side] as P2, half: wall.thickness / 2 }
}
