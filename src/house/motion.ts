/**
 * Things on their way through the house: stations with how something is held there, the poses between them and what
 * is in the way. The house itself isn't changed by it. Every thing has a track on one time axis.
 */
import { type Box, CATALOG, extentOfParts, objectSize, restHeight } from './catalog.js'
import { freeWithin, isCurved } from './doors.js'
import type { Column } from './filled.js'
import { takesRoom } from './meant.js'
import {
  floorElevation,
  hasFloorAbove,
  pointInPolygon,
  roomAt,
  sideOf,
  streetFloor,
  wallDirection,
  wallLength,
} from './plan.js'
import { isUnder, liftOf } from './rests.js'
import { roofAt } from './roof.js'
import { isStairs, stairsGround, stepsOf } from './stairs.js'
import type { House, HouseObject, P2, P3, Side, Wall } from './schema.js'

/** How something is held: the middle of what it covers on the floor, and how it is turned. */
export interface Pose {
  at: P2
  /** Height of its lowest point above the ground. */
  z: number
  /** The floor it is on; on stairs the nearer one. */
  floor: string
  /** Degrees like `rotation`, but it may go on past 360: the way it turns is part of the motion. */
  turn: number
  /** Degrees it is raised on its end (90: the width points up) or laid on its back (90: the depth points up). */
  end: number
  back: number
  /** Leaning, as on stairs: how many degrees it rises towards the direction `way` (degrees, 0 = east, 90 = north). */
  lean: number
  way: number
}

export interface Station extends Pose {
  /** How it gets here, where that isn't a straight line: up the stairs. */
  path?: Pose[]
  /** For the person: what is done on the way to here. */
  say?: string
}

export interface Track {
  id: string
  /** Seconds after which it begins. */
  from: number
  stations: Station[]
  /** Windows it is lifted through; doors are always open. */
  open?: string[]
  /** Loose things that are put aside for it, before anything moves. */
  aside?: string[]
}

export interface Motion {
  tracks: Track[]
}

export interface Finding {
  /** Which thing, and between which stations (0 = from the first to the second). */
  track: number
  leg: number
  /** In the motion, in seconds: the worst moment, and from when to when. */
  time: number
  from: number
  to: number
  /** ceiling: also the slope of a roof. well: the edge of the opening the stairs go up through. */
  kind: 'opening' | 'wall' | 'thing' | 'ceiling' | 'well'
  /** What is in the way; for the ceiling the room, for the opening the stairs. */
  id: string
  /** Metres that are missing; for a tight spot what is left. */
  amount: number
  tight: boolean
  /** Where the thing is then. */
  at: P2
  /** An opening: what is needed and what there is, and how far it sticks out over which edge. */
  fit?: {
    wall: string
    needs: P2
    has: P2
    over: { side: Side | 'top' | 'bottom'; by: number }[]
    free: Side | undefined
  }
}

/** Metres and degrees per second: calmly, for watching. */
const PACE = 0.8
const TURNING = 70
const RAISING = 45
/** Between two looks at it, in metres. */
export const STEP = 0.03
/** Less than that is give, or a mistake of the measuring tape. */
export const TOUCH = { wall: 0.01, thing: 0.02 }
/** Between two level cuts through a ceiling. */
const SLICE = 0.04
/** Less room than this is worth a mention. */
const TIGHT = 0.03
const DOORS = ['door', 'glassdoor', 'passage', 'garage']

const rad = (degrees: number) => (degrees * Math.PI) / 180
const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scaled = (a: P3, by: number): P3 => [a[0] * by, a[1] * by, a[2] * by]
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

// ---------------------------------------------------------------- shapes

const box = (x: P2, y: P2, z: P2): Box => ({ min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] })

/** Without those that lie in another one: nothing gets deeper into them. By the list of boxes, for it takes long. */
const outers = new WeakMap<Box[], Box[]>()
function outerOf(boxes: Box[]): Box[] {
  const known = outers.get(boxes)
  if (known) return known
  const inside = (a: Box, b: Box) => a.min.every((v, i) => v >= b.min[i]!) && a.max.every((v, i) => v <= b.max[i]!)
  // Of two that are the same the first one stays.
  const outer = boxes.filter((a, i) => !boxes.some((b, k) => k !== i && inside(a, b) && (k < i || !inside(b, a))))
  outers.set(boxes, outer)
  return outer
}

/** What a thing fills, in its own frame (x to the right, y to the back, z up; the middle of its base is 0). */
export function shapeOf(object: HouseObject, only?: 'outer'): Box[] {
  const [w, d, h] = objectSize(object)
  const [x, y] = [w / 2, d / 2]
  const seat = restHeight(object.type, h)
  switch (object.type) {
    case 'custom': {
      if (!object.parts?.length) break
      const { size: natural, boxes } = extentOfParts(object.parts)
      const by = [w / natural[0], d / natural[1], h / natural[2]] as const
      const stretch = (p: P3): P3 => [p[0] * by[0], p[1] * by[1], p[2] * by[2]]
      return (only ? outerOf(boxes) : boxes).map(({ min, max }) => ({ min: stretch(min), max: stretch(max) }))
    }
    // Upright they are an L, which gets around a door frame where a box would not.
    case 'sofa':
    case 'armchair': {
      const arm = Math.min(0.2, w * 0.17)
      const back = Math.min(0.24, d * 0.27) + 0.06
      const deep = object.type === 'armchair' ? d * 0.44 : back
      return [
        box([-x, x], [-y, y], [0, seat]),
        box([-x, x], [y - back, y], [seat, h]),
        ...[-1, 1].flatMap((side) => {
          const across: P2 = side < 0 ? [-x, arm - x] : [x - arm, x]
          return [
            box(across, [-y, y], [seat, h * 0.68]),
            ...(object.type === 'armchair' ? [box(across, [y - deep, y], [seat, h])] : []),
          ]
        }),
      ]
    }
    case 'bed':
    case 'chair':
      return [box([-x, x], [-y, y], [0, seat]), box([-x, x], [y - Math.min(0.12, d * 0.25), y], [seat, h])]
    case 'table':
    case 'coffeetable': {
      const leg = Math.min(0.1, w / 4, d / 4)
      const legs = [-1, 1].flatMap((a) =>
        [-1, 1].map((b) =>
          box(a < 0 ? [-x, leg - x] : [x - leg, x], b < 0 ? [-y, leg - y] : [y - leg, y], [0, h * 0.85]),
        ),
      )
      return [box([-x, x], [-y, y], [h * 0.85, h]), ...legs]
    }
    case 'tree':
    case 'parasol':
      return [box([-0.3, 0.3], [-0.3, 0.3], [0, h])]
  }
  return [box([-x, x], [-y, y], [0, h])]
}

/** From a thing's own frame to the plan: its axes there, and where its origin is above the floor. */
export interface Placed {
  axes: [P3, P3, P3]
  origin: P3
}

/** However it is held, its middle is over the same point and its lowest point at the same height. */
export function placed([w, d, h]: P3, { at, z, turn, end, back, lean, way }: Pose): Placed {
  const [ce, se] = [Math.cos(rad(end)), Math.sin(rad(end))]
  const [cb, sb] = [Math.cos(rad(back)), Math.sin(rad(back))]
  const [ct, st] = [Math.cos(rad(turn)), Math.sin(rad(turn))]
  const [cl, sl] = [Math.cos(rad(lean)), Math.sin(rad(lean))]
  const [wx, wy] = [Math.cos(rad(way)), Math.sin(rad(way))]
  // On its end first, then on its back, then turned; at last it leans.
  const axis = ([x, y, z]: P3): P3 => {
    const [a, c] = [x * ce - z * se, x * se + z * ce]
    const [b, up] = [y * cb + c * sb, c * cb - y * sb]
    const [px, py] = [a * ct - b * st, a * st + b * ct]
    const along = px * wx + py * wy
    const more = along * cl - up * sl - along
    return [px + more * wx, py + more * wy, along * sl + up * cl]
  }
  const axes: Placed['axes'] = [axis([1, 0, 0]), axis([0, 1, 0]), axis([0, 0, 1])]
  const middle = scaled(axes[2], h / 2)
  const low = middle[2] - (Math.abs(axes[0][2]) * w + Math.abs(axes[1][2]) * d + Math.abs(axes[2][2]) * h) / 2
  return { axes, origin: [at[0] - middle[0], at[1] - middle[1], z - low] }
}

const UPRIGHT = { at: [0, 0] as P2, z: 0, floor: '', turn: 0, end: 0, back: 0, lean: 0, way: 0 }

/** How far a thing reaches along a direction as it is held, without leaning. */
export function reachAlong(size: P3, pose: Pose, [dx, dy]: P2): number {
  const { axes } = placed(size, { ...pose, lean: 0 })
  return axes.reduce((sum, axis, i) => sum + Math.abs(axis[0] * dx + axis[1] * dy) * size[i]!, 0)
}

/** Width, depth and height as it is held, before it is turned. */
export function heldSize(size: P3, pose: Pick<Pose, 'end' | 'back'>): P3 {
  const { axes } = placed(size, { ...UPRIGHT, ...pose })
  return [0, 1, 2].map((i) => axes.reduce((sum, axis, k) => sum + Math.abs(axis[i]!) * size[k]!, 0)) as P3
}

/** A box anywhere in the room. */
export interface Block {
  middle: P3
  axes: [P3, P3, P3]
  half: P3
  /** Of the ball around it. */
  radius: number
}

export function corners({ middle, axes: [x, y, z], half }: Block): P3[] {
  const out: P3[] = []
  for (const a of [-half[0], half[0]])
    for (const b of [-half[1], half[1]])
      for (const c of [-half[2], half[2]])
        out.push([
          middle[0] + (x[0] * a + (y[0] * b + z[0] * c)),
          middle[1] + (x[1] * a + (y[1] * b + z[1] * c)),
          middle[2] + (x[2] * a + (y[2] * b + z[2] * c)),
        ])
  return out
}

export function blocks(shape: Box[], { axes, origin }: Placed): Block[] {
  return shape.map(({ min, max }) => {
    const mid = [0, 1, 2].map((i) => (min[i]! + max[i]!) / 2) as P3
    const middle = add(origin, add(scaled(axes[0], mid[0]), add(scaled(axes[1], mid[1]), scaled(axes[2], mid[2]))))
    const half = [0, 1, 2].map((i) => (max[i]! - min[i]!) / 2) as P3
    return { middle, axes, half, radius: Math.hypot(...half) }
  })
}

export type Ball = Pick<Block, 'middle' | 'radius'>
/** Those of the boxes of a thing that come near to a ball. */
function within(shape: Box[], { axes, origin }: Placed, { middle, radius }: Ball): Box[] {
  const off: P3 = [middle[0] - origin[0], middle[1] - origin[1], middle[2] - origin[2]]
  const at = [dot(axes[0], off), dot(axes[1], off), dot(axes[2], off)]
  const reach = radius + TIGHT
  return shape.filter(({ min, max }) => {
    let far = 0
    for (let i = 0; i < 3; i++) far += Math.max(0, min[i]! - at[i]!, at[i]! - max[i]!) ** 2
    return far < reach * reach
  })
}

/** Whether two things are too far apart to matter, by the balls around them. */
function distant(a: Ball, b: Ball): boolean {
  const [x, y, z] = [b.middle[0] - a.middle[0], b.middle[1] - a.middle[1], b.middle[2] - a.middle[2]]
  const near = a.radius + b.radius + TIGHT
  return x * x + y * y + z * z > near * near
}

/** How deep two boxes are in each other; below 0 at least so far apart. */
export function depth(a: Block, b: Block): number {
  const apart: P3 = [b.middle[0] - a.middle[0], b.middle[1] - a.middle[1], b.middle[2] - a.middle[2]]
  const far = Math.hypot(...apart) - a.radius - b.radius
  if (far > TIGHT) return -far
  const reach = ({ axes: [x, y, z], half }: Block, axis: P3) =>
    Math.abs(dot(x, axis)) * half[0] + Math.abs(dot(y, axis)) * half[1] + Math.abs(dot(z, axis)) * half[2]
  let least = Infinity
  /** Whether they are apart, seen along this line. */
  const parted = (axis: P3): boolean => {
    const length = Math.hypot(...axis)
    // Two edges that are parallel.
    if (length < 1e-6) return false
    least = Math.min(least, (reach(a, axis) + reach(b, axis) - Math.abs(dot(apart, axis))) / length)
    return least < -TIGHT
  }
  // Far enough apart: how far exactly doesn't matter.
  if (a.axes.some(parted) || b.axes.some(parted)) return least
  for (const one of a.axes) for (const other of b.axes) if (parted(cross(one, other))) return least
  return least
}

/** A step: what it covers on the plan, and from which height to which. */
export interface Slab {
  points: P3[]
  /** Along its sides. */
  lines: P3[]
  low: number
  high: number
}

const slab = (outline: P2[], low: number, high: number): Slab => ({
  points: outline.flatMap(([x, y]): P3[] => [
    [x, y, low],
    [x, y, high],
  ]),
  lines: outline.map((p, i): P3 => {
    const q = outline[(i + 1) % outline.length]!
    return [q[0] - p[0], q[1] - p[1], 0]
  }),
  low,
  high,
})

/** The same for a box and a step. */
function depthInStep(a: Block, points: P3[], step: Slab): number {
  let least = Infinity
  const parted = (axis: P3): boolean => {
    const length = Math.hypot(...axis)
    if (length < 1e-6) return false
    const [low, high] = reachOf(points, axis)
    const [from, to] = reachOf(step.points, axis)
    least = Math.min(least, (high - from) / length, (to - low) / length)
    return least <= 0
  }
  // Mostly it is above the steps and leans with them: that shows in its own directions.
  if (a.axes.some(parted) || parted([0, 0, 1]) || step.lines.some(([x, y]) => parted([y, -x, 0]))) return 0
  for (const one of a.axes)
    for (const other of [...step.lines, [0, 0, 1] as P3]) if (parted(cross(one, other))) return 0
  return least
}

/** Whether a box is in what a piece really fills, where boxes around its parts have air in them. `foot`: where it stands. */
export function isInColumns(block: Block, columns: Iterable<Column>, foot: number): boolean {
  const { middle, radius } = block
  const points = corners(block)
  for (const {
    outline,
    low,
    high,
    box: [w, s, e, n],
  } of columns) {
    if (foot + low > middle[2] + radius || foot + high < middle[2] - radius) continue
    if (w > middle[0] + radius || e < middle[0] - radius || s > middle[1] + radius || n < middle[1] - radius) continue
    if (depthInStep(block, points, slab(outline, foot + low, foot + high)) > TOUCH.thing) return true
  }
  return false
}

function reachOf(points: P3[], axis: P3): P2 {
  let [low, high] = [Infinity, -Infinity]
  for (const point of points) {
    const at = dot(point, axis)
    if (at < low) low = at
    if (at > high) high = at
  }
  return [low, high]
}

// ---------------------------------------------------------------- time

const between = (a: number, b: number, k: number) => a + (b - a) * k
const seconds = (a: Pose, b: Pose) =>
  Math.max(
    Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.z - a.z) / PACE,
    Math.abs(b.turn - a.turn) / TURNING,
    (Math.abs(b.end - a.end) + Math.abs(b.back - a.back) + Math.abs(b.lean - a.lean)) / RAISING,
  )

interface Knot {
  time: number
  pose: Pose
}

/** Every pose that is given, with its time: a list for each leg, from station to station. */
export function legsOf(track: Track): Knot[][] {
  const known = LEGS.get(track)
  if (known) return known
  let time = track.from
  const legs = track.stations.slice(1).map((station, i) => {
    const poses = [track.stations[i]!, ...(station.path ?? []), station]
    const parts = poses.slice(1).map((pose, k) => seconds(poses[k]!, pose))
    const slower = Math.max(
      1,
      0.8 /
        Math.max(
          1e-6,
          parts.reduce((sum, part) => sum + part, 0),
        ),
    )
    // Standing still takes its moment, too.
    const still = slower > 1e5
    return poses.map((pose, k): Knot => {
      if (k) time += still ? 0.8 / parts.length : parts[k - 1]! * slower
      return { time, pose }
    })
  })
  LEGS.set(track, legs)
  return legs
}
const LEGS = new WeakMap<Track, Knot[][]>()

/** When each station of a track is reached. */
export const stationTimes = (track: Track): number[] => [track.from, ...legsOf(track).map((leg) => leg.at(-1)!.time)]

export const lengthOf = (motion: Motion): number =>
  Math.max(0, ...motion.tracks.map((track) => stationTimes(track).at(-1)!))

export function mix(a: Pose, b: Pose, k: number): Pose {
  return {
    at: [between(a.at[0], b.at[0], k), between(a.at[1], b.at[1], k)],
    z: between(a.z, b.z, k),
    floor: k < 0.5 ? a.floor : b.floor,
    turn: between(a.turn, b.turn, k),
    end: between(a.end, b.end, k),
    back: between(a.back, b.back, k),
    lean: between(a.lean, b.lean, k),
    // Upright it has no direction: that of the other one.
    way: a.lean ? (b.lean ? a.way + turnBetween(a.way, b.way) * k : a.way) : b.way,
  }
}

/** Degrees from one direction to another, the shorter way round. */
export const turnBetween = (from: number, to: number): number => ((((to - from + 180) % 360) + 360) % 360) - 180

/** How a thing is held at a time; before its track it waits at its first station, afterwards it stays at its last. */
export function poseAt(track: Track, time: number): Pose {
  const { stations } = track
  if (time <= track.from) return stations[0]!
  const leg = legsOf(track).find((one) => one.at(-1)!.time > time)
  if (!leg) return stations.at(-1)!
  const next = Math.max(
    1,
    leg.findIndex((knot) => knot.time > time),
  )
  const [a, b] = [leg[next - 1]!, leg[next]!]
  return mix(a.pose, b.pose, (time - a.time) / (b.time - a.time))
}

/** The floor where something is moved at a time. */
export function floorAt(motion: Motion, time: number): string {
  const track = motion.tracks.findLast((one) => one.from <= time) ?? motion.tracks[0]!
  return poseAt(track, time).floor
}

/** Every floor something gets to. */
export const floorsOf = (motion: Motion): string[] => [
  ...new Set(motion.tracks.flatMap(({ stations }) => stations.map((station) => station.floor))),
]

/** What is being done at a time: the way to the next station that has words. */
export function wordsAt(motion: Motion, time: number): string | undefined {
  const track = motion.tracks.findLast((one) => one.from <= time) ?? motion.tracks[0]
  if (!track) return undefined
  const times = stationTimes(track)
  const next = times.findIndex((t) => t > time)
  return track.stations[next < 0 ? track.stations.length - 1 : next]?.say
}

/** Where a thing stands in the house. */
export function restingPose(house: House, object: HouseObject): Pose {
  const { position, rotation, type, floor } = object
  const [entry, level] = [CATALOG[type], house.floors.find((f) => f.id === floor)]
  let z = liftOf(house, object)
  if (!level) z += house.scene.zones.findLast((zone) => pointInPolygon(position, zone.outline))?.elevation ?? 0
  else {
    if (entry?.stands === 'ceiling') z = level.height - z - objectSize(object)[2]
    z += floorElevation(house, level.id)
  }
  return { ...UPRIGHT, at: position, z, floor: level?.id ?? streetFloor(house)?.id ?? '', turn: rotation }
}

// ---------------------------------------------------------------- what is in the way

interface Hole {
  id: string
  from: number
  to: number
  low: number
  high: number
  /** With an arch or round corners: how low and how high it is for what is in it from here to there. */
  within?: (from: number, to: number) => P2
}

export interface Barrier {
  wall: Wall
  along: P2
  length: number
  /** From the floor up to the next one. */
  low: number
  high: number
  holes: Hole[]
}

export interface Obstacle {
  id: string
  parts: Block[]
  middle: P3
  radius: number
}

/** The ceiling between two floors, with the openings of the stairs in it. */
export interface Between {
  under: string
  low: number
  high: number
  wells: { stairs: string; parts: P2[][] }[]
  /** Corners of the openings that have ceiling beside them. */
  edges: P2[]
}

export type Hit = Pick<Finding, 'kind' | 'id' | 'amount' | 'tight' | 'fit'>

/** Things on the one that is moved, and on those: they are taken off first. */
export const loadOf = (house: House, id: string): string[] =>
  house.objects.filter((o) => o.id !== id && isUnder(house, { id }, o)).map((o) => o.id)

/** What is put aside for the things of a motion. */
export const asideIn = ({ tracks }: Motion): string[] => [...new Set(tracks.flatMap((track) => track.aside ?? []))]

/** Everything that is not where it was while a motion runs: put aside, or taken off what is moved or put aside. */
export function awayIn(house: House, motion: Motion): Set<string> {
  const own = new Set(motion.tracks.map((track) => track.id))
  const aside = asideIn(motion).filter((id) => !own.has(id))
  const taken = [...own, ...aside].flatMap((id) => loadOf(house, id))
  return new Set([...aside, ...taken].filter((id) => !own.has(id)))
}

/** The part of the blocks inside a wall (`grown`: a little thicker), along it and above the floor. */
function section(parts: Block[], lists: P3[][], { wall, along: [dx, dy] }: Barrier, grown = 0) {
  const half = wall.thickness / 2 + grown
  let [from, to, low, high, near, far] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]
  const take = (s: number, z: number) => {
    from = Math.min(from, s)
    to = Math.max(to, s)
    low = Math.min(low, z)
    high = Math.max(high, z)
  }
  for (const [i, { middle, radius }] of parts.entries()) {
    if (Math.abs((middle[1] - wall.from[1]) * dx - (middle[0] - wall.from[0]) * dy) > radius + half) continue
    const points = lists[i]!.map(([x, y, z]): P3 => {
      const [px, py] = [x - wall.from[0], y - wall.from[1]]
      return [px * dx + py * dy, py * dx - px * dy, z]
    })
    const sides = points.map((p) => p[1])
    if (Math.min(...sides) >= half || Math.max(...sides) <= -half) continue
    near = Math.min(near, ...sides)
    far = Math.max(far, ...sides)
    for (const [i, a] of points.entries()) {
      if (Math.abs(a[1]) <= half) take(a[0], a[2])
      // Along an edge one of the three signs changes.
      for (const bit of [1, 2, 4]) {
        const b = points[i ^ bit]!
        if (i & bit || a[1] === b[1]) continue
        for (const face of [-half, half]) {
          const k = (face - a[1]) / (b[1] - a[1])
          if (k > 0 && k < 1) take(between(a[0], b[0], k), between(a[2], b[2], k))
        }
      }
    }
  }
  if (from > to) return undefined
  // The shorter way out of the wall.
  return { from, to, low, high, deep: Math.min(far + half, half - near) }
}

function wallHit(parts: Block[], lists: P3[][], barrier: Barrier): Hit[] {
  const { wall, along, length, holes } = barrier
  const cut = section(parts, lists, barrier)
  const beside = (at: NonNullable<typeof cut>) =>
    at.to <= 0 || at.from >= length || at.low >= barrier.high - TOUCH.wall || at.high <= barrier.low
  if (!cut || beside(cut)) {
    const near = section(parts, lists, barrier, TIGHT)
    // What stands along a wall is not in a tight spot.
    const askew = parts[0]!.axes.some(([x, y]) => {
      const level = Math.hypot(x, y)
      const lined = Math.abs(x * along[0] + y * along[1]) / (level || 1)
      return level > 0.3 && lined > 0.03 && lined < 0.9995
    })
    if (!near || beside(near) || !askew) return []
    if (
      holes.some(
        (hole) =>
          near.from > hole.from && near.to < hole.to && near.high < (hole.within?.(near.from, near.to)[1] ?? hole.high),
      )
    )
      return []
    return [{ kind: 'wall', id: wall.id, amount: Math.max(0, TIGHT - near.deep), tight: true }]
  }
  const covered = (hole: Hole) => Math.min(cut.to, hole.to) - Math.max(cut.from, hole.from)
  const widest = holes.filter((one) => covered(one) > 0).sort((a, b) => covered(b) - covered(a))[0]
  const [low, high] = widest?.within?.(cut.from, cut.to) ?? [widest?.low ?? 0, widest?.high ?? 0]
  const hole = widest && { ...widest, low, high }
  const deep = Math.min(cut.deep, cut.to, length - cut.from)
  const inWall: Hit[] = deep > TOUCH.wall ? [{ kind: 'wall', id: wall.id, amount: deep, tight: false }] : []
  if (!hole) return inWall
  const [back, on] = [sideOf([-along[0], -along[1]]), sideOf(along)]
  // Where an opening goes to the very end of its wall, there is nothing beside it.
  const over = [
    { side: back, by: hole.from < 0.02 ? -Infinity : hole.from - cut.from },
    { side: on, by: hole.to > length - 0.02 ? -Infinity : cut.to - hole.to },
    { side: 'top' as const, by: cut.high - hole.high },
    { side: 'bottom' as const, by: hole.low - cut.low },
  ]
  const [left, right] = [-over[0]!.by, -over[1]!.by]
  const worst = Math.max(...over.map((edge) => edge.by))
  const fit = {
    wall: wall.id,
    needs: [cut.to - cut.from, cut.high - cut.low] as P2,
    has: [hole.to - hole.from, hole.high - Math.max(barrier.low, hole.low)] as P2,
    over: over.filter((edge) => edge.by > TOUCH.wall),
    free: left > TOUCH.wall ? back : right > TOUCH.wall ? on : undefined,
  }
  if (worst <= TOUCH.wall) {
    const left = Math.max(0, Math.min(fit.has[0] - fit.needs[0], hole.high - cut.high))
    return left < 2 * TIGHT ? [{ kind: 'opening', id: hole.id, amount: left, tight: true, fit }] : []
  }
  // Both: only the whole leg shows whether it wants to go through or just comes too near to the wall.
  return inWall.length ? [...inWall, { kind: 'opening', id: hole.id, amount: worst, tight: false, fit }] : []
}

/** Whether the middle of something gets into a wall or to its other side, not past one of its ends. */
function crosses({ wall, along: [dx, dy], length }: Barrier, a: P2, b: P2): boolean {
  const [one, other] = [a, b].map(([x, y]) => (y - wall.from[1]) * dx - (x - wall.from[0]) * dy) as P2
  const half = wall.thickness / 2
  if (Math.min(one, other) > half || Math.max(one, other) < -half) return false
  // Where along the wall it is as it comes into it, and as it comes out.
  const ends = [half, -half].map((off, i) => {
    const k = one === other ? i : Math.min(1, Math.max(0, (off - one) / (other - one)))
    return (between(a[0], b[0], k) - wall.from[0]) * dx + (between(a[1], b[1], k) - wall.from[1]) * dy
  })
  return Math.max(...ends) >= 0 && Math.min(...ends) <= length
}

/** Where the edges of a box go through a level plane. */
function sliceAt(points: P3[], z: number): P2[] {
  const out: P2[] = []
  for (const [i, p] of points.entries()) {
    for (const bit of [1, 2, 4]) {
      const q = points[i ^ bit]!
      if (i & bit || p[2] === q[2]) continue
      const k = (z - p[2]) / (q[2] - p[2])
      if (k >= 0 && k <= 1) out.push([between(p[0], q[0], k), between(p[1], q[1], k)])
    }
  }
  return out
}

/** How deep a point is inside of what lies around some points; 0 = outside. */
function insideBy([x, y]: P2, points: P2[]): number {
  // Mostly all of them are on one side of it.
  if (points.every((p) => p[0] <= x) || points.every((p) => p[0] >= x)) return 0
  if (points.every((p) => p[1] <= y) || points.every((p) => p[1] >= y)) return 0
  let least = Infinity
  for (const [i, a] of points.entries()) {
    for (const b of points.slice(i + 1)) {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const length = Math.hypot(dx, dy)
      if (length < 1e-6) continue
      const side = (p: readonly number[]) => (dx * (p[1]! - a[1]) - dy * (p[0]! - a[0])) / length
      const sides = points.map(side)
      const [low, high] = [Math.min(...sides), Math.max(...sides)]
      // Only the lines around it all have every point on one side.
      if (low < -1e-6 && high > 1e-6) continue
      least = Math.min(least, low < -1e-6 ? -side([x, y]) : side([x, y]))
      if (least <= 0) return 0
    }
  }
  return least === Infinity ? 0 : least
}

/** How far a point is outside of an outline; 0 = inside. */
export function outsideBy(point: P2, outline: P2[]): number {
  if (pointInPolygon(point, outline)) return 0
  return Math.min(
    ...outline.map((a, i) => {
      const b = outline[(i + 1) % outline.length]!
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const k = Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(point[0] - a[0] - dx * k, point[1] - a[1] - dy * k)
    }),
  )
}

function betweenHit(house: House, lists: P3[][], { under, low, high, wells, edges }: Between): Hit | undefined {
  // Cut into thin level slices: in every one the thing has to be over the opening. Less than a touch is nothing.
  const [first, last] = [low + TOUCH.wall, high - TOUCH.wall]
  const slices = Math.max(1, Math.ceil((last - first) / SLICE))
  let aside = 0
  let at: P2 | undefined
  let [lowest, highest] = [Infinity, -Infinity]
  let opening: { stairs: string; by: number } | undefined
  for (const points of lists) {
    const heights = points.map((p) => p[2])
    const [bottom, top] = [Math.min(...heights), Math.max(...heights)]
    if (top < first || bottom > last) continue
    for (let i = 0; i <= slices; i++) {
      const z = between(first, last, i / slices)
      if (z < bottom || z > top) continue
      const cut = sliceAt(points, z)
      const take = (by: number, point: P2) => {
        if (by <= TOUCH.wall) return
        ;[lowest, highest] = [
          Math.min(lowest, Math.max(low, bottom, z - SLICE)),
          Math.max(highest, Math.min(high, top, z + SLICE)),
        ]
        if (by > aside) [aside, at] = [by, point]
      }
      for (const point of cut) {
        let by = Infinity
        for (const { stairs, parts: pieces } of wells) {
          for (const piece of pieces) if (by > 0) by = Math.min(by, outsideBy(point, piece))
          if (!opening || by < opening.by) opening = { stairs, by }
        }
        if (by > 0 && hasFloorAbove(house, under, point)) take(by, point)
      }
      // Around the inner corner of stairs with a turn its own corners may all be over the opening.
      if (cut.length) for (const edge of edges) take(insideBy(edge, cut), edge)
    }
  }
  if (!at) return undefined
  // Out by moving it aside, down or up: whichever is least.
  const amount = Math.min(aside, highest - low, high - lowest)
  // Partly in the opening: its edge is in the way, not the ceiling.
  if (opening && opening.by <= TOUCH.wall) return { kind: 'well', id: opening.stairs, amount, tight: false }
  const level = house.floors.find((f) => f.id === under)!
  return { kind: 'ceiling', id: roomAt(level, at)?.id ?? under, amount, tight: false }
}

/** What is around something that moves, where that isn't simply the house as it is. */
export interface Around {
  /** Windows that stand open; doors always do. */
  open?: string[]
  /** What isn't there. */
  away?: ReadonlySet<string>
  /** Where things are that don't stand where the house has them. */
  elsewhere?: ReadonlyMap<string, Pose>
  /** Only what comes near to this ball. */
  near?: Ball
}

/** The same while one of the things of a motion moves: before its own track each is at its first station, after it at the last. */
function whileMoving(house: House, motion: Motion, index: number): Around {
  const elsewhere = new Map<string, Pose>()
  for (const [i, { id, stations }] of motion.tracks.entries()) {
    if (i < index) elsewhere.set(id, stations.at(-1)!)
    else if (i > index && !elsewhere.has(id)) elsewhere.set(id, stations[0]!)
  }
  const { id, open } = motion.tracks[index]!
  return { open, elsewhere, away: awayIn(house, motion).add(id) }
}

export type Surroundings = ReturnType<typeof surroundings>

/** Everything that can be in the way of something that moves through the house. */
export function surroundings(house: House, { open, away, elsewhere, near }: Around) {
  const { floors } = house
  const elevations = floors.map((floor) => floorElevation(house, floor.id))
  /** By heights, and by a distance on the plan. */
  const isNear = (low: number, high: number) =>
    !near || (near.middle[2] - near.radius < high && near.middle[2] + near.radius > low)
  const beside = ([x, y]: P2, reach: number) =>
    !near || Math.hypot(x - near.middle[0], y - near.middle[1]) < near.radius + reach
  const barriers = floors.flatMap((level, i) => {
    const [low, high] = [elevations[i]!, elevations[i + 1] ?? elevations[i]! + level.height]
    if (!isNear(low, high)) return []
    return level.walls.flatMap((wall): Barrier[] => {
      const [along, length] = [wallDirection(wall), wallLength(wall)]
      if (near) {
        const [x, y] = [near.middle[0] - wall.from[0], near.middle[1] - wall.from[1]]
        const s = Math.min(length, Math.max(0, x * along[0] + y * along[1]))
        if (!beside([wall.from[0] + along[0] * s, wall.from[1] + along[1] * s], wall.thickness)) return []
      }
      const holes = wall.openings
        .filter((o) => (DOORS.includes(o.type) && o.sill < 0.3) || open?.includes(o.id))
        .map((o): Hole => {
          // An edge one steps over.
          const lowestAt = (up: number) => (o.sill + up < 0.05 ? -Infinity : low + o.sill + up)
          return {
            id: o.id,
            from: o.at - o.width / 2,
            to: o.at + o.width / 2,
            low: lowestAt(0),
            high: low + o.sill + o.height,
            ...(isCurved(o) && {
              within: (from: number, to: number): P2 => {
                const [under, over] = freeWithin(o, from - o.at, to - o.at)
                return [lowestAt(under), low + o.sill + over]
              },
            }),
          }
        })
      return [{ wall, along, length, low, high, holes }]
    })
  })
  const steps: { id: string; middle: P2; radius: number; step: Slab }[] = []
  const obstacles = house.objects.flatMap((object): Obstacle[] => {
    if (away?.has(object.id) || CATALOG[object.type]?.flat || !takesRoom(object)) return []
    const size = objectSize(object)
    const { at } = elsewhere?.get(object.id) ?? { at: object.position }
    if (!beside(at, Math.hypot(...size))) return []
    if (isStairs(object.type)) {
      const foot = restingPose(house, object).z
      for (const { outline, top } of stepsOf(object)) {
        const middle = [0, 1].map((i) => outline.reduce((sum, p) => sum + p[i]!, 0) / outline.length) as P2
        const radius = Math.max(...outline.map((p) => Math.hypot(p[0] - middle[0], p[1] - middle[1])))
        // Under the upper steps there is room.
        steps.push({
          id: object.id,
          middle,
          radius,
          step: slab(outline, Math.max(foot, foot + top - THICK), foot + top),
        })
      }
      return []
    }
    // Sockets and pictures: nobody carries a sofa so near to the wall that they matter.
    if (size[1] < 0.06 && CATALOG[object.type]?.stands === 'hung') return []
    const pose = elsewhere?.get(object.id) ?? restingPose(house, object)
    const radius = Math.hypot(...size) / 2
    if (!isNear(pose.z, pose.z + 2 * radius)) return []
    const held = placed(size, pose)
    const shape = near ? within(shapeOf(object), held, near) : shapeOf(object, 'outer')
    if (!shape.length) return []
    return [
      {
        id: object.id,
        parts: blocks(shape, held),
        middle: add(held.origin, scaled(held.axes[2], size[2] / 2)),
        radius,
      },
    ]
  })
  const layers = floors.slice(0, -1).flatMap((level, i): Between[] => {
    const [low, high] = [elevations[i]! + level.height, elevations[i + 1]!]
    if (!isNear(low, high)) return []
    const wells = house.objects
      .filter((o) => isStairs(o.type) && o.floor === level.id)
      .map((o) => ({ stairs: o.id, parts: stairsGround(o) }))
    const pieces = wells.flatMap((well) => well.parts)
    const solid = (point: P2) =>
      hasFloorAbove(house, level.id, point) && !pieces.some((piece) => pointInPolygon(point, piece))
    const edges = pieces
      .flat()
      .filter(([x, y]) =>
        Array.from({ length: 8 }, (_, k) => (k + 0.5) * (Math.PI / 4)).some((angle) =>
          solid([x + Math.cos(angle) * 0.02, y + Math.sin(angle) * 0.02]),
        ),
      )
    return [{ under: level.id, low, high, wells, edges }]
  })
  /** How high it is at a point where no other floor is above, for something between two heights. */
  const ceilings = ([x, y]: P2, bottom: number, top: number) =>
    floors.flatMap((level, i) => {
      if (top <= elevations[i]! || bottom >= elevations[i]! + level.height) return []
      const room = roomAt(level, [x, y])
      if (!room || room.open || hasFloorAbove(house, level.id, [x, y])) return []
      return [
        {
          room: room.id,
          floor: elevations[i]!,
          height: Math.min(elevations[i]! + level.height, roofAt(house, x, y) ?? Infinity),
        },
      ]
    })
  // Below that nothing has to be looked up: under a roof it may be low, else there is only the ceiling.
  const lowest = Math.min(
    ...floors.map((level, i) => elevations[i]! + level.height),
    ...(house.roofs.length ? [Math.min(...house.roofs.map((roof) => roof.eaves)) - 1] : []),
  )
  return { house, barriers, obstacles, steps, layers, ceilings, lowest }
}
/** How thick a step is with what carries it. */
const THICK = 0.22

/** What some boxes are in, or very near to. */
export function hitsAt(parts: Block[], around: Surroundings): Hit[] {
  const { house, barriers, obstacles, steps, layers, ceilings, lowest } = around
  const out: Hit[] = []
  const lists = parts.map(corners)
  const points = lists.flat()
  const range = (i: number) => {
    const values = points.map((p) => p[i]!)
    return [Math.min(...values), Math.max(...values)] as const
  }
  const [[x0, x1], [y0, y1], [z0, z1]] = [range(0), range(1), range(2)]
  const [cx, cy, radius] = [(x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2]
  for (const barrier of barriers) {
    const { wall, along, length } = barrier
    if (z0 >= barrier.high - TOUCH.wall || z1 <= barrier.low) continue
    const [px, py] = [cx - wall.from[0], cy - wall.from[1]]
    const s = Math.min(length, Math.max(0, px * along[0] + py * along[1]))
    const far = Math.hypot(px - along[0] * s, py - along[1] * s)
    if (far < radius + wall.thickness) out.push(...wallHit(parts, lists, barrier))
  }
  const ball = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2
  const whole = { middle: [cx, cy, (z0 + z1) / 2] as P3, radius: ball }
  for (const { id, middle, radius: reach, parts: others } of obstacles) {
    if (distant(whole, { middle, radius: reach })) continue
    let deep = -Infinity
    for (const b of others) {
      if (distant(whole, b)) continue
      for (const a of parts) if (!distant(a, b)) deep = Math.max(deep, depth(a, b))
    }
    if (deep > TOUCH.thing) out.push({ kind: 'thing', id, amount: deep, tight: false })
    else if (deep > -TIGHT) out.push({ kind: 'thing', id, amount: Math.max(0, -deep), tight: true })
  }
  const stuck = new Map<string, number>()
  for (const { id, middle, radius: reach, step } of steps) {
    if (step.high <= z0 || step.low >= z1 || Math.hypot(middle[0] - cx, middle[1] - cy) > radius + reach) continue
    let deep = 0
    for (const [i, part] of parts.entries()) {
      const [mx, my, mz] = part.middle
      if (mz + part.radius <= step.low || mz - part.radius >= step.high) continue
      if (Math.hypot(middle[0] - mx, middle[1] - my) > part.radius + reach) continue
      deep = Math.max(deep, depthInStep(part, lists[i]!, step))
    }
    if (deep > Math.max(TOUCH.thing, stuck.get(id) ?? 0)) stuck.set(id, deep)
  }
  for (const [id, amount] of stuck) out.push({ kind: 'thing', id, amount, tight: false })
  for (const layer of layers) {
    const hit = z0 < layer.high && z1 > layer.low && betweenHit(house, lists, layer)
    if (hit) out.push(hit)
  }
  let above: { room: string; by: number } | undefined
  if (z1 > lowest) {
    for (const [x, y, z] of points) {
      // Not higher than what was found already, whatever is above it.
      if (z - lowest <= (above?.by ?? 0)) continue
      for (const { room, floor, height } of ceilings([x, y], z0, z1))
        // On a roof, or under the room: not in it.
        if (z0 < height && z1 > floor && z - height > (above?.by ?? TOUCH.wall)) above = { room, by: z - height }
    }
  }
  if (above) out.push({ kind: 'ceiling', id: above.room, amount: above.by, tight: false })
  return out
}

/** Walks everything along its way and tells what is in the way, one finding for each thing and leg, in time order. */
export function checkMotion(house: House, motion: Motion): Finding[] {
  const ids = new Set(house.floors.map((floor) => floor.id))
  if (!floorsOf(motion).every((floor) => ids.has(floor))) return []
  return motion.tracks.flatMap((track, index) => {
    const object = house.objects.find((o) => o.id === track.id)
    if (!object) return []
    const around = surroundings(house, whileMoving(house, motion, index))
    const shape = shapeOf(object)
    const size = objectSize(object)
    const reach = Math.hypot(...size) / 2
    const ends = [track.stations[0]!, track.stations.at(-1)!]
    const legs = legsOf(track)
    const found = new Map<string, Finding>()
    for (const [leg, knots] of legs.entries()) {
      for (const [k, { time: until, pose: b }] of knots.entries()) {
        if (!k) continue
        const { time: since, pose: a } = knots[k - 1]!
        const way = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1], b.z - a.z)
        const turned = [b.turn - a.turn, b.end - a.end, b.back - a.back, b.lean - a.lean]
        const turning = rad(turned.reduce((sum, one) => sum + Math.abs(one), 0)) * reach
        const steps = Math.min(1500, Math.max(1, Math.ceil(Math.max(way, turning) / STEP)))
        for (let i = k > 1 ? 1 : 0; i <= steps; i++) {
          const pose = mix(a, b, i / steps)
          const time = between(since, until, i / steps)
          for (const hit of hitsAt(blocks(shape, placed(size, pose)), around)) {
            // Where it stands in the end (or stood before) it may be close to things.
            if (hit.tight && ends.some(({ at }) => Math.hypot(at[0] - pose.at[0], at[1] - pose.at[1]) < 0.1)) continue
            const key = `${leg} ${hit.kind} ${hit.id} ${hit.tight}`
            const old = found.get(key)
            const worse = !old || (hit.tight ? hit.amount < old.amount : hit.amount > old.amount)
            found.set(key, {
              ...(worse ? { ...hit, track: index, leg, time, at: pose.at } : old),
              from: old?.from ?? time,
              to: time,
            })
          }
        }
      }
    }
    const all = [...found.values()]
    /** Stuck in a doorway, or only too near to the wall beside it: one thing to know, not two. */
    const through = (leg: number, wall: string) => {
      const barrier = around.barriers.find((one) => one.wall.id === wall)!
      return legs[leg]!.some((knot, i, all) => i > 0 && crosses(barrier, all[i - 1]!.pose.at, knot.pose.at))
    }
    const doorways = new Set(all.flatMap((one) => (one.fit && !one.tight ? [`${one.leg} ${one.fit.wall}`] : [])))
    return all
      .filter((one) => {
        if (one.tight && found.has(`${one.leg} ${one.kind} ${one.id} false`)) return false
        if (one.kind === 'opening') return through(one.leg, one.fit!.wall)
        if (one.tight) return true
        return one.kind !== 'wall' || !doorways.has(`${one.leg} ${one.id}`) || !through(one.leg, one.id)
      })
      .sort((a, b) => a.from - b.from)
  })
}
