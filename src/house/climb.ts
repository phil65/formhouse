/**
 * Something carried up or down the stairs. It is held at the line one walks, rises with it, turns with it around
 * corners and always stays right above the steps: nobody has to work out heights.
 */
import { objectSize } from './catalog.js'
import { isFlight } from './meant.js'
import { blocks, type Block, corners, mix, placed, type Pose, reachAlong, shapeOf, turnBetween } from './motion.js'
import { floorElevation, pointInPolygon, roomAt, wallDirection, wallLength } from './plan.js'
import type { Floor, House, HouseObject, P2, P3, Wall } from './schema.js'
import { stepsOf, walkLine } from './stairs.js'

/** Between the steps and what is carried over them. */
const GAP = 0.02
/** Between two poses, in metres. */
const STEP = 0.06
/** Nearer than that to the line of the stairs it is in front of them. */
const ASIDE = 0.3

export interface Climb {
  stairs: HouseObject
  low: Floor
  high: Floor
  bottom: number
  top: number
  length: number
  point: (s: number) => P2
  /** Uphill, as a vector and in degrees. */
  direction: (s: number) => P2
  heading: (s: number) => number
  /** Steps and the floor behind the last one, with their height above the ground and where on the line they are. */
  steps: { outline: P2[]; top: number; middle: P2; radius: number; s: number }[]
}

/** How something is held on the stairs; `rel`: how it is turned compared with the way up. */
export interface Hold {
  rel: number
  end: number
  back: number
  /** Metres more than needed. */
  lift: number
  /** Not leaning. */
  level: boolean
}

/** Stairs with the floors they join; undefined = they lead nowhere. */
export function climbOf(house: House, stairs: HouseObject): Climb | undefined {
  const index = isFlight(stairs) ? house.floors.findIndex((f) => f.id === stairs.floor) : -1
  const [low, high] = [house.floors[index], house.floors[index + 1]]
  if (!low || !high) return undefined
  const [bottom, top] = [floorElevation(house, low.id), floorElevation(house, high.id)]
  const { length, point, direction, head } = walkLine(stairs)
  const [dx, dy] = direction(length)
  // As far as anybody comes in line with the stairs.
  const behind = ([x, y]: P2): P2 => [x + dx * 50, y + dy * 50]
  return {
    stairs,
    low,
    high,
    bottom,
    top,
    length,
    point,
    direction,
    heading: (s) => {
      const [x, y] = direction(s)
      return (Math.atan2(y, x) * 180) / Math.PI
    },
    steps: [
      ...stepsOf(stairs).map((step) => ({ outline: step.outline, top: bottom + step.top })),
      { outline: [...head, behind(head[1]), behind(head[0])], top },
    ].map((step, i, all) => {
      const middle = [0, 1].map((i) => step.outline.reduce((sum, p) => sum + p[i]!, 0) / step.outline.length) as P2
      return {
        ...step,
        s: Math.min(1, (i + 0.5) / (all.length - 1)) * length,
        middle,
        radius: Math.max(...step.outline.map(([x, y]) => Math.hypot(x - middle[0], y - middle[1]))),
      }
    }),
  }
}

/** Whether a point is inside a wall. */
function inWall(wall: Wall, [x, y]: P2): boolean {
  const [dx, dy] = wallDirection(wall)
  const [px, py] = [x - wall.from[0], y - wall.from[1]]
  const along = px * dx + py * dy
  return along >= 0 && along <= wallLength(wall) && Math.abs(px * dy - py * dx) < wall.thickness / 2
}

/** The lowest point of a box over an outline; Infinity = it is beside it. */
function lowestOver(block: Block, points: P3[], outline: P2[]): number {
  let least = Infinity
  for (const [i, p] of points.entries()) {
    if (p[2] < least && pointInPolygon([p[0], p[1]], outline)) least = p[2]
    for (const bit of [1, 2, 4]) {
      if (i & bit) continue
      const q = points[i ^ bit]!
      if (Math.min(p[2], q[2]) >= least) continue
      const [rx, ry] = [q[0] - p[0], q[1] - p[1]]
      for (const [k, a] of outline.entries()) {
        const b = outline[(k + 1) % outline.length]!
        const [sx, sy] = [b[0] - a[0], b[1] - a[1]]
        const cross = rx * sy - ry * sx
        if (Math.abs(cross) < 1e-9) continue
        const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / cross
        const u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / cross
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) least = Math.min(least, p[2] + (q[2] - p[2]) * t)
      }
    }
  }
  // A corner of the step under the middle of a side.
  for (const [x, y] of outline) {
    let [from, to] = [-Infinity, Infinity]
    for (const [i, axis] of block.axes.entries()) {
      const flat = (x - block.middle[0]) * axis[0] + (y - block.middle[1]) * axis[1]
      const half = block.half[i]!
      if (Math.abs(axis[2]) < 1e-9) {
        if (Math.abs(flat) > half) from = Infinity
        continue
      }
      const ends = [(-half - flat) / axis[2], (half - flat) / axis[2]]
      from = Math.max(from, Math.min(...ends))
      to = Math.min(to, Math.max(...ends))
    }
    if (from <= to) least = Math.min(least, block.middle[2] + from)
  }
  return least
}

/** How high the lowest point of a thing at `s` has to be for it to be over the steps. */
function support(
  shape: ReturnType<typeof shapeOf>,
  size: P3,
  pose: Pose,
  climb: Climb,
  s: number,
  least: number,
): number {
  const parts = blocks(shape, placed(size, { ...pose, z: 0 })).map((block) => ({ block, points: corners(block) }))
  let height = least
  const { steps, length } = climb
  for (const {
    outline,
    top,
    middle: [x, y],
    radius,
    s: along,
  } of steps) {
    // Spiral stairs go on over their own first steps: those far along the line are above it, not under it.
    if (top <= height || Math.abs(along - Math.min(length, Math.max(0, s))) > length * 0.6) continue
    for (const { block, points } of parts) {
      if (Math.hypot(x - block.middle[0], y - block.middle[1]) < block.radius + radius)
        height = Math.max(height, top - lowestOver(block, points, outline))
    }
  }
  return height
}

export function climber(house: House, object: HouseObject, climb: Climb) {
  const size = objectSize(object)
  const shape = shapeOf(object)
  const { length, bottom, top, low, high, point, direction, heading } = climb
  const slopeAt = (s: number) => bottom + (top - bottom) * Math.min(1, Math.max(0, s / length))

  /** At this place on the line, held like this; its height comes later. */
  const poseOn = (s: number, hold: Hold): Pose => {
    const way = heading(s)
    const pose: Pose = {
      at: point(s),
      z: bottom,
      floor: s < length / 2 ? low.id : high.id,
      turn: way + hold.rel,
      end: hold.end,
      back: hold.back,
      lean: 0,
      way,
    }
    if (hold.level) return pose
    // As if its two ends lay on the slope.
    const far = reachAlong(size, pose, direction(s))
    return { ...pose, lean: (Math.atan2(slopeAt(s + far / 2) - slopeAt(s - far / 2), far) * 180) / Math.PI }
  }

  /** Puts poses on the steps, as calmly as one carries: not up and down with every single one. */
  const settled = (poses: Pose[], where: (i: number) => number, least: number, lift: (i: number) => number): Pose[] => {
    const raw = poses.map((pose, i) => support(shape, size, pose, climb, where(i), least))
    const reach = Math.ceil(length / (climb.steps.length - 1) / STEP / 2)
    const around = (list: number[], i: number) => list.slice(Math.max(0, i - reach), i + reach + 1)
    const most = raw.map((_, i) => Math.max(...around(raw, i)))
    return poses.map((pose, i) => {
      const near = around(most, i)
      const z = near.reduce((sum, one) => sum + one, 0) / near.length
      return { ...pose, z: z + lift(i) + (z > least + 1e-6 ? GAP : 0) }
    })
  }

  /** From one place on the line to another; the direction it is turned in goes on from `turn`. */
  const ride = (from: number, to: number, a: Hold, b: Hold, turn: number, offset: P2 = [0, 0]): Pose[] => {
    const count = Math.max(8, Math.ceil(Math.abs(to - from) / STEP))
    let last = turn
    const poses = Array.from({ length: count + 1 }, (_, i): Pose => {
      const k = i / count
      const part = (x: number, y: number) => x + (y - x) * k
      const hold = { ...b, rel: part(a.rel, b.rel), end: part(a.end, b.end), back: part(a.back, b.back) }
      const pose = poseOn(from + (to - from) * k, hold)
      // Level now and not before, or the other way round: little by little.
      if (a.level !== b.level)
        pose.lean = poseOn(from + (to - from) * k, { ...hold, level: false }).lean * (a.level ? k : 1 - k)
      last += turnBetween(last, pose.turn)
      return { ...pose, at: [pose.at[0] + offset[0] * (1 - k), pose.at[1] + offset[1] * (1 - k)], turn: last }
    })
    return settled(
      poses,
      (i) => from + ((to - from) * i) / count,
      bottom,
      (i) => a.lift + ((b.lift - a.lift) * i) / count,
    )
  }

  /** Where a point is compared with the line before the first or behind the last step. */
  const inLine = ([x, y]: P2, up: boolean): { s: number; offset: P2 } | undefined => {
    const [px, py] = point(up ? length : 0)
    const [dx, dy] = direction(up ? length : 0)
    const along = (x - px) * dx + (y - py) * dy
    const offset: P2 = [x - px - dx * along, y - py - dy * along]
    const beyond = up ? along : -along
    return beyond > 0 && Math.hypot(...offset) < ASIDE ? { s: up ? length + along : along, offset } : undefined
  }

  /** Whether there is room to stand in line with the stairs before it goes up or down. */
  const roomBefore = (up: boolean, far: number): number | undefined => {
    const s = up ? length + far / 2 + 0.1 : -far / 2 - 0.1
    const level = up ? high : low
    const end = up ? s + far / 2 : s - far / 2
    const here = roomAt(level, point(up ? length + 0.1 : -0.1))
    return here && roomAt(level, point(end)) === here ? s : undefined
  }

  /**
   * As far as its middle gets to the upper or lower end: on a short landing its front is at the wall while it is still
   * over the steps, and there it has to turn or be raised.
   */
  const farthest = (up: boolean, hold: Hold): number => {
    const edge = up ? length : 0
    const level = up ? high : low
    const here = roomAt(level, point(up ? length + 0.1 : -0.1))
    if (!here) return edge
    const free = (at: P2) => roomAt(level, at) === here && !level.walls.some((wall) => inWall(wall, at))
    for (let back = 0; back < length / 2; back += 0.05) {
      const s = up ? length - back : back
      const { axes } = placed(size, poseOn(s, hold))
      const [dx, dy] = direction(edge)
      const far = axes.reduce((sum, axis, i) => sum + Math.abs(axis[0] * dx + axis[1] * dy) * size[i]!, 0) / 2 + 0.05
      if (free(point(up ? s + far : s - far)) || (up ? s + far <= length : s - far >= 0)) return s
    }
    return edge
  }

  /** In a straight line and evenly, but over the steps; the height goes from the first pose's to `least`. */
  const over = (a: Pose, b: Pose, s: number, least: number, from: number, to = from): Pose[] => {
    const way = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1])
    const count = Math.max(4, Math.ceil(way / STEP))
    const poses = Array.from({ length: count + 1 }, (_, i) => mix(a, b, i / count))
    return settled(
      poses,
      () => s,
      least,
      (i) => from + ((to - from) * i) / count,
    )
  }

  return {
    farthest,
    /** From a floor onto the stairs, as far as `s`. */
    enter(before: Pose, s: number, hold: Hold): Pose[] {
      const up = before.floor === high.id
      const level = up ? top : bottom
      const far = reachAlong(size, poseOn(up ? length : 0, { ...hold, level: true }), direction(up ? length : 0))
      const line = inLine(before.at, up)
      const clear = up ? length + far / 2 + 0.1 : -far / 2 - 0.1
      const turnTo = (at: number) => before.turn + turnBetween(before.turn, heading(at) + hold.rel)
      const wait = line && (up ? line.s >= clear : line.s <= clear) ? line.s : roomBefore(up, far)
      if (wait !== undefined) {
        const offset: P2 = line?.s === wait ? line.offset : [0, 0]
        const front = { ...poseOn(wait, { ...hold, level: true }), turn: turnTo(wait), z: level + hold.lift }
        front.at = [front.at[0] + offset[0], front.at[1] + offset[1]]
        return [front, ...ride(wait, s, hold, hold, front.turn, offset)]
      }
      // No room in front: straight to the first (or last) step, and from there.
      const edge = farthest(up, hold)
      const flat = { ...poseOn(edge, { ...hold, level: true }), turn: turnTo(edge), z: level + hold.lift }
      const leaning = { ...poseOn(edge, hold), turn: flat.turn }
      return [
        ...over(before, flat, edge, level, hold.lift),
        ...over(flat, leaning, edge, up ? bottom : level, hold.lift),
        ...ride(edge, s, hold, hold, flat.turn),
      ]
    },
    /** From one place on the stairs to another. */
    ride: (before: Pose, from: number, to: number, a: Hold, b: Hold) => ride(from, to, a, b, before.turn),
    /** From the stairs to a place on one of their floors. */
    leave(before: Pose, s: number, held: Hold, hold: Hold, next: Pose): Pose[] {
      const up = next.floor === high.id
      const line = inLine(next.at, up)
      const flat = poseOn(up ? length : 0, { ...hold, level: true })
      const far = reachAlong(size, flat, direction(up ? length : 0))
      const clear = up ? length + far / 2 + 0.1 : -far / 2 - 0.1
      const to = line ? (up ? Math.min(line.s, clear) : Math.max(line.s, clear)) : roomBefore(up, far)
      if (to !== undefined) return ride(s, to, held, hold, before.turn)
      // Up or down the rest of the steps first.
      const most = farthest(up, hold)
      const edge = up ? Math.max(s, most) : Math.min(s, most)
      const rest = edge === s ? [] : ride(s, edge, held, hold, before.turn)
      const last = rest.at(-1) ?? before
      if (!up) return [...rest, ...over(last, next, edge, bottom, rest.length ? hold.lift : held.lift, hold.lift)]
      // Lifted over the edge first, then away from the stairs.
      const lifted: Pose = { ...last, floor: high.id, lean: 0, z: top + hold.lift }
      const count = 8
      const raising = Array.from({ length: count + 1 }, (_, i) => mix(last, lifted, i / count))
      return [
        ...rest,
        ...raising.map((pose) => ({
          ...pose,
          z: Math.max(pose.z, support(shape, size, pose, climb, edge, bottom) + GAP),
        })),
      ]
    },
    /** How it is turned by itself: lengthwise, the way that is nearer. */
    lengthwise(before: Pose, s: number, held: Pick<Hold, 'end' | 'back'>): number {
      const way = heading(s)
      const reach = (rel: number) => reachAlong(size, { ...before, ...held, lean: 0, turn: way + rel }, direction(s))
      const rels = reach(0) >= reach(90) ? [0, 180] : [90, -90]
      const effort = (rel: number) => Math.abs(turnBetween(before.turn, way + rel))
      return rels.reduce((best, rel) => (effort(rel) < effort(best) ? rel : best))
    },
  }
}
