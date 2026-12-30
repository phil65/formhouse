/**
 * Parts that stand for several: a wheel, a ring, copies in a row, around an axis or along a line. In the file they are one
 * part. What measures, checks or draws them goes through `expanded`, which makes them of the plain shapes.
 */
import { bentLine, curved, distinct } from './curve.js'
import type { Cut, Joint, P2, P3, Part, Repeat } from './schema.js'

/** Copies of one part, and of all its repeats together. */
export const MOST_COPIES = 2000

/** How something is turned, as the rows of a matrix, and where its origin goes. */
export interface Pose {
  turn: [P3, P3, P3]
  at: P3
}

const exact = (n: number) => Math.round(n * 1e7) / 1e7 + 0
const radians = (degrees: number) => (degrees * Math.PI) / 180
const times = ([x, y, z]: P3, v: P3) => x * v[0] + y * v[1] + z * v[2]
const column = ({ turn }: Pose, i: 0 | 1 | 2): P3 => [turn[0][i], turn[1][i], turn[2][i]]
export const placed = ({ turn, at }: Pose, point: P3): P3 => at.map((v, i) => v + times(turn[i]!, point)) as P3
const STILL: Pose = { turn: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at: [0, 0, 0] } // prettier-ignore

type Placed = Pick<Part, 'at' | 'rotate'>
function poseOf({ at = [0, 0, 0], rotate = 0 }: Placed): Pose {
  const [a, b, c] = (typeof rotate === 'number' ? [0, 0, rotate] : rotate).map(radians) as P3
  const [sa, ca, sb, cb, sc, cc] = [a, b, c].flatMap((n) => [Math.sin(n), Math.cos(n)]) as [
    number,
    number,
    ...P3,
    number,
  ]
  return {
    turn: [
      [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa],
      [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa],
      [-sb, cb * sa, cb * ca],
    ],
    at,
  }
}

/** How the second one is turned and where it is, seen from the first; right angles are exactly that. */
export function seenFrom(from: Placed, other: Placed): Pose {
  const { turn, at } = poseOf(from)
  const back: Pose = { turn: [0, 1, 2].map((i) => column({ turn, at }, i as 0 | 1 | 2)) as Pose['turn'], at: [0, 0, 0] }
  const there = within({ ...back, at: placed(back, at.map((v) => -v) as P3) }, poseOf(other))
  const neat = (v: number) => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) + 0 : v)
  return { turn: there.turn.map((row) => row.map(neat)) as Pose['turn'], at: there.at.map(exact) as P3 }
}

/** Turned around a line through the origin. */
function aroundAxis([x, y, z]: P3, degrees: number): Pose['turn'] {
  const [s, c] = [Math.sin(radians(degrees)), Math.cos(radians(degrees))]
  const k = 1 - c
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ]
}

/** The second one, seen from the frame of the first. */
const within = (outer: Pose, inner: Pose): Pose => ({
  turn: outer.turn.map((row) => [0, 1, 2].map((i) => times(row, column(inner, i as 0 | 1 | 2)))) as Pose['turn'],
  at: placed(outer, inner.at),
})

/** The degrees around x, then y, then z that turn so. */
function rotateOf({ turn: [[r00, r01], [r10, r11], [r20, r21, r22]] }: Pose): P3 {
  // Tipped by a right angle, x and z are the same turn.
  const angles =
    Math.abs(r20) > 1 - 1e-12
      ? [Math.atan2(-r20 * r01, r11), Math.asin(Math.sign(-r20)), 0]
      : [Math.atan2(r21, r22), Math.asin(-r20), Math.atan2(r10, r00)]
  return angles.map((angle) => exact((angle * 180) / Math.PI)) as P3
}

/** A part, or a cut, where this puts it. */
function put<T extends Part | Cut>(part: T, pose: Pose): T {
  const there = within(pose, poseOf(part))
  const [x, y, z] = rotateOf(there)
  const { rotate: _, ...rest } = part
  return {
    ...(rest as T),
    at: there.at.map(exact) as P3,
    ...((x || y || z) && { rotate: x || y ? [x, y, z] : z }),
    ...('cut' in part && part.cut && { cut: part.cut.flatMap((cut) => cutSingles(cut).map((one) => put(one, pose))) }),
  }
}

const AXES: Record<'x' | 'y' | 'z', P3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }
const axisOf = (around: 'x' | 'y' | 'z' | P3): P3 => {
  const axis = typeof around === 'string' ? AXES[around] : around
  const length = Math.hypot(...axis) || 1
  return axis.map((v) => v / length) as P3
}

/** How to turn things about a point: by these degrees, or so that what is up points to another one. */
export type Turn = { about: P3 } & ({ rotate: number | P3 } | { toward: P3 })

/** How a `group()` transforms its parts: mirror, then turn about a pivot, then shift. */
export interface GroupTransform {
  mirror?: 'x' | 'y' | 'xy'
  about?: P3
  rotate?: number | P3
  toward?: P3
  at?: P3
}

/**
 * Turns a joint by a rotation matrix about `about`, or returns an error when a hinge axis no longer lies along x, y or z.
 */
function turnJoint(joint: Joint, pose: Pose, partName: string): Joint | string {
  const { turn } = pose
  const dir = (v: P3) => placed({ turn, at: [0, 0, 0] }, v).map(exact) as P3
  if (joint.by) return { ...joint, by: dir(joint.by) }
  if (!joint.at) return joint
  const at = placed(pose, joint.at).map(exact) as P3
  const v = dir(AXES[joint.axis ?? 'z'])
  const axes = ['x', 'y', 'z'] as const
  const main = v.findIndex((c) => Math.abs(c) > 1 - 1e-6)
  if (main < 0)
    return `"${partName}" has a hinge whose axis would no longer lie along x, y or z; turn by right angles or add the joint afterwards`
  const axis = axes[main]!
  const sign = Math.sign(v[main]!)
  return {
    ...joint,
    at,
    ...(axis === 'z' ? { axis: undefined } : { axis }),
    ...(joint.turn !== undefined && { turn: exact(joint.turn * sign) }),
  }
}

/** Rotation matrix and translation of turning about `about`. */
export function turnPose(by: Turn): Pose {
  const { about } = by
  const { turn } = 'rotate' in by ? poseOf({ rotate: by.rotate }) : { turn: upTo(minus(by.toward, about)) }
  const off = placed({ turn, at: [0, 0, 0] }, about)
  return { turn, at: minus(about, off) }
}

/**
 * Applies a group's `mirror`, `rotate`/`toward` (about `about`), and `at` to one part, returning the resulting plain parts
 * or an error message.
 */
export function transformPart(part: Part, op: GroupTransform): Part[] | string {
  const label = part.name ?? part.shape
  let list: Part[] = [part]
  if (op.mirror) {
    if (part.joint)
      return `"${label}" has a joint and can't be mirrored in a group: write both sides with joints of their own`
    const xs = [1, ...(op.mirror.includes('x') ? [-1] : [])]
    const ys = [1, ...(op.mirror.includes('y') ? [-1] : [])]
    list = xs.flatMap((mx) =>
      ys.flatMap((my) => {
        if (mx > 0 && my > 0) return [part]
        const base = part.repeat || part.mirror || part.shape === 'ring' ? singles(part) : [part]
        return base.map((one) => mirrored(one, mx, my))
      }),
    )
  }
  if (op.rotate !== undefined || op.toward !== undefined) {
    const about = op.about ?? ([0, 0, 0] as P3)
    const by: Turn = op.toward ? { about, toward: op.toward } : { about, rotate: op.rotate! }
    const pose = turnPose(by)
    const next: Part[] = []
    for (const one of list) {
      let joint: Joint | undefined
      if (one.joint) {
        const moved = turnJoint(one.joint, pose, label)
        if (typeof moved === 'string') return moved
        joint = moved
      }
      const { joint: _, ...plain } = one
      const turned = turnedAbout(plain, by)
      if (!turned) return `"${label}" repeats along a path; turn its path instead`
      for (const item of turned) {
        const cleanJoint =
          joint && (Object.fromEntries(Object.entries(joint).filter(([, v]) => v !== undefined)) as Joint)
        next.push(cleanJoint ? { ...item, joint: cleanJoint } : item)
      }
    }
    list = next
  }
  if (op.at && op.at.some(Boolean)) {
    const by = op.at
    const next: Part[] = []
    for (const one of list) {
      const m = one.mirror ?? ''
      const brokenMirror = (m.includes('x') && by[0] !== 0) || (m.includes('y') && by[1] !== 0)
      const expanded = brokenMirror ? singles(one) : [one]
      for (const item of expanded) {
        const moved = shifted(item, by)
        const { joint } = moved
        if (joint?.at) {
          const at = joint.at.map((v, i) => exact(v + by[i]!)) as P3
          next.push({ ...moved, joint: { ...joint, at } })
        } else {
          next.push(moved)
        }
      }
    }
    list = next
  }
  return list
}

/**
 * A part turned as a whole, with its cuts and copies; undefined for copies along a line, which always stand upright. It
 * becomes several where `mirror` can't say any more where the other ones are.
 */
export function turnedAbout(part: Part, by: Turn): Part[] | undefined {
  const { about } = by
  const { turn } = 'rotate' in by ? poseOf({ rotate: by.rotate }) : { turn: upTo(minus(by.toward, about)) }
  const off = placed({ turn, at: [0, 0, 0] }, about)
  const pose: Pose = { turn, at: minus(about, off) }
  const { repeat, mirror = '', ...one } = part
  const steps = repeat ? listOf(repeat) : []
  if (steps.some(({ path }) => path)) return undefined
  const across = [mirror.includes('x') ? [0] : [], mirror.includes('y') ? [1] : []].flat()
  // Turned within the plane of a mirror, both sides still are what they were.
  const kept = across.every(
    (i) =>
      Math.abs(pose.at[i]!) < 1e-9 &&
      [0, 1, 2].every((k) => k === i || Math.abs(turn[i]![k]!) + Math.abs(turn[k]![i]!) < 1e-9),
  )
  if (!kept) return singles(part).flatMap((single) => turnedAbout(single, by)!)
  const { cut: ownCut, ...base } = one
  const movedCut = ownCut?.flatMap(
    (cut) =>
      (turnedAbout(cut as unknown as Part, by) as unknown as Cut[] | undefined) ??
      cutSingles(cut).flatMap((single) => turnedAbout(single as unknown as Part, by) as unknown as Cut[]),
  )
  const there: Part = {
    ...put(base as Part, pose),
    ...(movedCut && { cut: movedCut }),
    ...(mirror && { mirror: part.mirror }),
  }
  if (!repeat) return [there]
  const way = (v: P3) => placed({ turn, at: [0, 0, 0] }, v).map(exact) as P3
  const spot = (v: P3) => placed(pose, v).map(exact) as P3
  const again = steps.map(({ step, to, around, center = [0, 0, 0], upright, ...rest }): Repeat => ({
    ...rest,
    ...(step && { step: way(step) }),
    ...(to && { to: spot(to) }),
    ...(around && { around: way(axisOf(around)), center: spot(center) }),
    ...(upright && { upright: spot(upright) }),
  }))
  return [{ ...there, repeat: Array.isArray(repeat) ? again : again[0]! }]
}
const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
/** The shortest way to turn so that up points there. */
function upTo(way: P3): Pose['turn'] {
  const [x, y, z] = axisOf(way)
  const flat = Math.hypot(x, y)
  // Straight down: over the front.
  if (flat < 1e-9) return z < 0 ? aroundAxis([1, 0, 0], 180) : STILL.turn
  return aroundAxis([-y / flat, x / flat, 0], (Math.atan2(flat, z) * 180) / Math.PI)
}

// ---------------------------------------------------------------- copies

const listOf = (repeat: Repeat | Repeat[]) => (Array.isArray(repeat) ? repeat : [repeat])

const lengthsOf = (line: P3[]) => {
  let way = 0
  return line.map((p, i) => (way += i ? Math.hypot(...p.map((v, k) => v - line[i - 1]![k]!)) : 0))
}
const pathOf = ({ path = [], closed = false, sharp, bend }: Repeat): P3[] => {
  const line = lineOf({ path, closed, sharp, bend })
  return closed && line.length > 2 ? [...line, line[0]!] : line
}

/** How many that makes, the first one included. */
export function copiesOf(repeat: Repeat | Repeat[] | undefined): number {
  return repeat ? listOf(repeat).reduce((all, one) => all * countOf(one), 1) : 1
}
function countOf({ count, every, ...repeat }: Repeat): number {
  if (count !== undefined || !every) return count ?? 1
  const gaps = Math.max(1, Math.round(lengthsOf(pathOf(repeat)).at(-1)! / every))
  return repeat.closed ? gaps : gaps + 1
}

function posesOf(repeat: Repeat, part: Part): Pose[] {
  const count = Math.min(MOST_COPIES, countOf(repeat))
  if (repeat.path) return along(pathOf(repeat), count, repeat.closed ?? false)
  const by = stepOf(repeat, part)
  return Array.from({ length: count }, (_, i): Pose => {
    const { turn, at } = roundTo(repeat, count, i)
    return { turn, at: at.map((v, k) => v + by[k]! * i) as P3 }
  })
}
/** Where this copy is turned to, before it goes any step. */
function roundTo({ around, center = [0, 0, 0], angle = 360, upright }: Repeat, count: number, i: number): Pose {
  if (!around) return STILL
  // All the way round, the last one is not on the first.
  const each = angle / (Math.abs(angle) >= 360 ? count : Math.max(1, count - 1))
  const turned: Pose = { turn: aroundAxis(axisOf(around), each * i), at: [0, 0, 0] }
  // What stays upright only goes where the point goes that it hangs from.
  const from = upright ? minus(upright, center) : (center.map((v) => -v) as P3)
  const there = placed(turned, from)
  const at = there.map((v, k) => v + (upright ? -from[k]! : center[k]!)) as P3
  return { turn: upright ? STILL.turn : turned.turn, at }
}
/** From one copy to the next: what is given, or what brings the last one to its place. */
function stepOf(repeat: Repeat, { at = [0, 0, 0] }: Part): P3 {
  if (!repeat.to) return repeat.step ?? [0, 0, 0]
  const last = Math.max(1, countOf(repeat) - 1)
  return minus(repeat.to, placed(roundTo(repeat, last + 1, last), at)).map((v) => v / last) as P3
}

/** Evenly along a line: x goes along with it, y to its left, and all stand upright. */
function along(line: P3[], count: number, closed: boolean): Pose[] {
  const lengths = lengthsOf(line)
  const whole = lengths.at(-1) ?? 0
  let piece = 1
  return Array.from({ length: count }, (_, n) => {
    const way = count === 1 ? 0 : (whole * n) / (closed ? count : count - 1)
    while (piece < line.length - 1 && lengths[piece]! < way) piece++
    const [from, to] = [line[piece - 1]!, line[piece] ?? line[piece - 1]!]
    const share = (way - lengths[piece - 1]!) / (lengths[piece]! - lengths[piece - 1]! || 1)
    const at = from.map((v, i) => v + (to[i]! - v) * share) as P3
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    return poseOf({ at, rotate: dx || dy ? (Math.atan2(dy, dx) * 180) / Math.PI : 0 })
  })
}

/** Its copies as parts of their own, with the same name; still with `mirror`, which goes for each of them. */
export function repeated(part: Part): Part[] {
  const { repeat, ...one } = part
  if (!repeat) return [part]
  let all: Part[] = [one]
  for (const step of listOf(repeat)) {
    // Whoever didn't check a file before gets no more either.
    const poses = posesOf(step, one).slice(0, Math.ceil(MOST_COPIES / all.length))
    all = poses.flatMap((pose) =>
      pose.turn === STILL.turn && !pose.at.some(Boolean) ? all : all.map((p) => put(p, pose)),
    )
  }
  return all.slice(0, MOST_COPIES)
}

/** How many copies a cut makes (with `repeat` and `mirror`), the first one included. */
export function cutCopiesOf({ repeat, mirror }: Pick<Cut, 'repeat' | 'mirror'>): number {
  const sides = mirror === 'xy' ? 4 : mirror ? 2 : 1
  return copiesOf(repeat) * sides
}

/** A cut expanded into plain cuts without `repeat` or `mirror`. */
export function cutSingles(cut: Cut): Cut[] {
  if (!cut.repeat && !cut.mirror) return [cut]
  return singles(cut as unknown as Part) as unknown as Cut[]
}

/** Its copies, and the mirrored ones too, as parts of their own. */
export function singles(part: Part): Part[] {
  // Of an open ring only the line that it is can be mirrored.
  const whole = part.mirror && part.shape === 'ring' ? expanded(part) : repeated(part)
  const all = whole.flatMap(({ mirror = '', ...one }) =>
    [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
      [1, ...(mirror.includes('y') ? [-1] : [])].map((my) => mirrored(one, mx, my)),
    ),
  )
  // Its mass is that of all of them.
  const { mass } = part
  return mass === undefined || all.length === 1 ? all : all.map((one) => ({ ...one, mass: mass / all.length }))
}
export const turnsOf = (rotate: Part['rotate'] = 0): P3 => (typeof rotate === 'number' ? [0, 0, rotate] : rotate)

/** What a mirrored copy is as a part of its own, as `buildObject` draws it. */
function mirrored(part: Part, mx: number, my: number): Part {
  if (mx > 0 && my > 0) return part
  const { path, outline, holes, sections, flat, cut, profile, lines, points } = part
  const [x, y, z] = part.at ?? [0, 0, 0]
  const [rx, ry, rz] = turnsOf(part.rotate)
  // An outline that stands is as thick to the front as to the back.
  const [other, slopes] = [mx * my < 0, part.shape === 'roof' && part.form === 'shed']
  const back =
    slopes && (part.ridge === 'y' || (!part.ridge && (part.size?.[1] ?? 0) > (part.size?.[0] ?? 0)) ? mx : my) < 0
  const corners = (list: P2[]) => list.map(([a, b]): P2 => [a * mx, flat ? b * my : b])
  return {
    ...part,
    at: [x * mx, y * my, z],
    rotate: [rx * my, ry * mx, rz * mx * my + (back ? 180 : 0)],
    ...(path && { path: path.map(([a, b, c]): P3 => [a * mx, b * my, c]) }),
    ...(part.shape === 'tube' && profile && other && { profile: profile.map(([a, b]): P2 => [1 - a, b]) }),
    ...(lines && {
      // Mirrored, what was its front is its back: the last line first, so that its folds go the other way too.
      lines: (other ? lines.toReversed() : lines).map((one) => one.map(([a, b, c]): P3 => [a * mx, b * my, c])),
    }),
    ...(outline && { outline: corners(outline) }),
    ...(holes && { holes: holes.map(corners) }),
    ...(sections && { sections: sections.map(([up = 0, w = 0, d = 0, a = 0, b = 0]) => [up, w, d, a * mx, b * my]) }),
    ...(points && { points: points.map(([a, b, c]): P3 => [a * mx, b * my, c]) }),
    ...(cut && {
      cut: cut.flatMap((one) =>
        cutSingles(one).map((single) => mirrored(single as unknown as Part, mx, my) as unknown as Cut),
      ),
    }),
  }
}

/** The place of a part and of its copies, moved by this. */
export function shifted(part: Part, by: P3): Part {
  const add = (at: P3 = [0, 0, 0]) => at.map((v, i) => exact(v + by[i]!)) as P3
  const shiftCut = (cut: Cut): Cut[] => {
    const m = cut.mirror ?? ''
    if ((m.includes('x') && by[0] !== 0) || (m.includes('y') && by[1] !== 0)) return cutSingles(cut).flatMap(shiftCut)
    return [shifted(cut as unknown as Part, by) as unknown as Cut]
  }
  const here = (one: Part): Part => ({
    ...one,
    at: add(one.at),
    ...(one.cut && { cut: one.cut.flatMap(shiftCut) }),
  })
  if (!part.repeat) return here(part)
  const steps = listOf(part.repeat)
  // The outermost comes last. Copies along a line go where it goes: what is inside of that stays as it is, and so does
  // the way from the part to where the last one of them goes.
  const line = steps.findLastIndex(({ path }) => path)
  const repeat = steps.map((step, i): Repeat => {
    if (i < line) return step
    if (step.path) return { ...step, path: step.path.map((p) => add(p)) }
    return {
      ...step,
      ...(step.to && line < 0 && { to: add(step.to) }),
      ...(step.around && { center: add(step.center) }),
      ...(step.upright && { upright: add(step.upright) }),
    }
  })
  return { ...(line < 0 ? here(part) : part), repeat: Array.isArray(part.repeat) ? repeat : repeat[0]! }
}

// ---------------------------------------------------------------- lines

/** The points a tube goes through as it is drawn; of a closed one without the first again at the end. */
export function lineOf({
  path = [],
  closed = false,
  sharp,
  bend,
}: Pick<Part, 'path' | 'closed' | 'sharp' | 'bend'>): P3[] {
  const given = distinct(path) as P3[]
  // It closes by itself: its first point once more at the end would be a corner that goes nowhere.
  if (closed && bend !== undefined && given.length > 1 && !Math.hypot(...minus(given[0]!, given.at(-1)!))) given.pop()
  if (bend !== undefined) return bentLine(given, closed, bend) as P3[]
  return given.length < 3 || sharp ? given : (curved(given, closed, 160) as P3[])
}

/** The line of a tube, its width and height, and which share of them it has at each point. */
export function tubeOf(part: Part): { line: P3[]; size: P2; shares: number[] } {
  const { path = [], widths, closed = false, sharp, bend, top = 1 } = part
  const thick = part.thick ?? (widths ? Math.max(...widths) : 0.02)
  const size: P2 = Array.isArray(thick) ? thick : [thick, thick]
  if (!widths) {
    const line = lineOf(part)
    return { line, size, shares: line.map((_, i) => 1 + (top - 1) * (i / Math.max(1, line.length - 1))) }
  }
  const wide = path.map((p, i) => [...p, widths[i] ?? widths.at(-1)!])
  const given = wide.filter(
    (p, i) => !i || Math.hypot(...minus(p as unknown as P3, wide[i - 1] as unknown as P3)) > 1e-4,
  )
  let points: number[][]
  if (bend === undefined && !sharp && given.length > 2) points = curved(given, closed, 160)
  else {
    // Along straight pieces it changes evenly.
    const line = lineOf(part)
    const [ends, lengths] = [lengthsOf(given.map(([x, y, z]): P3 => [x!, y!, z!])), lengthsOf(line)]
    const [all, drawn] = [ends.at(-1) || 1, lengths.at(-1) || 1]
    points = line.map((p, i) => {
      const way = (lengths[i]! / drawn) * all
      const n = Math.max(
        1,
        ends.findIndex((end) => end >= way - 1e-9),
      )
      const [a, b] = [given[n - 1]![3]!, given[n]?.[3] ?? given[n - 1]![3]!]
      return [...p, a + (b - a) * ((way - ends[n - 1]!) / ((ends[n] ?? way) - ends[n - 1]! || 1))]
    })
  }
  return {
    line: points.map(([x, y, z]) => [x!, y!, z!]),
    size,
    shares: points.map(([, , , width]) => Math.max(0.001, width!) / size[0]),
  }
}

/** Which way a tube goes where it begins and where it ends: a bend is drawn in short straight pieces, its ends are cut as the bend itself goes. */
export function endWays({ path = [], bend }: Part, line: P3[]): [P3, P3] {
  const bent = bend === undefined ? [] : (distinct(path) as P3[])
  const given = bent.length > 1 ? bent : line
  return [axisOf(minus(given[1]!, given[0]!)), axisOf(minus(given.at(-1)!, given.at(-2)!))]
}

/** Flatter than this (30 degrees) nothing stands on its end: the cut would be more than twice as long as the tube is thick. */
const STEEP = 0.5
/** An end of a tube that is cut level: the last point of its line, or the first, and the way it comes down there. */
export interface Foot {
  isFirst: boolean
  at: P3
  way: P3
}

/** Where a tube stands on the floor, or on whatever is there. */
export function feetOf(part: Part, line = lineOf(part)): Foot[] {
  if (part.shape !== 'tube' || !part.foot || part.closed || line.length < 2) return []
  const [first, last] = endWays(part, line)
  const ends = [
    { isFirst: true, at: line[0]!, way: minus([0, 0, 0], first) },
    { isFirst: false, at: line.at(-1)!, way: last },
  ]
  return ends.filter(({ way }) => way[2] <= -STEEP)
}

/** The rings of a skin, one for each point of its line: at a foot the last one goes on down to its level, none is below. */
export function standing(rings: P3[][], line: P3[], feet: Foot[]): P3[][] {
  const all = [...rings]
  const last = all.length - 1
  // Another foot at the other end is not this one's.
  const most = feet.length > 1 ? last - 1 : last
  for (const { isFirst, at, way } of feet) {
    const slid = (q: P3): P3 => {
      const by = (at[2] - q[2]) / way[2]
      return [q[0] + way[0] * by, q[1] + way[1] * by, at[2]]
    }
    // From the foot up as far as it reaches: what comes by here again later is not cut.
    for (let up = 0; up <= most; up++) {
      const i = isFirst ? up : last - up
      const ring = all[i]!
      const wide = Math.max(...ring.map((q) => Math.hypot(...minus(q, line[i]!))))
      if (up && Math.hypot(...minus(line[i]!, at)) > wide / STEEP) break
      all[i] = ring.map((q) => (!up || q[2] < at[2] ? slid(q) : q))
    }
  }
  return all
}

/** Points around a place on the line of a round tube, `half` as wide as it is there: as they are, or as a foot cuts them. */
export function aboveFoot(points: P3[], place: P3, half: number, feet: Foot[]): P3[] {
  const isWithin = (far: number) => feet.find(({ at }) => Math.hypot(...minus(place, at)) <= far)
  // Of two close to each other its own.
  const foot = isWithin(1e-9) ?? isWithin(half / STEEP)
  if (!foot) return points
  const { at, way } = foot
  if (Math.hypot(...minus(place, at)) > 1e-9) return points.map(([x, y, z]) => [x, y, Math.max(z, at[2])])
  // Cut on the slant, a circle is longer.
  const [w, d] = [half * Math.hypot(1, way[0] / way[2]), half * Math.hypot(1, way[1] / way[2])]
  return [-1, 1].flatMap((a) => [-1, 1].map((b): P3 => [at[0] + a * w, at[1] + b * d, at[2]]))
}

/** The corners of a strip at every point of its line, as it is drawn: a band is thinner than it is high. */
export function stripOf(part: Part): P3[][] | undefined {
  const { closed, sharp, bend, profile, thick } = part
  if (!Array.isArray(thick) || (bend === undefined && !profile)) return undefined
  const { line, size, shares } = tubeOf(part)
  const ends = closed || line.length < 2 ? undefined : endWays(part, line)
  const rows = line.map((p, i) => {
    const [before, after] = [line[i - 1] ?? (closed ? line.at(-1)! : p), line[i + 1] ?? (closed ? line[0]! : p)]
    const end = i === 0 ? ends?.[0] : i === line.length - 1 ? ends?.[1] : undefined
    const along = axisOf(minus(after, before))
    // What goes steeply up is turned as it was before that.
    if (Math.hypot(along[0], along[1]) < 0.45) return undefined
    const [x, y, z] = end ?? along
    const flat = Math.hypot(x, y)
    const [side, up]: [P3, P3] = [[-y / flat, x / flat, 0], [(-z * x) / flat, (-z * y) / flat, flat]] // prettier-ignore
    const [a, b] = size.map((v) => (v * shares[i]!) / 2) as P2
    // As wide around a corner as before and after it: on the slant that is more.
    const turns = (sharp || bend !== undefined) && before !== p && after !== p
    const way = turns ? minus(axisOf(minus(after, p)), axisOf(minus(p, before))) : ([0, 0, 0] as P3)
    const half = Math.hypot(...way) / 2
    const more = half < 1e-3 ? 0 : Math.min(2, 1 / Math.sqrt(Math.max(1e-6, 1 - half * half)) - 1)
    return [-1, 1].flatMap((s) =>
      [-1, 1].map((t) => {
        const off = side.map((v, k) => v * a * s + up[k]! * b * t) as P3
        const slant = more ? (times(off, way) / (2 * half) ** 2) * more : 0
        return p.map((v, k) => v + off[k]! + way[k]! * slant) as P3
      }),
    )
  })
  return rows.every((row) => row) ? standing(rows as P3[][], line, feetOf(part, line)) : undefined
}

const CLOTH = 0.006
/** Points of a cloth, line by line, and how thick it is. */
export function sheetOf({ lines = [], sag = 0, folds = 0, thick = CLOTH }: Part): { rows: P3[][]; thick: number } {
  const across = Math.min(200, Math.max(16, Math.ceil(folds * 8)))
  const spread = lines.map((line) => {
    const smooth = (line.length > 2 ? curved(line, false, 120) : line) as P3[]
    const lengths = lengthsOf(smooth)
    let n = 1
    return Array.from({ length: across + 1 }, (_, i): P3 => {
      const way = (lengths.at(-1)! * i) / across
      while (n < smooth.length - 1 && lengths[n]! < way) n++
      const [from, to] = [smooth[n - 1]!, smooth[n]!]
      const share = (way - lengths[n - 1]!) / (lengths[n]! - lengths[n - 1]! || 1)
      return from.map((v, k) => v + (to[k]! - v) * share) as P3
    })
  })
  const down = lines.length > 2 ? Math.min(48, (lines.length - 1) * 8) : sag || folds ? 12 : 1
  /** From line to line, for every point of them. */
  const columns = spread[0]!.map((_, i) => {
    const stops = spread.map((row) => row[i]!)
    return Array.from({ length: down + 1 }, (_, n): P3 => {
      const way = (n / down) * (stops.length - 1)
      const k = Math.min(stops.length - 2, Math.floor(way))
      const t = way - k
      const [p0, p1, p2, p3] = [stops[k - 1], stops[k]!, stops[k + 1]!, stops[k + 2]]
      return p1.map((a, c) => {
        const b = p2[c]!
        const [m1, m2] = [p0 ? (b - p0[c]!) / 2 : b - a, p3 ? (p3[c]! - a) / 2 : b - a]
        return (
          (2 * t ** 3 - 3 * t ** 2 + 1) * a +
          (t ** 3 - 2 * t ** 2 + t) * m1 +
          (3 * t ** 2 - 2 * t ** 3) * b +
          (t ** 3 - t ** 2) * m2
        )
      }) as P3
    })
  })
  const rows = Array.from({ length: down + 1 }, (_, n) =>
    columns.map((column): P3 => {
      const [x, y, z] = column[n]!
      const share = n / down
      return [x, y, z - sag * 4 * share * (1 - share)]
    }),
  )
  if (!folds) return { rows, thick: Array.isArray(thick) ? thick[0] : thick }
  // Out of the cloth and back, as deep as they are apart allows.
  const deep = (row: P3[]) => (lengthsOf(row).at(-1)! / folds) * 0.22
  const folded = rows.map((row, n) =>
    row.map((p, i): P3 => {
      const out = normalAt(rows, n, i)
      const off = deep(row) * Math.sin((2 * Math.PI * folds * i) / across)
      return p.map((v, k) => v + out[k]! * off) as P3
    }),
  )
  return { rows: folded, thick: Array.isArray(thick) ? thick[0] : thick }
}
/** Straight out of a cloth, at one of its points. */
export function normalAt(rows: P3[][], n: number, i: number): P3 {
  const [last, end] = [rows.length - 1, rows[0]!.length - 1]
  const row = rows[n]!
  const along = minus(row[Math.min(end, i + 1)]!, row[Math.max(0, i - 1)]!)
  const down = minus(rows[Math.min(last, n + 1)]![i]!, rows[Math.max(0, n - 1)]![i]!)
  const cross: P3 = [
    along[1] * down[2] - along[2] * down[1],
    along[2] * down[0] - along[0] * down[2],
    along[0] * down[1] - along[1] * down[0],
  ]
  const length = Math.hypot(...cross)
  return length > 1e-12 ? (cross.map((v) => v / length) as P3) : [0, 0, 1]
}

/** A roof with a steep lower part: [how far from the middle, how high]. */
const GAMBREL: P2[] = [[1, 0], [0.7, 0.65], [0, 1], [-0.7, 0.65], [-1, 0]] // prettier-ignore

/**
 * The slopes of a roof: corners [x, y, how high: 0 to 1], against the clock seen from above, and those along its edge.
 * A gable's edge has the ends of the ridge in it.
 */
export function slopesOf({ size = [1, 1, 1], form = 'gable', ridge }: Part): { slopes: P3[][]; edge: P3[] } {
  const [w, d] = size
  const turned = ridge ? ridge === 'y' : d > w
  const [x, y] = turned ? [d / 2, w / 2] : [w / 2, d / 2]
  const way = ([a, b, h]: P3): P3 => (turned ? [-b, a, h] : [a, b, h])
  const [a, b, c, e]: [P3, P3, P3, P3] = [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0]] // prettier-ignore
  let slopes: P3[][]
  let edge = [a, b, c, e]
  if (form === 'shed') {
    const [high, far]: [P3, P3] = [[x, y, 1], [-x, y, 1]] // prettier-ignore
    ;[slopes, edge] = [[[a, b, high, far]], [a, b, high, far]]
  } else if (form === 'gable') {
    const [left, right]: [P3, P3] = [[-x, 0, 1], [x, 0, 1]] // prettier-ignore
    ;[slopes, edge] = [[[a, b, right, left], [c, e, left, right]], [a, b, right, c, e, left]] // prettier-ignore
  } else if (form === 'gambrel' || form === 'barrel') {
    // From the front eaves over the ridge to those at the back: [how far to the back, how high].
    const over = form === 'gambrel' ? GAMBREL.map(([out, high]): P2 => [-y * out, high]) : arc(2 * y, 2, 180, 0).map(([p, q]): P2 => [p, q]) // prettier-ignore
    const line = (at: number) => over.map(([p, high]): P3 => [at, p, high])
    const [left, right] = [line(-x), line(x)]
    slopes = left.slice(1).map((p, i) => [left[i]!, right[i]!, right[i + 1]!, p])
    edge = [...right, ...left.toReversed()]
  } else if (form === 'mansard') {
    const [, [out, high]] = GAMBREL as [P2, P2]
    const [half, by] = [Math.max(0, x - y), Math.min(x, y) * (1 - out)]
    const [a2, b2, c2, e2]: P3[] = [[by - x, by - y, high], [x - by, by - y, high], [x - by, y - by, high], [by - x, y - by, high]] // prettier-ignore
    const [left, right]: [P3, P3] = [[-half, 0, 1], [half, 0, 1]] // prettier-ignore
    slopes = [
      [a, b, b2!, a2!], [b, c, c2!, b2!], [c, e, e2!, c2!], [e, a, a2!, e2!],
      ...(half ? [[a2!, b2!, right, left], [b2!, c2!, right], [c2!, e2!, left, right], [e2!, a2!, left]]
        : [[a2!, b2!, left], [b2!, c2!, left], [c2!, e2!, left], [e2!, a2!, left]]),
    ] // prettier-ignore
  } else {
    const half = form === 'hip' ? Math.max(0, x - y) : 0
    const [left, right]: [P3, P3] = [[-half, 0, 1], [half, 0, 1]] // prettier-ignore
    slopes = half
      ? [[a, b, right, left], [b, c, right], [c, e, left, right], [e, a, left]] // prettier-ignore
      : [[a, b, left], [b, c, left], [c, e, left], [e, a, left]] // prettier-ignore
  }
  return { slopes: slopes.map((slope) => slope.map(way)), edge: edge.map(way) }
}

// ---------------------------------------------------------------- shapes

/** What goes around an axis: that through the two sides that are the same, else along the shortest. */
function axleOf([w, d, h]: P3): 0 | 1 | 2 {
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-6
  if (same(w, d) && !same(d, h)) return 2
  if (same(w, h) && !same(d, h)) return 1
  if (same(d, h) && !same(w, d)) return 0
  const least = Math.min(w, d, h)
  return h === least ? 2 : d === least ? 1 : 0
}
/** From lying to there. Standing, it is seen from the front or from the right: 0 degrees are to the right, 90 up. */
const LAID: Record<0 | 1 | 2, Pose['turn']> = {
  2: STILL.turn,
  1: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], // prettier-ignore
  0: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], // prettier-ignore
}
/** The width to the right, that upwards, how thick it is, and where its middle goes. */
function discOf(size: P3) {
  const axle = axleOf(size)
  const [w, d, h] = size
  const [wide, high, deep] = axle === 2 ? [w, d, h] : axle === 1 ? [w, h, d] : [d, h, w]
  return { wide, high, deep, pose: { turn: LAID[axle], at: [0, 0, h / 2] } as Pose }
}

/** Points on a circle that is squeezed to these widths, from one angle to the other. */
function arc(wide: number, high: number, from: number, to: number): P3[] {
  const whole = Math.abs(to - from) >= 360
  const count = Math.max(2, Math.ceil(Math.min(360, Math.abs(to - from)) / 10))
  return Array.from({ length: whole ? count : count + 1 }, (_, i) => {
    const angle = radians(from + ((whole ? Math.sign(to - from) * 360 : to - from) * i) / count)
    return [exact((Math.cos(angle) * wide) / 2), exact((Math.sin(angle) * high) / 2), 0]
  })
}

/** A band, or without `band` a round rod, around the origin. */
function hoop(wide: number, high: number, deep: number, band?: number, from = 0, to = 360): Part {
  const across = Math.min(band ?? deep, Math.min(wide, high) * 0.499)
  return {
    shape: 'tube',
    path: arc(wide - across, high - across, from, to),
    closed: Math.abs(to - from) >= 360,
    bend: 0,
    thick: band === undefined ? across : [across, deep],
  }
}

function ringParts({ size = [1, 1, 0.05], thick, from, to }: Part): Part[] {
  const { wide, high, deep, pose } = discOf(size)
  return [put(hoop(wide, high, deep, Array.isArray(thick) ? thick[0] : thick, from, to), pose)]
}

function wheelParts({ size = [1, 1, 0.1], thick, spokes = 8, surface, accent = surface }: Part): Part[] {
  const { wide, high, deep, pose } = discOf(size)
  const across = Math.min(wide, high)
  const tyre = Math.min(across * 0.3, Array.isArray(thick) ? thick[0] : (thick ?? across * 0.09))
  const [rimWide, rimHigh, rimDeep] = [wide - 1.9 * tyre, high - 1.9 * tyre, deep * 0.8]
  const lying = (share: number, thickness: number): Part => ({
    shape: 'cylinder',
    size: [wide * share, high * share, thickness],
    at: [0, 0, -thickness / 2],
    surface: accent,
  })
  const parts: Part[] = [{ ...hoop(wide, high, deep, tyre), surface }]
  if (spokes) {
    const rim = Math.max(0.35 * tyre, across * 0.025)
    parts.push({ ...hoop(rimWide, rimHigh, rimDeep, rim), surface: accent }, lying(spokes < 7 ? 0.24 : 0.17, deep))
    // Few of them are those of a car, many those of a bicycle.
    const width = Math.max(
      across * 0.012,
      Math.min(across * 0.12, (across * 0.45) / spokes ** 1.15 / (spokes < 7 ? 0.6 : 1)),
    )
    const [reach, start] = [(rimWide - rim) / 2, across * 0.05]
    const spoke: Part = {
      shape: 'box',
      size: [reach - start, width, Math.min(rimDeep, Math.max(width * 0.6, deep * 0.35))],
      surface: accent,
    }
    for (let i = 0; i < spokes; i++) {
      const angle = 90 + (i * 360) / spokes
      const [x, y] = [Math.cos(radians(angle)), (Math.sin(radians(angle)) * rimHigh) / rimWide]
      const length = Math.hypot(x, y) * reach
      const middle = (length + start) / 2 / Math.hypot(x, y)
      parts.push({
        ...spoke,
        size: [length - start, width, spoke.size![2]],
        at: [exact(x * middle), exact(y * middle), -spoke.size![2] / 2],
        rotate: (Math.atan2(y, x) * 180) / Math.PI,
      })
    }
  } else {
    parts.push({ ...lying(1 - (1.8 * tyre) / across, rimDeep) }, lying(0.3, deep))
  }
  return parts.map((part) => put(part, pose))
}

const known = new WeakMap<Part, Part[]>()

/**
 * A part as the plain shapes it is made of, each with the `mirror` and the joint of the whole. They are kept with it, as
 * the sizes of parts are: what changes becomes another object.
 */
export function expanded(part: Part): Part[] {
  const { shape } = part
  const makes = shape === 'ring' ? ringParts : shape === 'wheel' ? wheelParts : undefined
  if (!makes && !part.repeat) return [part]
  let parts = known.get(part)
  if (!parts) {
    parts = makes ? made(part, makes(part)).flatMap((one) => repeated(one)) : repeated(part)
    known.set(part, parts)
  }
  return parts
}

function made(part: Part, shapes: Part[]): Part[] {
  const { name, surface, material, glow, mirror, joint, repeat } = part
  const pose = poseOf(part)
  const whole = {
    ...(material && { material }),
    ...(glow && { glow }),
    ...(mirror && { mirror }),
    ...(joint && { joint }),
    ...(name && { name }),
  }
  return shapes.map((one) => {
    const there = put(one, pose)
    const steps = repeat && listOf(repeat).map((step) => stepFrom(step, part))
    return { surface, ...there, ...whole, ...(steps && { repeat: steps }) }
  })
}
/** `to` is the place of the whole, not of each piece of it. */
function stepFrom(repeat: Repeat, whole: Part): Repeat {
  if (!repeat.to) return repeat
  const { to: _, ...rest } = repeat
  return { ...rest, step: stepOf(repeat, whole) }
}
