/**
 * The way up a flight of stairs: straight, around a corner, winding back or around a pole. Shared by its looks, the
 * hole in the floor above and the walk. In the frame of the stairs x points right and y to the back, seen from the
 * front, where they begin; `turn` says how far they turn on the way up, in degrees, positive to the left.
 */
import { objectSize } from './catalog.js'
import { area, floorElevation } from './plan.js'
import type { House, HouseObject, P2, P3 } from './schema.js'

const TURNS: Record<string, number> = { stairs: 0, cornerstairs: 90, windingstairs: 180, spiralstairs: 270 }

export const isStairs = (type: string): boolean => Object.hasOwn(TURNS, type)
/** Whether there is another way round. */
export const canMirror = (type: string): boolean => (TURNS[type] ?? 0) > 0

type Shaped = Pick<HouseObject, 'type' | 'size' | 'turn'>

/** Degrees; corners and half turns are what they are, a pole can be gone around further or less far. */
export function turnOf({ type, turn }: Pick<Shaped, 'type' | 'turn'>): number {
  const usual = TURNS[type] ?? 0
  if (turn === undefined) return usual
  return (turn < 0 ? -1 : 1) * (type === 'spiralstairs' ? Math.min(360, Math.max(90, Math.abs(turn))) : usual)
}

export interface Flight {
  /** Of the line one walks. */
  length: number
  /** The point the stairs turn around, and how far along the line that begins and ends. */
  pivot: P2 | undefined
  bend: [number, number]
  round: boolean
  /** The edge of a step that lies this far along: its inner and its outer end. */
  edge(s: number): [P2, P2]
  /** What lies between two edges, counter-clockwise. */
  tread(from: number, to: number): P2[]
  /** How far up a point is, 0 = first step, 1 = top; undefined = beside the stairs. */
  progress(p: P2): number | undefined
  /** Where one walks, this far along. */
  middle(s: number): P2
  /** The stairs from above in convex pieces, counter-clockwise. */
  ground: P2[][]
}

/** On the way from one point to another. */
export const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
/** Nobody treads nearer to the pole. */
const POLE = 0.1

export function flightOf(object: Shaped): Flight {
  const [w, d] = objectSize(object)
  const turn = turnOf(object)
  const left = turn < 0 ? -1 : 1
  const flight = turnLeft(object.type, w, d, (Math.abs(turn) * Math.PI) / 180)
  if (left === 1) return flight
  // To the right is the same in a mirror.
  const flip = ([x, y]: P2): P2 => [-x, y]
  const all = (points: P2[]) => points.map(flip).reverse()
  return {
    ...flight,
    pivot: flight.pivot && flip(flight.pivot),
    edge: (s) => flight.edge(s).map(flip) as [P2, P2],
    tread: (from, to) => all(flight.tread(from, to)),
    progress: (p) => flight.progress(flip(p)),
    middle: (s) => flip(flight.middle(s)),
    ground: flight.ground.map(all),
  }
}

function turnLeft(type: string, w: number, d: number, turn: number): Flight {
  const [east, back] = [w / 2, d / 2]
  if (turn === 0) {
    const edge = (s: number): [P2, P2] => [
      [-east, s - back],
      [east, s - back],
    ]
    const tread = (from: number, to: number) => [...edge(from), ...edge(to).reverse()]
    return {
      length: d,
      pivot: undefined,
      bend: [d, d],
      round: false,
      edge,
      tread,
      progress: ([x, y]) => (Math.abs(x) > east || Math.abs(y) > back ? undefined : (y + back) / d),
      middle: (s) => [0, s - back],
      ground: [tread(0, d)],
    }
  }
  const round = type === 'spiralstairs'
  const radius = Math.min(east, back)
  // As wide as fits: twice beside each other, or on both sides of the corner.
  const wide = round ? radius : type === 'windingstairs' ? east : Math.min(1, radius)
  const pivot: P2 = round ? [0, 0] : [east - wide, Math.max(-back, back - wide)]
  const [px, py] = pivot
  const first = round ? 0 : py + back
  const last = round ? 0 : type === 'windingstairs' ? first : px + east
  /** The line one walks, from the pivot. */
  const reach = wide * (round ? 2 / 3 : 0.5)
  const bend: [number, number] = [first, first + turn * reach]
  const length = bend[1] + last

  const outer = (angle: number): P2 => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    if (round) return [cos * radius, sin * radius]
    const far = Math.min(
      cos > 1e-9 ? (east - px) / cos : cos < -1e-9 ? (px + east) / -cos : Infinity,
      sin > 1e-9 ? (back - py) / sin : Infinity,
    )
    return [px + cos * far, py + sin * far]
  }
  const edge = (s: number): [P2, P2] => {
    if (s < bend[0]) {
      return [
        [px, s - back],
        [east, s - back],
      ]
    }
    // A pole has nothing behind the bend: the last edge may lie past it by a rounding error.
    if (round || s <= bend[1]) return [pivot, outer((Math.min(s, bend[1]) - first) / reach)]
    const on = s - bend[1]
    return type === 'windingstairs'
      ? [
          [px, py - on],
          [-east, py - on],
        ]
      : [
          [px - on, py],
          [px - on, back],
        ]
  }
  /** Where the outline has corners, or bends. */
  const corners = round
    ? Array.from({ length: Math.ceil(turn / 0.13) }, (_, i) => i * 0.13)
    : [
        [east, back],
        [-east, back],
      ].map(([x, y]) => Math.atan2(y! - py, x! - px))
  const tread = (from: number, to: number): P2[] => {
    const [a, b] = [edge(from), edge(to)]
    const between = corners
      .filter((angle) => angle < turn - 1e-6)
      .map((angle) => first + angle * reach)
      .filter((s) => s > from + 1e-6 && s < to - 1e-6)
      .sort((p, q) => p - q)
    const points = [a[0], a[1], ...between.map((s) => edge(s)[1]), b[1]]
    // Over the start or the end of the bend the inside has a corner.
    if (Math.hypot(b[0][0] - a[0][0], b[0][1] - a[0][1]) > 1e-6) {
      points.push(b[0])
      if (from < bend[0] && to > bend[1]) points.push(pivot)
    }
    return points
  }
  const progress = ([x, y]: P2): number | undefined => {
    const [dx, dy] = [x - px, y - py]
    const angle = (Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI)
    if (round) {
      const far = Math.hypot(dx, dy)
      return far > radius || far < POLE || angle > turn ? undefined : angle / turn
    }
    if (Math.abs(x) > east || Math.abs(y) > back) return undefined
    if (dx >= 0 && dy <= 0) return (y + back) / length
    if (angle <= turn) return (first + angle * reach) / length
    if (type === 'windingstairs') return (bend[1] - dy) / length
    return dy >= 0 ? (bend[1] - dx) / length : undefined
  }
  const parts = Math.ceil(turn / (Math.PI / 2) - 1e-6)
  const ground = round
    ? Array.from({ length: parts }, (_, i) => tread((length * i) / parts, (length * (i + 1)) / parts))
    : type === 'windingstairs'
      ? [box(-east, -back, east, back)]
      : [box(px, -back, east, back), box(-east, py, px, back)]
  return {
    length,
    pivot,
    bend,
    round,
    edge,
    tread,
    progress,
    middle: (s) => {
      if (s <= bend[0] || s >= bend[1]) return mix(...edge(s), 0.5)
      const angle = (s - first) / reach
      return [px + Math.cos(angle) * reach, py + Math.sin(angle) * reach]
    },
    ground: ground.filter((part) => area(part) > 0.001),
  }
}

const box = (w: number, s: number, e: number, n: number): P2[] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
]

// ---------------------------------------------------------------- in the house

/** From the frame of the stairs to the plan and back. */
function frame({ position: [x, y], rotation }: Pick<HouseObject, 'position' | 'rotation'>) {
  const r = (rotation * Math.PI) / 180
  const [cos, sin] = [Math.cos(r), Math.sin(r)]
  return {
    out: ([a, b]: P2): P2 => [x + a * cos - b * sin, y + a * sin + b * cos],
    in: ([a, b]: P2): P2 => [(a - x) * cos + (b - y) * sin, (b - y) * cos - (a - x) * sin],
  }
}

export const stairsGround = (stairs: HouseObject): P2[][] =>
  flightOf(stairs).ground.map((part) => part.map(frame(stairs).out))

/** How far up the stairs a point of the plan is; undefined = beside them. */
export const upStairs = (stairs: HouseObject, point: P2): number | undefined =>
  flightOf(stairs).progress(frame(stairs).in(point))

/** The way from in front of the stairs to behind them, on the plan. */
export function wayUp(stairs: HouseObject): P2[] {
  const { length, middle, edge } = flightOf(stairs)
  const parts = Math.ceil(length / 0.25)
  const line = Array.from({ length: parts + 1 }, (_, i) => middle((length * i) / parts))
  // Straight on over the first and the last edge.
  const beyond = (s: number, by: number): P2 => {
    const [a, b] = edge(s)
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    // Nearly all the way around, the last step ends over the first ones: on and off at the outside.
    if (stairs.type === 'spiralstairs' && Math.abs(turnOf(stairs)) > 290) return mix(a, b, (far + 0.5) / far)
    const [x, y] = middle(s)
    const way = turnOf(stairs) < 0 ? -by : by
    const across: P2 = [(b[0] - a[0]) / far, (b[1] - a[1]) / far]
    // Straight stairs have their edges from left to right: to the right of the inner end is outside for all.
    return [x - across[1] * way, y + across[0] * way]
  }
  return [beyond(0, -0.5), ...line, beyond(length, 0.5)].map(frame(stairs).out)
}

/** How many steps lead so high up. */
export const stepCount = (height: number): number => Math.max(3, Math.round(height / 0.18))

/** Every step from above on the plan, the lowest first, with how high its top is above the foot. */
export function stepsOf(stairs: HouseObject): { outline: P2[]; top: number }[] {
  const { length, tread } = flightOf(stairs)
  const height = objectSize(stairs)[2]
  const count = stepCount(height)
  const { out } = frame(stairs)
  return Array.from({ length: count }, (_, i) => ({
    outline: tread((i * length) / count, ((i + 1) * length) / count).map(out),
    top: ((i + 1) * height) / count,
  }))
}

/** The line one walks on the plan, by the metres along it; before the first and after the last step it goes straight on. */
export function walkLine(stairs: HouseObject) {
  const { length, middle, edge } = flightOf(stairs)
  const { out } = frame(stairs)
  // On the very first and last edge of spiral stairs `middle` is nearer to the pole.
  const [first, last] = [0.001, length - 0.001]
  const direction = (s: number): P2 => {
    const at = Math.min(last - 0.02, Math.max(first, s - 0.01))
    const [a, b] = [out(middle(at)), out(middle(at + 0.02))]
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [(b[0] - a[0]) / far, (b[1] - a[1]) / far]
  }
  const point = (s: number): P2 => {
    const on = Math.min(length, Math.max(0, s))
    const [x, y] = out(middle(Math.min(last, Math.max(first, on))))
    const [dx, dy] = direction(on)
    return [x + dx * (s - on), y + dy * (s - on)]
  }
  return { length, direction, point, head: edge(length).map(out) as [P2, P2] }
}

/** Floor-to-floor distance from `floorId` to the next one; undefined if there is none. */
export function stairsRise(house: House, floorId: string | undefined): number | undefined {
  if (!floorId) return undefined
  const idx = house.floors.findIndex((f) => f.id === floorId)
  const above = idx >= 0 ? house.floors[idx + 1] : undefined
  if (!above) return undefined
  const rise = Math.round((floorElevation(house, above.id) - floorElevation(house, floorId)) * 100) / 100
  return rise > 0 ? rise : undefined
}

/** Gives stairs without an explicit size the height to reach the next floor. */
export function fitStairs(house: House, stairs: HouseObject): void {
  if (stairs.size || !isStairs(stairs.type)) return
  const rise = stairsRise(house, stairs.floor)
  if (rise === undefined) return
  const [w, d, h] = objectSize(stairs)
  if (Math.abs(rise - h) > 0.005) stairs.size = [w, d, rise]
}

/** Stairs that led to a floor and have none above them any more, for the agent: it may still want them. */
export function stairsToNowhere(before: House, after: House): string[] {
  return after.objects.flatMap((o) => {
    const old = before.objects.find((one) => one.id === o.id)
    if (!old || riseOf(before, old) === undefined || !isStairs(o.type) || riseOf(after, o) !== undefined) return []
    return [
      `${o.name ? `${o.name} (${o.id})` : o.id} leads nowhere now, the floor above is gone: remove it, too, unless another one comes there`,
    ]
  })
}

/** How high stairs have to be here, if they lead to a floor: that is no matter of taste. */
export const riseOf = (house: House, object: HouseObject): number | undefined =>
  isStairs(object.type) ? stairsRise(house, object.floor) : undefined

/** The size an object is made with; stairs reach to the next floor. */
export function madeSize(house: House, object: HouseObject): P3 {
  const [w, d, h] = objectSize({ ...object, size: undefined })
  return [w, d, riseOf(house, object) ?? h]
}

/** Updates stairs on `floorId` whose height matched `oldRise` to match `newRise`; their ids. */
export function adaptFloorStairs(house: House, floorId: string, oldRise: number, newRise: number): string[] {
  if (Math.abs(newRise - oldRise) < 1e-6 || newRise <= 0) return []
  const adapted: string[] = []
  const rounded = Math.round(newRise * 100) / 100 + 0
  for (const o of house.objects) {
    if (o.floor !== floorId || !isStairs(o.type)) continue
    const [w, d, h] = objectSize(o)
    if (Math.abs(h - oldRise) >= 0.05) continue
    o.size = [w, d, rounded]
    adapted.push(o.id)
  }
  return adapted
}

/** Elevations of all floors in `house`. */
export function floorElevations(house: House): number[] {
  return house.floors.map((f) => floorElevation(house, f.id))
}
