/**
 * What is wrong with a film: where the camera goes through walls, is too fast, or doesn't see what it should show. What
 * needs only the camera's way is found by `followCamera`, for the way of any other camera too (`way-check.ts`).
 */
import { CATALOG, objectSize } from './catalog.js'
import { isCurved, outlineOf } from './doors.js'
import { expanded } from './expand.js'
import {
  type Aim,
  clamp,
  doorBehind,
  type Extent,
  extentOf,
  type Eye,
  minus,
  type Rehearsal,
  roomAround,
  SCENE,
} from './film.js'
import { find } from './find.js'
import { takesRoom } from './meant.js'
import { type Block, blocks, placed, restingPose, shapeOf } from './motion.js'
import { stairOpenings } from './place.js'
import { floorElevation, houseBounds, pointInPolygon, roomAt, wallDirection, wallLength, wallPoint } from './plan.js'
import { roofFootprint, roofHeight, ROOF_THICKNESS } from './roof.js'
import { isStairs } from './stairs.js'
import type { House, Part, Opening, P2, P3, Roof, Wall } from './schema.js'
import { timeOf } from './sun.js'
import { usuallyOpen } from './switch.js'

export interface Remark {
  kind:
    | 'wall'
    | 'window'
    | 'door'
    | 'ceiling'
    | 'roof'
    | 'ground'
    | 'thing'
    | 'fast'
    | 'turn'
    | 'jerk'
    | 'hidden'
    | 'unseen'
    | 'light'
  shot: number
  /** Seconds of the film. */
  from: number
  to: number
  /** What is gone through (door: one that is shut then), hides something or is hidden; for changes nobody sees, and for a sun
   * that never gets to the time of the house (light), the number of the entry. */
  id: string
  /** fast: metres, turn: degrees per second; door: how far it is open, from 0 to 1; light: the month. */
  amount: number
  /** What would be calm there. */
  calm: number
  at: P3
  /** Hidden: what is in front of it. */
  by?: string
}

/** What is paler than this is no longer in the way. */
export const FAINT = 0.35

const IN_THE_WAY: Remark['kind'][] = ['wall', 'window', 'door', 'ceiling', 'roof', 'ground', 'thing', 'hidden']

/** Whether a remark is about something in the way, not about taste: the camera goes through it, or it hides what is shown. */
export const inTheWay = ({ kind }: Pick<Remark, 'kind'>): boolean => IN_THE_WAY.includes(kind)
/** Metres per second that are still calm indoors; outdoors more, with every metre from the house. */
const PACE = 2
const PACE_BESIDE = 3.5
const PACE_PER_METRE = 0.8
/** The width of the picture should take at least so many seconds to go by. */
const ACROSS = 1.6
/** Between two looks at the film. */
const TICK = 0.05
/** A door that is less open than this is shut: the ones between rooms, which stand ajar, let a camera through. */
const SHUT = 0.25
/** Nearer than this one sees into a wall. */
const NEAR = 0.1
/** Hidden for less than this nobody minds. */
const GLIMPSE = 0.7
const DOORS = ['door', 'glassdoor', 'passage', 'garage']
const ASPECT = 16 / 9

const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const between = (a: P3, b: P3, k: number): P3 => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k) as P3

/** What is out of the way, and how far doors are open, at any second: as a film has it, or a host with a stage of its own. */
export interface Moments {
  /** Faded out, away from its place, or shrunk. */
  gone(id: string, time: number): boolean
  /** On a way of its own, not where the house has it. */
  carried(id: string, time: number): boolean
  /** Whether this door moves at some time: what hangs on it goes with it. */
  opens(door: string): boolean
  /** From 0 to 1; undefined: nobody has to be told when it is shut. */
  open(wall: Wall, opening: Opening, time: number): number | undefined
}

/** In a film doors open for the camera; of one that its author moves it is told when it is shut by then. */
const inFilm = ({ changing, number, between: valueAt, shifted, onWay }: Rehearsal): Moments => ({
  gone: (id, time) =>
    changing.has(id) &&
    (number(id, 'opacity', time, 1) < FAINT ||
      number(id, 'scale', time, 1) < 0.5 ||
      Math.hypot(...shifted(id, time)) > 0.3),
  carried: (id, time) => onWay(id, time) !== undefined,
  opens: (door) => Boolean(changing.get(door)?.has('open')),
  open: (wall, opening, time) => {
    const now = valueAt(opening.id, 'open', time)
    const usual = usuallyOpen(wall, opening)
    return now && mix(Number(now.a ?? usual), Number(now.b ?? usual), now.k)
  },
})

interface Hit {
  wall: Wall
  at: P3
  /** What it goes through there, and how high in it: 0 is its lower edge, 1 the upper one. */
  opening?: Opening
  level?: number
}

/** What can be in the way of a camera or a look, at any second. */
function solids(house: House, { gone, carried, opens }: Moments) {
  const elevations = house.floors.map((floor) => floorElevation(house, floor.id))
  const over = ([x, y]: P2) =>
    house.roofs.filter((roof) => {
      const [w, s, e, n] = roofFootprint(roof)
      return x > w && x < e && y > s && y < n
    })
  const walls = house.floors.flatMap((floor, i) =>
    floor.walls.map((wall) => ({
      wall,
      along: wallDirection(wall),
      length: wallLength(wall),
      low: elevations[i]!,
      high: elevations[i + 1] ?? elevations[i]! + floor.height,
      top: i === house.floors.length - 1,
    })),
  )
  const wells = house.floors.map((_, i) => stairOpenings(house, i))

  /** The wall between two points, or beside the way (`near`), and the opening it goes through. */
  function wallsHit(a: P3, b: P3, time: number, near: number): Hit[] {
    return walls.flatMap(({ wall, along: [dx, dy], length, low, high, top }) => {
      const local = (p: P3): P2 => {
        const [px, py] = [p[0] - wall.from[0], p[1] - wall.from[1]]
        return [px * dx + py * dy, py * dx - px * dy]
      }
      const [p, q] = [local(a), local(b)]
      const half = wall.thickness / 2 + near
      if ((p[1] > half && q[1] > half) || (p[1] < -half && q[1] < -half)) return []
      // The middle of the wall, or where the way comes nearest to it.
      const k = p[1] * q[1] < 0 ? p[1] / (p[1] - q[1]) : Math.abs(p[1]) < Math.abs(q[1]) ? 0 : 1
      const at = between(a, b, k)
      const s = p[0] + (q[0] - p[0]) * k
      const roof = wall.exterior || top ? over([at[0], at[1]]) : []
      const limit = roof.length && top ? Math.max(...roof.map((one) => roofHeight(one, at[0], at[1]))) : high
      if (s < -near || s > length + near || at[2] < low || at[2] > (wall.exterior ? limit : Math.min(limit, high)))
        return []
      if (gone(wall.id, time)) return []
      const opening = wall.openings.find(
        (o) =>
          Math.abs(s - o.at) < o.width / 2 - near / 2 &&
          at[2] > low + o.sill &&
          at[2] < low + o.sill + o.height - near / 2 &&
          (!isCurved(o) || pointInPolygon([s - o.at, at[2] - low - o.sill], outlineOf(o))),
      )
      if (!opening) return [{ wall, at }]
      return [{ wall, at, opening, level: (at[2] - low - opening.sill) / opening.height }]
    })
  }

  /** The floor or ceiling between two points: the room it belongs to. */
  function slabHit(a: P3, b: P3, time: number): string | undefined {
    for (const [i, floor] of house.floors.entries()) {
      const z = elevations[i]!
      if ((a[2] - z) * (b[2] - z) > 0) continue
      const at = between(a, b, (z - a[2]) / (b[2] - a[2] || 1))
      const point: P2 = [at[0], at[1]]
      const room = roomAt(floor, point)
      if (!room || wells[i]!.some((hole) => pointInPolygon(point, hole)) || gone(room.id, time)) continue
      return room.id
    }
    return undefined
  }

  function roofHit(a: P3, b: P3, time: number): Roof | undefined {
    return house.roofs.find((roof) => {
      const [w, s, e, n] = roofFootprint(roof)
      // Only the part of the way that is over or under it.
      let [from, to] = [0, 1]
      for (const [i, low, high] of [
        [0, w, e],
        [1, s, n],
      ] as const) {
        const step = b[i] - a[i]
        if (Math.abs(step) < 1e-9) {
          if (a[i] < low || a[i] > high) return false
          continue
        }
        const [p, q] = [(low - a[i]) / step, (high - a[i]) / step]
        from = Math.max(from, Math.min(p, q))
        to = Math.min(to, Math.max(p, q))
      }
      if (from >= to || gone(roof.id, time)) return false
      const above = (k: number) => {
        const p = between(a, b, k)
        return p[2] - roofHeight(roof, p[0], p[1]) - ROOF_THICKNESS / 2 > 0
      }
      const first = above(from)
      // It may go up one side and down the other.
      return [0.25, 0.5, 0.75, 1].some((k) => above(from + (to - from) * k) !== first)
    })
  }

  const things = house.objects.flatMap((object) => {
    const [size, entry] = [objectSize(object), CATALOG[object.type]]
    if (entry?.flat || isStairs(object.type) || Math.min(...size) < 0.04) return []
    const door = doorBehind(house, object)
    if (door && (opens(door) || find(house, door, 'opening')?.item.open)) return []
    const pose = restingPose(house, object)
    const held = placed(size, pose)
    // One flies through no crown, though one could carry a sofa beneath it.
    const crown = object.type === 'tree'
    const shape: ReturnType<typeof shapeOf> = crown
      ? [{ min: [-size[0] * 0.4, -size[1] * 0.4, size[2] * 0.35], max: [size[0] * 0.4, size[1] * 0.4, size[2] * 0.95] }]
      : shapeOf({ ...object, ...(object.parts && { parts: object.parts.flatMap(expanded).flatMap(inPieces) }) })
    const middle: P3 = [pose.at[0], pose.at[1], pose.z + size[2] / 2]
    return [
      {
        id: object.id,
        parts: blocks(shape, held),
        middle,
        radius: Math.hypot(...size) / 2,
        big: Math.min(size[2], Math.max(size[0], size[1])) > 0.8,
        solid: takesRoom(object),
      },
    ]
  })
  /**
   * The thing between two points. With `near` it is the way of a camera, which goes through what takes no room; without, a
   * look, which ends at whatever is large.
   */
  function thingHit(a: P3, b: P3, time: number, near: number, except: (id: string) => boolean = () => false) {
    const way = minus(b, a)
    const length = Math.hypot(...way)
    return things.find(({ id, parts, middle, radius, big, solid }) => {
      if (near ? !solid : !big) return false
      const k = length ? clamp(dot(minus(middle, a), way) / length ** 2) : 0
      if (Math.hypot(...minus(between(a, b, k), middle)) > radius + near) return false
      if (except(id) || gone(id, time) || carried(id, time)) return false
      // A pole hides nothing.
      return parts.some((part) => (near || part.half.filter((h) => h < 0.08).length < 2) && crosses(part, a, b, near))
    })?.id
  }
  return { wallsHit, slabHit, roofHit, thingHit }
}

/** A bent tube piece by piece: the box around all of it is mostly air. */
const inPieces = (part: Part): Part[] =>
  part.path?.slice(1).map((to, i) => ({ ...part, path: [part.path![i]!, to] })) ?? [part]

/** Whether a line goes through a box. */
function crosses({ middle, axes, half }: Block, a: P3, b: P3, near: number): boolean {
  let [low, high] = [0, 1]
  const [from, way] = [minus(a, middle), minus(b, a)]
  for (const [i, axis] of axes.entries()) {
    const [p, d, h] = [dot(from, axis), dot(way, axis), half[i]! + near]
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return false
      continue
    }
    const [t1, t2] = [(-h - p) / d, (h - p) / d]
    low = Math.max(low, Math.min(t1, t2))
    high = Math.min(high, Math.max(t1, t2))
  }
  return low <= high
}

/** The doors the camera goes through, and when. */
export function doorsOnTheWay(rehearsal: Rehearsal): { id: string; time: number }[] {
  const { wallsHit } = solids(rehearsal.house, inFilm(rehearsal))
  const found: { id: string; time: number }[] = []
  for (const [index, shot] of rehearsal.shots.entries()) {
    let last = rehearsal.eyeAt(index, shot.from).at
    for (let i = 1, count = ticksIn(shot.seconds); i <= count; i++) {
      const time = shot.from + (shot.seconds * i) / count
      const { at } = rehearsal.eyeAt(index, time)
      for (const { opening } of wallsHit(last, at, time, 0)) {
        if (opening && DOORS.includes(opening.type) && opening.type !== 'passage') found.push({ id: opening.id, time })
      }
      last = at
    }
  }
  return found
}

/** Where a point is in the picture, from -1 to 1; undefined behind the camera. */
export function inPicture({ at, yaw, pitch, fov }: Eye, point: P3): P2 | undefined {
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)]
  const way = minus(point, at)
  const deep = dot(way, [sy * cp, cy * cp, sp])
  if (deep <= 0.05) return undefined
  const tall = Math.tan((fov * Math.PI) / 360) * deep
  return [dot(way, [cy, -sy, 0]) / (tall * ASPECT), dot(way, [-sy * sp, -cy * sp, cp]) / tall]
}

/** Where a camera is and where it looks, as `Eye` has it. */
export type View = Omit<Eye, 'roll'>

const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const turned = (a: View, b: View) =>
  (Math.hypot(apart(a.yaw, b.yaw) * Math.cos((a.pitch + b.pitch) / 2), a.pitch - b.pitch) * 180) / Math.PI

/** Into how many steps of the same length a shot is cut for a look at it. */
export const ticksIn = (seconds: number): number => Math.max(1, Math.round(seconds / TICK))

/** Goes along with a camera, shot by shot, and collects in `found` what it goes through and where it is too fast or jerks. */
export function followCamera(house: House, moments: Moments) {
  const solid = solids(house, moments)
  const { wallsHit, slabHit, roofHit, thingHit } = solid
  const [w, s, e, n] = houseBounds(house)
  const deepest = Math.min(0, ...house.floors.map((floor) => floorElevation(house, floor.id)))
  const top = extentOf(house, 'house')?.size[2] ?? 0
  const found: Remark[] = []
  /** The same thing a moment later is the same remark. */
  const tell = (one: Omit<Remark, 'from' | 'to'>, time: number, pause = 0.4) => {
    const old = found.findLast((f) => f.kind === one.kind && f.shot === one.shot && f.id === one.id)
    if (!old || time - old.to > pause) return void found.push({ ...one, from: time, to: time })
    old.to = time
    // The worst of it: the highest speed, the door while it is least open.
    if (one.kind === 'door' ? one.amount < old.amount : one.amount > old.amount) Object.assign(old, one)
  }

  /** `eyes`: `ticksIn(seconds)` steps from the beginning of the shot to its end, both with a look of their own. */
  function follow(index: number, from: number, seconds: number, eyes: View[]): void {
    const count = eyes.length - 1
    const tick = seconds / count
    for (const [i, eye] of eyes.entries()) {
      const time = from + i * tick
      const last = eyes[i - 1] ?? eye
      const remark = { shot: index, amount: 0, calm: 0, at: eye.at }
      for (const { wall, opening, level = 0 } of wallsHit(last.at, eye.at, time, NEAR)) {
        if (!opening) tell({ ...remark, kind: 'wall', id: wall.id }, time)
        else if (opening.type === 'passage' || moments.gone(opening.id, time)) continue
        else if (!DOORS.includes(opening.type)) tell({ ...remark, kind: 'window', id: opening.id }, time)
        else {
          const open = moments.open(wall, opening, time)
          // A garage door goes up: below it the way is free.
          const enough = opening.type === 'garage' ? Math.max(SHUT, level) : SHUT
          if (open !== undefined && open < enough) tell({ ...remark, kind: 'door', id: opening.id, amount: open }, time)
        }
      }
      const room = slabHit(last.at, eye.at, time)
      if (room) tell({ ...remark, kind: 'ceiling', id: room }, time)
      const roof = i ? roofHit(last.at, eye.at, time) : undefined
      if (roof) tell({ ...remark, kind: 'roof', id: roof.id }, time)
      if (eye.at[2] < 0.1 && (eye.at[2] < deepest || !roomAround(house, eye.at)))
        tell({ ...remark, kind: 'ground', id: '' }, time)
      const thing = thingHit(last.at, eye.at, time, 0.06)
      if (thing) tell({ ...remark, kind: 'thing', id: thing }, time)

      // Over a few pictures, so that no rounding counts.
      const [before, after] = [eyes[Math.max(0, i - 2)]!, eyes[Math.min(count, i + 2)]!]
      const span = tick * (Math.min(count, i + 2) - Math.max(0, i - 2))
      const away = Math.hypot(
        Math.max(w - eye.at[0], 0, eye.at[0] - e),
        Math.max(s - eye.at[1], 0, eye.at[1] - n),
        Math.max(0, eye.at[2] - top),
      )
      const pace = roomAround(house, eye.at) ? PACE : PACE_BESIDE + PACE_PER_METRE * away
      const speed = Math.hypot(...minus(after.at, before.at)) / span
      if (speed > pace * 1.08) tell({ ...remark, kind: 'fast', id: '', amount: speed, calm: pace }, time, 1)
      const wide = (Math.atan(Math.tan((eye.fov * Math.PI) / 360) * ASPECT) * 360) / Math.PI
      const turning = turned(before, after) / span
      if (turning > (wide / ACROSS) * 1.08)
        tell({ ...remark, kind: 'turn', id: '', amount: turning, calm: wide / ACROSS }, time, 1)
      // A stop, a start or a corner from one picture to the next.
      if (i >= 2 && i <= count - 2) {
        const [a, b] = [minus(eye.at, before.at), minus(after.at, eye.at)]
        const jump = Math.hypot(...minus(b, a)) / (2 * tick)
        const twist = Math.abs(turned(eye, after) - turned(before, eye)) / (2 * tick)
        if (jump > Math.max(0.7, pace * 0.3)) tell({ ...remark, kind: 'jerk', id: '', amount: jump, calm: 0 }, time)
        else if (twist > wide / ACROSS / 2) tell({ ...remark, kind: 'jerk', id: 'turn', amount: twist, calm: 0 }, time)
      }
    }
  }
  return { ...solid, found, tell, follow }
}

export function checkFilm(rehearsal: Rehearsal): Remark[] {
  const { house, shots } = rehearsal
  const moments = inFilm(rehearsal)
  const { gone } = moments
  const { wallsHit, slabHit, roofHit, thingHit, found, tell, follow } = followCamera(house, moments)
  const extents = new Map<string, Extent | undefined>()
  const extent = (id: string) => {
    if (!extents.has(id)) extents.set(id, extentOf(house, id))
    return extents.get(id)
  }

  /** What is in front of a point, seen from the camera. */
  function blocker(from: P3, to: P3, time: number, target: string | undefined): string | undefined {
    const wall = wallsHit(from, to, time, 0).find(({ wall, opening }) => {
      if (wall.id === target || wall.openings.some((o) => o.id === target)) return false
      if (!opening) return true
      // Glass one looks through; a shut door not.
      if (opening.type !== 'door' && opening.type !== 'garage') return false
      const open = rehearsal.between(opening.id, 'open', time)
      const now = open ? (open.k < 0.5 ? open.a : open.b) : null
      return (now ?? (opening.open === undefined ? !wall.exterior : opening.open)) === false || now === 0
    })
    if (wall) return wall.opening?.id ?? wall.wall.id
    const room = slabHit(from, to, time)
    if (room && room !== target) return room
    const roof = roofHit(from, to, time)
    if (roof && roof.id !== target && !roof.items.some((item) => item.id === target)) return roof.id
    return thingHit(from, to, time, 0, (id) => id === target || near(id, target))
  }
  /** What stands on, in or right beside a thing doesn't hide it. */
  const near = (id: string, target: string | undefined) => {
    const [a, b] = [extent(id), target === undefined ? undefined : extent(target)]
    return Boolean(
      a && b && [0, 1].every((i) => Math.abs(a.middle[i]! - b.middle[i]!) < (a.size[i]! + b.size[i]!) / 2 + 0.05),
    )
  }
  /** Some of it can be seen: its middle, or a point towards one of its ends. */
  function hiddenBy(eye: P3, id: string, time: number): string | undefined {
    const at = rehearsal.whereIs(id, time)
    const { size } = extent(id) ?? { size: [0, 0, 0] as P3 }
    let first: string | undefined
    for (const [x, y, z] of [
      [0, 0, 0],
      [0.38, 0.38, 0.38],
      [-0.38, -0.38, 0.38],
      [0.38, -0.38, 0],
      [-0.38, 0.38, 0],
    ] as const) {
      const by = blocker(eye, [at[0] + size[0] * x, at[1] + size[1] * y, at[2] + size[2] * z], time, id)
      if (!by) return undefined
      first ??= by
    }
    return first
  }
  /** Rooms, floors and the whole house are looked at also when a wall is between. */
  const single = (aim: Aim | undefined): string | undefined => {
    if (!aim || aim === 'ahead' || !('id' in aim)) return undefined
    const id = aim.id
    const whole = [house.floors, house.scene.zones, house.floors.flatMap((floor) => floor.rooms)].some((list) =>
      list.some((one) => one.id === id),
    )
    return whole || id === 'house' || id === SCENE ? undefined : id
  }

  for (const [index, shot] of shots.entries()) {
    const count = ticksIn(shot.seconds)
    const eyes = Array.from({ length: count + 1 }, (_, i) =>
      rehearsal.eyeAt(index, shot.from + (i / count) * shot.seconds),
    )
    follow(index, shot.from, shot.seconds, eyes)

    // What the camera looks at.
    for (let time = shot.from; time <= shot.until; time += 0.2) {
      const local = time - shot.from
      const leg = shot.legs.find((one) => local <= one.until + one.b.hold)
      const part = leg ? clamp((local - leg.from) / (leg.until - leg.from)) : 0
      const [a, b] = leg ? [single(leg.a.aim), single(leg.b.aim)] : [single(shot.keys[0]!.aim), undefined]
      const id = a === b || part < 0.3 ? a : part > 0.7 ? b : undefined
      if (!id || gone(id, time)) continue
      const eye = rehearsal.eyeAt(index, time)
      const by = hiddenBy(eye.at, id, time)
      if (by) tell({ kind: 'hidden', shot: index, id, amount: 0, calm: 0, at: eye.at, by }, time)
    }
  }

  // Changes nobody sees.
  const entries = new Map<number, { ids: Set<string>; seen: boolean; from: number; to: number }>()
  for (const { id, steps, from, entry } of rehearsal.film.changes) {
    if (entry < 0 || id === SCENE) continue
    let time = from
    for (const [i, step] of steps.entries()) {
      if (i) {
        const known = entries.get(entry) ?? { ids: new Set(), seen: false, from: time, to: time }
        entries.set(entry, known)
        known.ids.add(id)
        known.to = Math.max(known.to, time + step.seconds)
        for (const k of known.seen ? [] : [0.15, 0.5, 0.85]) {
          const at = time + step.seconds * k
          if (at > rehearsal.seconds) continue
          const eye = rehearsal.eyeAt(rehearsal.viewAt(at).shot, at)
          const spot = inPicture(eye, rehearsal.whereIs(id, at))
          known.seen ||= Boolean(spot && Math.max(...spot.map(Math.abs)) < 1.05 && !hiddenBy(eye.at, id, at))
          // A lamp is seen by its light, too.
          const [here, there] = [eye.at, rehearsal.whereIs(id, at)].map((point) => roomAround(house, point))
          known.seen ||= 'on' in step.values && here !== undefined && String(here.light) === String(there?.light)
        }
        time += step.seconds
      }
      time += step.hold
    }
  }
  for (const [entry, { ids, seen, from, to }] of entries) {
    if (seen) continue
    const { shot } = rehearsal.viewAt(from)
    const [first] = ids
    const by = ids.size > 1 ? `${first} and ${ids.size - 1} more` : first!
    found.push({ kind: 'unseen', shot, from, to, id: String(entry), amount: 0, calm: 0, at: [0, 0, 0], by })
  }
  const sun = rehearsal.film.changes.find(
    ({ id, steps }) => id === SCENE && steps.some(({ values }) => 'hour' in values || 'month' in values),
  )
  if (sun && house.scene.time !== 'day') {
    const { seconds } = rehearsal
    const moments = Array.from({ length: Math.ceil(seconds * 4) + 1 }, (_, i) => Math.min(i / 4, seconds))
    if (moments.every((time) => timeOf(rehearsal.sunAt(time)!) === 'day')) {
      const { shot } = rehearsal.viewAt(sun.from)
      const id = String(sun.entry)
      const { month } = rehearsal.sunAt(seconds)!
      found.push({ kind: 'light', shot, from: 0, to: seconds, id, amount: month, calm: 0, at: [0, 0, 0] })
    }
  }
  return found.filter((one) => one.kind !== 'hidden' || one.to - one.from >= GLIMPSE).sort((a, b) => a.from - b.from)
}

/** Where to go through a wall instead: the middle of its nearest door, and which way that leads. */
export function doorNear(house: House, wall: string, [x, y]: P3): { id: string; at: P3 } | undefined {
  for (const floor of house.floors) {
    const one = floor.walls.find((each) => each.id === wall)
    const doors = one?.openings.filter((o) => DOORS.includes(o.type) && o.sill < 0.3) ?? []
    const far = (o: Opening) => Math.hypot(wallPoint(one!, o.at)[0] - x, wallPoint(one!, o.at)[1] - y)
    const [best] = doors.sort((a, b) => far(a) - far(b))
    if (best)
      return {
        id: best.id,
        at: [...wallPoint(one!, best.at), floorElevation(house, floor.id) + Math.min(1.5, best.height * 0.7)],
      }
  }
  return undefined
}
