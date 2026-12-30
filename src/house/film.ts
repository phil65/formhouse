/**
 * A film of the house: shots of a camera that goes from key to key, and what changes meanwhile, on one time axis. The
 * house itself isn't changed by it. Points are [east, north, height above the ground], times are seconds.
 */
import { CATALOG, objectSize } from './catalog.js'
import { find } from './find.js'
import { jointAt } from './joints.js'
import { hangsOnOpenings } from './meant.js'
import { heldSize, type Motion, poseAt, restingPose } from './motion.js'
import { frontOf } from './place.js'
import { bounds, floorElevation, houseBounds, roomAt, wallPoint } from './plan.js'
import { roofHeight } from './roof.js'
import type { House, HouseObject, P2, P3, Rect, Scene } from './schema.js'

/** x1, y1, x2, y2 of a cubic bezier from 0, 0 to 1, 1. */
export type Curve = [number, number, number, number]

export const CURVES: Record<string, Curve> = {
  linear: [0, 0, 1, 1],
  in: [0.42, 0, 1, 1],
  out: [0, 0, 0.58, 1],
  'in-out': [0.42, 0, 0.58, 1],
}

/** What the camera looks at: a thing wherever it is by then, a point, or where it goes. */
export type Aim = { id: string } | { at: P3 } | 'ahead'

export interface Key {
  at: P3
  aim: Aim
  /** Degrees from the top to the bottom of the picture. */
  fov: number
  roll: number
  /** To get here from the key before. */
  seconds: number
  /** Stays here so long. */
  hold: number
  /** How it goes from the key before to here; without it the camera flows through its keys. */
  ease?: Curve
  /** It gets here in a straight line. */
  straight?: boolean
  /** It gets here in a circle: degrees counter-clockwise seen from above. */
  orbit?: { center: P3; degrees: number }
  say?: string
}

export interface Shot {
  keys: Key[]
  /** How it begins: `fade` through black, `blend` over the end of the shot before. */
  enter: { how: 'cut' | 'fade' | 'blend'; seconds: number }
  /** Whether it starts and stops softly. */
  soft: [boolean, boolean]
  /** The camera goes along with this thing: the keys are where it would be if the thing had stayed. */
  follow?: string
  say?: string
}

/** Everything that can change during a film. What is missing is as in the house. */
export interface Values {
  opacity?: number
  /** From its place. */
  by?: P3
  turn?: number
  scale?: number
  on?: boolean
  /** From 0 to 1; null: as the house has it. */
  open?: number | null
  /** A surface; null: as the house has it. */
  color?: string | null
  hour?: number
  month?: number
  snow?: number
  season?: Scene['season']
}
export type Property = keyof Values

export interface Step {
  /** From the step before; the first one is how it begins. */
  seconds: number
  hold: number
  ease: Curve
  values: Values
}

/** One thing, with what goes along with it: the windows of a wall, the lamp on a table. */
export interface Change {
  /** "scene" for the sun, the snow and the season; "wardrobe/left door" for one door of a thing, which only opens. */
  id: string
  with: string[]
  from: number
  steps: Step[]
  /** Which of the helper's entries it comes from; -1: the app's own, a door that opens for the camera. */
  entry: number
}

export interface Film {
  shots: Shot[]
  changes: Change[]
  /** Things that go their way as `move()` had it. */
  ways: { motion: Motion; from: number }[]
  /** Seconds to black at the end. */
  out: number
}

/** Where the camera is in a moment: turned by `yaw` (0 = north, clockwise) and `pitch` (up). Radians, but fov and roll. */
export interface Eye {
  at: P3
  yaw: number
  pitch: number
  fov: number
  roll: number
}

export const SCENE = 'scene'
/** In front of the camera on its way, when it looks ahead. */
const AHEAD = 1.4
/** A thing that is carried turns corners sharply; who follows it doesn't. */
const LAG = 0.6
/** A sentence stays at least so long, unless the shot ends. */
const READING = 2.2
/** Eyes and rooms get used to each other so quickly. */
const INDOORS = 0.7

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
export const smooth = (t: number) => t * t * (3 - 2 * t)
const add = (a: P3, b: P3, by = 1): P3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by]
export const minus = (a: P3, b: P3): P3 => add(a, b, -1)
const wrapped = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** How far it is after this part of the time; may go past 1 on the way. */
export function eased([x1, y1, x2, y2]: Curve, t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  if (x1 === y1 && x2 === y2) return t
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
  let [low, high] = [0, 1]
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2
    if (at(x1, x2, middle) < t) low = middle
    else high = middle
  }
  return at(y1, y2, (low + high) / 2)
}

/** Its speed at the beginning and at the end, as a share of the even one. */
const slopes = ([x1, y1, x2, y2]: Curve): P2 => [
  x1 > 0 ? y1 / x1 : x2 > 0 ? y2 / x2 : 1,
  x2 < 1 ? (1 - y2) / (1 - x2) : x1 < 1 ? (1 - y1) / (1 - x1) : 1,
]

// ---------------------------------------------------------------- where things are

export interface Extent {
  middle: P3
  /** Along the axes. */
  size: P3
}

const extent = ([w, s, e, n]: Rect, low: number, high: number): Extent => ({
  middle: [(w + e) / 2, (s + n) / 2, (low + high) / 2],
  size: [e - w, n - s, high - low],
})

/** The room around anything with an id, as it is in the house. */
export function extentOf(house: House, id: string): Extent | undefined {
  // A door of a wardrobe is where that is.
  const found = find(house, jointAt(house, id)?.object.id ?? id)
  if (!found) return undefined
  switch (found.kind) {
    case 'object': {
      const [w, d, h] = objectSize(found.item)
      const { z } = restingPose(house, found.item)
      const [fx, fy] = frontOf(found.item.rotation).map(Math.abs) as P2
      return { middle: [...found.item.position, z + h / 2], size: [fy * w + fx * d, fx * w + fy * d, h] }
    }
    case 'opening': {
      const { item, wall, floor } = found
      const low = floorElevation(house, floor.id) + item.sill
      const ends = [-1, 1].map((side) => wallPoint(wall, item.at + (side * item.width) / 2))
      return extent(bounds(ends), low, low + item.height)
    }
    case 'wall':
    case 'room': {
      const low = floorElevation(house, found.floor.id)
      const points = found.kind === 'room' ? found.item.outline : [found.item.from, found.item.to]
      return extent(bounds(points), low, low + found.floor.height)
    }
    case 'floor': {
      const points = found.item.walls.flatMap((wall) => [wall.from, wall.to])
      const low = floorElevation(house, id)
      return points.length ? extent(bounds(points), low, low + found.item.height) : undefined
    }
    case 'zone': {
      const z = found.item.elevation ?? 0
      return extent(bounds(found.item.outline), z, z + 0.02)
    }
    case 'roof': {
      const [w, s, e, n] = found.item.rect
      const top = Math.max(
        ...[w, (w + e) / 2, e].flatMap((x) => [s, n, (s + n) / 2].map((y) => roofHeight(found.item, x, y))),
      )
      return extent(found.item.rect, found.item.eaves, top)
    }
    case 'roofItem': {
      const [x, y] = found.item.position
      const [w, d] = found.item.size
      const z = roofHeight(found.roof, x, y)
      return extent([x - w / 2, y - d / 2, x + w / 2, y + d / 2], z, z + 0.4)
    }
    case 'house':
    case 'scene': {
      if (!house.floors.some((floor) => floor.walls.length)) return undefined
      const tops = [
        ...house.roofs.map((roof) => extentOf(house, roof.id)!).map(({ middle, size }) => middle[2] + size[2] / 2),
        ...house.floors.map((floor) => floorElevation(house, floor.id) + floor.height),
      ]
      return extent(houseBounds(house), 0, Math.max(...tops))
    }
    default:
      return undefined
  }
}

/** The room around a point: its floor, and its middle a little below the ceiling. */
export function roomAround(house: House, [x, y, z]: P3): { floor: string; light: P3 } | undefined {
  for (const floor of house.floors) {
    const low = floorElevation(house, floor.id)
    if (z < low - 0.05 || z > low + floor.height) continue
    const room = roomAt(floor, [x, y])
    if (!room || room.open) continue
    const [w, s, e, n] = bounds(room.outline)
    return { floor: floor.id, light: [(w + e) / 2, (s + n) / 2, low + floor.height - 0.8] }
  }
  return undefined
}

// ---------------------------------------------------------------- the camera's way

interface Leg {
  /** In the shot. */
  from: number
  until: number
  points: P3[]
  /** How far it is to each point, and where the leg begins in the whole way. */
  far: number[]
  length: number
  begins: number
  /** Metres per second at its ends. */
  speed: P2
  curve?: Curve
  /** Radians the look turns on the way: which way around stays the same however the camera moves meanwhile. */
  turn: number
  a: Key
  b: Key
}

/** A curve through all points that never leaves the box between two neighbours: so it doesn't swing out into a wall. */
function tangents(keys: Key[]): { out: P3; in: P3 }[] {
  const chord = (i: number) => Math.hypot(...minus(keys[i + 1]!.at, keys[i]!.at))
  const around = (i: number, end: 0 | 1): P3 | undefined => {
    const orbit = keys[i + 1]?.orbit
    if (!orbit || i < 0) return undefined
    const points = circle(keys[i]!.at, keys[i + 1]!.at, orbit)
    const [p, q] = end ? points.slice(-2) : points
    const way = minus(q!, p!)
    const length = Math.hypot(...way) || 1
    return [way[0] / length, way[1] / length, way[2] / length]
  }
  return keys.map((key, i) => {
    const arc = around(i - 1, 1) ?? around(i, 0)
    if (arc) return { out: arc, in: arc }
    const [h1, h2] = [i ? chord(i - 1) : 0, i < keys.length - 1 ? chord(i) : 0]
    const slope = [0, 1, 2].map((axis) => {
      const d1 = h1 && (key.at[axis]! - keys[i - 1]!.at[axis]!) / h1
      const d2 = h2 && (keys[i + 1]!.at[axis]! - key.at[axis]!) / h2
      if (!h1 || !h2) return d1 || d2
      if (d1 * d2 <= 0) return 0
      const [w1, w2] = [2 * h2 + h1, h2 + 2 * h1]
      return (w1 + w2) / (w1 / d1 + w2 / d2)
    }) as P3
    return { out: slope, in: slope }
  })
}

function circle(from: P3, to: P3, { center, degrees }: { center: P3; degrees: number }): P3[] {
  const start = Math.atan2(from[1] - center[1], from[0] - center[0])
  const [r0, r1] = [from, to].map((p) => Math.hypot(p[0] - center[0], p[1] - center[1])) as P2
  const steps = Math.max(8, Math.ceil(Math.abs(degrees) / 3))
  return Array.from({ length: steps + 1 }, (_, i): P3 => {
    const k = i / steps
    const [angle, r] = [start + (degrees * k * Math.PI) / 180, mix(r0, r1, k)]
    return [center[0] + Math.cos(angle) * r, center[1] + Math.sin(angle) * r, mix(from[2], to[2], k)]
  })
}

const PIECES = 32

function way(a: Key, b: Key, out: P3, into: P3): P3[] {
  if (b.orbit) return circle(a.at, b.at, b.orbit)
  if (b.straight) return [a.at, b.at]
  const chord = Math.hypot(...minus(b.at, a.at))
  return Array.from({ length: PIECES + 1 }, (_, i): P3 => {
    const t = i / PIECES
    const [h10, h01, h11] = [t * (1 - t) ** 2, t * t * (3 - 2 * t), t * t * (t - 1)]
    return [0, 1, 2].map(
      (axis) => a.at[axis]! * (1 - h01) + b.at[axis]! * h01 + chord * (out[axis]! * h10 + into[axis]! * h11),
    ) as P3
  })
}

/** Where a way is after so many metres. */
function along({ points, far }: Pick<Leg, 'points' | 'far'>, metres: number): P3 {
  let [low, high] = [0, points.length - 1]
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (far[middle]! <= metres) low = middle
    else high = middle
  }
  const step = far[high]! - far[low]!
  return add(points[low]!, minus(points[high]!, points[low]!), step ? clamp((metres - far[low]!) / step) : 0)
}

function legsOf({ keys, soft }: Shot): Leg[] {
  const slope = tangents(keys)
  let time = keys[0]!.hold
  let begins = 0
  const legs = keys.slice(1).map((b, i): Leg => {
    const a = keys[i]!
    const points = way(a, b, slope[i]!.out, slope[i + 1]!.in)
    const far = [0]
    for (const [k, p] of points.entries()) if (k) far.push(far[k - 1]! + Math.hypot(...minus(p, points[k - 1]!)))
    const length = far.at(-1)!
    const leg: Leg = {
      from: time,
      until: time + b.seconds,
      points,
      far,
      length,
      begins,
      speed: [0, 0],
      ...(b.ease && { curve: b.ease }),
      turn: 0,
      a,
      b,
    }
    time = leg.until + b.hold
    begins += length
    return leg
  })
  const even = (leg: Leg) => leg.length / leg.b.seconds
  const direction = (leg: Leg, end: 0 | 1): P3 => {
    const near = Math.min(0.02, leg.length / 4)
    const [p, q] = end ? [leg.length - near, leg.length] : [0, near]
    const step = minus(along(leg, q), along(leg, p))
    const l = Math.hypot(...step) || 1
    return [step[0] / l, step[1] / l, step[2] / l]
  }
  for (const [i, leg] of legs.entries()) {
    const next = legs[i + 1]
    if (!i) leg.speed[0] = soft[0] || leg.a.hold ? 0 : even(leg)
    if (!next) {
      leg.speed[1] = soft[1] || leg.b.hold ? 0 : even(leg)
      continue
    }
    const [v1, v2] = [even(leg), even(next)]
    if (leg.b.hold || !v1 || !v2) continue
    const [p, q] = [direction(leg, 1), direction(next, 0)]
    // Around a sharp corner nothing goes at full speed.
    const bend = clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2])
    const [d1, d2] = [leg.b.seconds, next.b.seconds]
    const flow = (3 * (d1 + d2)) / ((2 * d2 + d1) / v1 + (d2 + 2 * d1) / v2)
    const asked = leg.curve ? slopes(leg.curve)[1] * v1 : next.curve ? slopes(next.curve)[0] * v2 : flow
    const v = Math.min(asked, 3 * v1, 3 * v2) * (bend > 0.98 ? 1 : bend ** 2)
    leg.speed[1] = next.speed[0] = v
  }
  return legs
}

/** Metres it has gone after this part of the leg's time. */
function gone({ length, speed, curve, b }: Leg, t: number): number {
  if (curve) return length * clamp(eased(curve, t))
  const [h10, h01, h11] = [t * (1 - t) ** 2, t * t * (3 - 2 * t), t * t * (t - 1)]
  return clamp(length * h01 + b.seconds * (speed[0] * h10 + speed[1] * h11), 0, length)
}

// ---------------------------------------------------------------- the film on its time axis

export const secondsOf = ({ keys }: Shot): number =>
  keys.reduce((sum, key, i) => sum + (i ? key.seconds : 0) + key.hold, 0)

interface Channel {
  from: number
  /** The thing it turns and grows around, for what goes along with another one. */
  pivot: string
  entry: number
  steps: { arrives: number; leaves: number; ease: Curve; value: NonNullable<Values[Property]> | null }[]
}

/** Between two values, and how far. */
export interface Between<T> {
  a: T | null
  b: T | null
  k: number
}

/** What goes along with a thing goes where it goes, but is what it is itself. */
const OWN: Property[] = ['on', 'open', 'color']

/** A film made ready for one house: where everything is at any second. */
export function rehearse(house: House, film: Film) {
  let end = 0
  const shots = film.shots.map((shot, i) => {
    const seconds = secondsOf(shot)
    const from = Math.max(0, end - (i && shot.enter.how === 'blend' ? shot.enter.seconds : 0))
    end = from + seconds
    return { ...shot, from, until: end, seconds, legs: legsOf(shot) }
  })

  const channels = new Map<string, Map<Property, Channel[]>>()
  for (const { id, with: others, from, steps, entry } of film.changes) {
    let time = from
    const times = steps.map((step, i) => {
      const arrives = i ? time + step.seconds : time
      time = arrives + step.hold
      return { arrives, leaves: time, ease: step.ease }
    })
    for (const property of new Set(steps.flatMap(({ values }) => Object.keys(values) as Property[]))) {
      let value: NonNullable<Values[Property]> | null = null
      const channel: Channel = {
        from,
        pivot: id,
        entry,
        steps: times.map((step, i) => {
          // What a step doesn't mention stays as it was.
          if (property in steps[i]!.values) value = steps[i]!.values[property] ?? null
          return { ...step, value }
        }),
      }
      for (const one of OWN.includes(property) ? [id] : [id, ...others]) {
        const mine = channels.get(one) ?? new Map<Property, Channel[]>()
        channels.set(one, mine)
        mine.set(
          property,
          [...(mine.get(property) ?? []), channel].sort((a, b) => a.from - b.from),
        )
      }
    }
  }

  /** The last change that has begun has its say; before the first one it waits as that begins. */
  const channelAt = (id: string, property: Property, time: number) => {
    const list = channels.get(id)?.get(property)
    return list && (list.findLast((one) => one.from <= time) ?? list[0]!)
  }
  function between<P extends Property>(
    id: string,
    property: P,
    time: number,
  ): Between<NonNullable<Values[P]>> | undefined {
    type T = NonNullable<Values[P]>
    const steps = channelAt(id, property, time)?.steps
    if (!steps) return undefined
    const next = steps.findIndex((step) => step.arrives > time)
    const value = (i: number) => steps[i]!.value as T | null
    if (next < 0) return { a: value(steps.length - 1), b: value(steps.length - 1), k: 0 }
    if (!next || time <= steps[next - 1]!.leaves)
      return { a: value(Math.max(0, next - 1)), b: value(Math.max(0, next - 1)), k: 0 }
    const [last, step] = [steps[next - 1]!, steps[next]!]
    return {
      a: value(next - 1),
      b: value(next),
      k: eased(step.ease, (time - last.leaves) / (step.arrives - last.leaves)),
    }
  }
  function number(
    id: string,
    property: 'opacity' | 'turn' | 'scale' | 'hour' | 'month' | 'snow',
    time: number,
    usual: number,
  ) {
    const now = between(id, property, time)
    return now ? mix(now.a ?? usual, now.b ?? usual, now.k) : usual
  }
  const shifted = (id: string, time: number): P3 => {
    const now = between(id, 'by', time)
    return now ? add(add([0, 0, 0], now.a ?? [0, 0, 0], 1 - now.k), now.b ?? [0, 0, 0], now.k) : [0, 0, 0]
  }

  /** Which way a thing is on, and how it is held there. */
  function onWay(id: string, time: number) {
    const mine = film.ways.filter(({ motion }) => motion.tracks.some((track) => track.id === id))
    const way = mine.findLast((one) => one.from <= time) ?? mine[0]
    const tracks = way?.motion.tracks.filter((track) => track.id === id)
    if (!way || !tracks) return undefined
    return poseAt(tracks.findLast((track) => way.from + track.from <= time) ?? tracks[0]!, time - way.from)
  }

  /** The thing around which this one turns and grows now. */
  const pivotOf = (id: string, time: number): string =>
    (['turn', 'scale'] as const).map((one) => channelAt(id, one, time)?.pivot).find(Boolean) ?? id
  /** Where a point of a thing is by then: turned and grown around the foot of its pivot, then shifted, as it is drawn. */
  function moved(id: string, point: P3, time: number): P3 {
    const by = shifted(id, time)
    const [turn, scale] = [(number(id, 'turn', time, 0) * Math.PI) / 180, Math.max(1e-3, number(id, 'scale', time, 1))]
    if (!turn && scale === 1) return add(point, by)
    const { middle, size } = extentOf(house, pivotOf(id, time)) ?? { middle: point, size: [0, 0, 0] as P3 }
    const foot: P3 = [middle[0], middle[1], middle[2] - size[2] / 2]
    const [x, y, z] = add(point, foot, -1).map((v) => v * scale) as P3
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    return add(add(foot, [x * cos - y * sin, x * sin + y * cos, z]), by)
  }

  const resting = new Map<string, P3>()
  /** The middle of a thing at a second. */
  function whereIs(id: string, time: number): P3 {
    const pose = onWay(id, time)
    const object = pose && house.objects.find((o) => o.id === id)
    if (object) return [...pose.at, pose.z + heldSize(objectSize(object), pose)[2] / 2]
    if (!resting.has(id)) resting.set(id, extentOf(house, id)?.middle ?? [0, 0, 1])
    return moved(id, resting.get(id)!, time)
  }
  /** The same without sharp corners. */
  function calmly(id: string, time: number): P3 {
    if (!onWay(id, time)) return whereIs(id, time)
    let sum: P3 = [0, 0, 0]
    for (let i = -4; i <= 4; i++) sum = add(sum, whereIs(id, time + (i / 4) * LAG), 1 / 9)
    return sum
  }

  /** The camera's way at so many metres from the beginning of a shot. */
  function further(legs: Leg[], metres: number): P3 {
    const leg = legs.findLast((one) => one.begins <= metres) ?? legs[0]!
    const over = metres - leg.begins - leg.length
    if (over <= 0 || leg !== legs.at(-1)) return along(leg, metres - leg.begins)
    // Behind the end it would go straight on.
    const last = along(leg, leg.length)
    const step = minus(last, along(leg, leg.length - Math.min(0.1, leg.length)))
    const l = Math.hypot(...step)
    return l ? add(last, step, over / l) : last
  }

  function look(shot: (typeof shots)[0], aim: Aim, from: P3, metres: number, time: number, carried: P3): P2 {
    let way: P3
    if (aim === 'ahead') {
      way = minus(further(shot.legs, metres + AHEAD), further(shot.legs, metres))
      // Climbing, one doesn't look at the ceiling.
      way[2] *= 0.6
    } else way = minus('id' in aim ? calmly(aim.id, time) : add(aim.at, carried), from)
    const flat = Math.hypot(way[0], way[1])
    return [flat > 1e-6 ? Math.atan2(way[0], way[1]) : 0, Math.atan2(way[2], flat)]
  }

  /** The leg the camera is on, and which part of its time has passed. */
  function legAt({ legs }: (typeof shots)[0], local: number): { leg: Leg | undefined; t: number } {
    const leg = legs.find((one) => local <= one.until + one.b.hold) ?? legs.at(-1)
    return { leg, t: leg ? clamp((local - leg.from) / (leg.until - leg.from)) : 0 }
  }

  /** Where the camera of a shot is at a second of the film. */
  function eyeAt(index: number, time: number): Eye {
    const shot = shots[index]!
    const local = clamp(time - shot.from, 0, shot.seconds)
    const carried: P3 = shot.follow
      ? minus(calmly(shot.follow, shot.from + local), calmly(shot.follow, shot.from))
      : [0, 0, 0]
    const { leg, t } = legAt(shot, local)
    return leg ? onLeg(shot, leg, t, time, carried) : still(shot, time, carried)
  }
  function still(shot: (typeof shots)[0], time: number, carried: P3): Eye {
    const [{ aim, fov, roll, ...key }] = shot.keys as [Key]
    const at = add(key.at, carried)
    const [yaw, pitch] = look(shot, aim === 'ahead' ? { id: 'house' } : aim, at, 0, time, carried)
    return { at, yaw, pitch, fov, roll }
  }
  function onLeg(shot: (typeof shots)[0], leg: Leg, t: number, time: number, carried: P3): Eye {
    const { a, b } = leg
    const metres = gone(leg, t)
    const at = add(along(leg, metres), carried)
    const [one, other] = [a.aim, b.aim].map((aim) => look(shot, aim, at, leg.begins + metres, time, carried)) as [
      P2,
      P2,
    ]
    // At a key it looks exactly at what the key says, and goes over to the next without a jerk.
    const k = leg.curve ? clamp(eased(leg.curve, t)) : smooth(t)
    const turn = leg.turn + wrapped(other[0] - one[0] - leg.turn)
    return {
      at,
      yaw: one[0] + turn * k,
      pitch: mix(one[1], other[1], k),
      fov: mix(a.fov, b.fov, k),
      roll: mix(a.roll, b.roll, k),
    }
  }
  for (const shot of shots) {
    for (const leg of shot.legs) {
      const time = shot.from + (leg.from + leg.until) / 2
      const carried: P3 = shot.follow ? minus(calmly(shot.follow, time), calmly(shot.follow, shot.from)) : [0, 0, 0]
      const metres = gone(leg, 0.5)
      const at = add(along(leg, metres), carried)
      const [one, other] = [leg.a.aim, leg.b.aim].map((aim) => look(shot, aim, at, leg.begins + metres, time, carried))
      leg.turn = wrapped(other![0] - one![0])
    }
  }

  /** The shot on view, the one before while it still shines through, and how black the picture is. */
  function viewAt(time: number): { shot: number; before?: { shot: number; left: number }; black: number } {
    const shot = Math.max(
      0,
      shots.findLastIndex((one) => one.from <= time + 1e-9),
    )
    const { from, enter } = shots[shot]!
    const next = shots[shot + 1]
    const part = enter.seconds ? clamp((time - from) / enter.seconds) : 1
    const half = (one: Shot | undefined) => (one?.enter.how === 'fade' ? one.enter.seconds / 2 : 0)
    const black = Math.max(
      half(shots[shot]) && 1 - (time - from) / half(shots[shot]),
      half(next) && 1 - (next!.from - time) / half(next),
      film.out && 1 - (end - time) / film.out,
    )
    return {
      shot,
      ...(enter.how === 'blend' && shot && part < 1 && { before: { shot: shot - 1, left: 1 - smooth(part) } }),
      black: clamp(black),
    }
  }

  /** How much the camera is indoors around a second (0 to 1), on which floors, and where the light of the room is. */
  function indoorsAt(index: number, time: number): { inside: number; light: P3; floors: Map<string, number> } {
    const floors = new Map<string, number>()
    let [inside, light]: [number, P3] = [0, [0, 0, 0]]
    for (let i = -4; i <= 4; i++) {
      const room = roomAround(house, eyeAt(index, time + (i / 4) * INDOORS).at)
      if (!room) continue
      inside += 1 / 9
      light = add(light, room.light)
      floors.set(room.floor, (floors.get(room.floor) ?? 0) + 1 / 9)
    }
    const count = Math.round(inside * 9) || 1
    return { inside, light: [light[0] / count, light[1] / count, light[2] / count], floors }
  }

  /** The words for a moment: of the key it is on the way to or staying at, else of the shot. */
  // A sentence goes with the way to its key, and stays long enough to be read.
  const sentences = shots.map(({ from, keys, legs }) => {
    const said: { from: number; until: number; say: string }[] = []
    const ways = [{ from: 0, until: 0, b: keys[0]! }, ...legs]
    for (const way of ways) {
      if (!way.b.say) continue
      const last = said.at(-1)
      const start = Math.max(from + way.from, last ? last.from + READING : 0)
      if (last) last.until = Math.min(last.until, start)
      said.push({ from: start, until: Math.max(from + way.until + way.b.hold, start + READING), say: way.b.say })
    }
    return said
  })
  function wordsAt(time: number): string | undefined {
    const { shot } = viewAt(time)
    return sentences[shot]!.findLast((one) => time >= one.from && time <= one.until)?.say ?? shots[shot]!.say
  }

  const sunny = channels.get(SCENE)?.has('hour') || channels.get(SCENE)?.has('month')
  const usual = house.scene.sun ?? { month: 6, hour: { day: 13, evening: 21.5, night: 24 }[house.scene.time] }

  return {
    house,
    film,
    seconds: Math.max(end, 0.1),
    shots: shots as readonly (Shot & { from: number; until: number; seconds: number; legs: readonly Leg[] })[],
    /** Things that change, with what of them does. */
    changing: channels as ReadonlyMap<string, ReadonlyMap<Property, readonly Channel[]>>,
    between,
    number,
    shifted,
    pivotOf,
    onWay,
    whereIs,
    eyeAt,
    viewAt,
    indoorsAt,
    roomAround: (point: P3) => roomAround(house, point),
    wordsAt,
    /** The sun, when it moves in this film. */
    sunAt: (time: number) =>
      sunny
        ? { month: number(SCENE, 'month', time, usual.month), hour: number(SCENE, 'hour', time, usual.hour) }
        : undefined,
  }
}
export type Rehearsal = ReturnType<typeof rehearse>

/** The seconds of a key: when the camera gets there, in the film. */
export function keyTimes({ shots }: Rehearsal): { shot: number; key: number; time: number }[] {
  return shots.flatMap(({ from, legs }, shot) => [
    { shot, key: 0, time: from },
    ...legs.map((leg, i) => ({ shot, key: i + 1, time: from + leg.until })),
  ])
}

/** Whether something hangs from the ceiling: its group begins at its upper end. */
export const hangs = (type: string): boolean => CATALOG[type]?.stands === 'ceiling'

/** The door outside a thing hangs on: a wreath swings away with it, also one of one's own. */
export function doorBehind(house: House, object: HouseObject): string | undefined {
  const [x, y] = object.position
  if (object.floor || !(CATALOG[object.type]?.stands === 'hung' || hangsOnOpenings(object))) return undefined
  for (const wall of house.floors.flatMap((one) => one.walls)) {
    const door = wall.openings.find(({ type: kind, at, width }) => {
      if (!wall.exterior || !['door', 'glassdoor'].includes(kind)) return false
      const [a, b] = wallPoint(wall, at)
      return Math.hypot(x - a, y - b) < Math.max(width, wall.thickness * 2) / 2
    })
    if (door) return door.id
  }
  return undefined
}

/** Whether everything in a film is still there: the house may have changed after it. */
export function fits(house: House, { shots, changes, ways }: Film): boolean {
  const ids = [
    ...changes.map((change) => change.id),
    ...ways.flatMap(({ motion }) => motion.tracks.map((track) => track.id)),
    ...shots.flatMap(({ keys, follow }) => [
      ...(follow ? [follow] : []),
      ...keys.flatMap(({ aim }) => (typeof aim === 'object' && 'id' in aim ? [aim.id] : [])),
    ]),
  ]
  return [...new Set(ids)].every((id) => id === SCENE || extentOf(house, id))
}
