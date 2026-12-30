/**
 * What is left of a solid when others are taken out of it, or all but what lies in others.
 *
 * A solid is its skin: flat faces without a dent, closed, seen from outside against the clock. What is left has the faces of
 * the one that is cut, as far as they are outside of what cuts, and the faces of what cuts, turned round, as far as they are
 * inside of the other. Whether a piece of a face is inside is asked of planes: those of a solid without dents, else a tree
 * of them. All cuts are made at once, against the solids as they were given, so no error adds up.
 */
import type { P2, P3 } from './schema.js'

/** A corner of a face, with the way the light falls on it there. */
export interface Corner {
  at: P3
  normal: P3
}
/** Flat and without a dent, its corners against the clock as seen from outside. */
export type Face = Corner[]

/** Something that cuts: it is taken away, or with `keep` all but what lies in it. */
export interface Cutter {
  faces: Face[]
  keep?: boolean
}
export interface Carved {
  faces: Face[]
  /** For each of what cuts whether it takes anything away. */
  takes: boolean[]
}
/** Teeth through teeth: so many pieces come of it that neither the check nor a picture can take them. */
export class TooManyPieces extends Error {}
export const MOST_PIECES = 60_000
/** Corners of the triangles, three by three, with the normals there. */
export interface Faces {
  positions: P3[]
  normals: P3[]
  /** No edge is open: from nowhere one looks into it. */
  isClosed: boolean
}

/** Metres: nearer than this to a plane is on it. */
const ON = 1e-6
/** Corners nearer to each other than this are the same. */
const SAME = 3e-6
/** Square metres that are nothing. */
const NOTHING = 1e-9

interface Plane {
  way: P3
  off: number
}
/** In front of its plane is `front`, or without faces there outside; behind it is `back`, or without any inside. */
interface Node {
  plane: Plane
  front: Branch
  back: Branch
}
/** The faces on one side; they get a node of their own only when something is asked there. */
interface Branch {
  faces: Face[]
  node?: Node
}
interface Solid {
  box: [P3, P3]
  /** Of one without dents all its planes, else a tree. */
  planes?: Plane[]
  tree?: Branch
  isInverted?: boolean
}

export const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const unit = (v: P3): P3 => {
  const length = Math.sqrt(dot(v, v)) || 1
  return [v[0] / length, v[1] / length, v[2] / length]
}

/** Twice the area of a face, as an arrow out of it. */
export function areaOf(face: Face): P3 {
  const sum: P3 = [0, 0, 0]
  const first = face[0]!.at
  for (let i = 2; i < face.length; i++) {
    const add = cross(minus(face[i - 1]!.at, first), minus(face[i]!.at, first))
    for (const k of [0, 1, 2] as const) sum[k] += add[k]
  }
  return sum
}
const sizeOf = (face: Face) => Math.sqrt(dot(areaOf(face), areaOf(face))) / 2

export function planeOf(face: Face): Plane {
  const way = unit(areaOf(face))
  return { way, off: face.reduce((sum, { at }) => sum + dot(way, at), 0) / face.length }
}

/** Cubic metres within a closed skin. */
export const volumeOf = (faces: Face[]): number =>
  faces.reduce((sum, face) => sum + dot(areaOf(face), face[0]!.at), 0) / 6

export function boxOf(faces: Face[]): [P3, P3] {
  const [low, high]: [P3, P3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] // prettier-ignore
  for (const face of faces)
    for (const { at } of face)
      for (const k of [0, 1, 2] as const) {
        if (at[k] < low[k]) low[k] = at[k]
        if (at[k] > high[k]) high[k] = at[k]
      }
  return [low, high]
}
const areApart = ([low, high]: [P3, P3], [from, to]: [P3, P3], near = SAME) =>
  low[0] > to[0] + near ||
  high[0] < from[0] - near ||
  low[1] > to[1] + near ||
  high[1] < from[1] - near ||
  low[2] > to[2] + near ||
  high[2] < from[2] - near

// ---------------------------------------------------------------- one face and one plane

type Side = 'on' | Face | undefined
/** How many faces may still be cut in two; only while something is carved. */
let left = Infinity
/** The pieces of a face in front of a plane and behind it. */
function split(face: Face, { way, off }: Plane): [Side, Side] {
  let [before, behind] = [false, false]
  const far: number[] = []
  for (const { at } of face) {
    const d = way[0] * at[0] + way[1] * at[1] + way[2] * at[2] - off
    if (d > ON) before = true
    else if (d < -ON) behind = true
    far.push(d)
  }
  if (!before && !behind) return ['on', 'on']
  if (!behind) return [face, undefined]
  if (!before) return [undefined, face]
  if (--left < 0) throw new TooManyPieces()
  const [front, back]: [Face, Face] = [[], []]
  for (const [i, corner] of face.entries()) {
    const j = (i + 1) % face.length
    const [d, e] = [far[i]!, far[j]!]
    if (d >= -ON) front.push(corner)
    if (d <= ON) back.push(corner)
    if ((d > ON && e < -ON) || (d < -ON && e > ON)) {
      const middle = between(corner, face[j]!, d / (d - e))
      front.push(middle)
      back.push(middle)
    }
  }
  return [front.length > 2 ? front : undefined, back.length > 2 ? back : undefined]
}
function between(a: Corner, b: Corner, share: number): Corner {
  const mixed = (p: P3, q: P3): P3 => [
    p[0] + (q[0] - p[0]) * share,
    p[1] + (q[1] - p[1]) * share,
    p[2] + (q[2] - p[2]) * share,
  ]
  return { at: mixed(a.at, b.at), normal: unit(mixed(a.normal, b.normal)) }
}

// ---------------------------------------------------------------- a solid as planes

function solidOf({ faces, keep }: Cutter): Solid {
  const planes: Plane[] = []
  for (const plane of faces.map(planeOf))
    if (!planes.some(({ way, off }) => dot(way, plane.way) > 1 - 1e-12 && Math.abs(off - plane.off) < ON / 10))
      planes.push(plane)
  const corners = faces.flat()
  const hasNoDent = planes.every(({ way, off }) => corners.every(({ at }) => dot(way, at) - off < ON))
  return {
    box: boxOf(faces),
    ...(hasNoDent ? { planes } : { tree: { faces } }),
    ...(keep && { isInverted: true }),
  }
}

/** A few faces are tried: the one that cuts the fewest others and has as many before it as behind. */
const TRIED = 9
/** They are only held against so many. */
const ASKED = 60
function nodeOf(faces: Face[]): Node {
  const step = Math.max(1, Math.floor(faces.length / ASKED))
  const asked = faces.filter((_, i) => i % step === 0)
  const tried = Math.min(TRIED, faces.length)
  let plane = planeOf(faces[0]!)
  let least = Infinity
  for (let n = 0; n < tried && faces.length > 2; n++) {
    const own = planeOf(faces[Math.floor(((n + 0.5) * faces.length) / tried)]!)
    let [front, back, both] = [0, 0, 0]
    for (const face of asked) {
      let [before, behind] = [false, false]
      for (const { at } of face) {
        const far = dot(own.way, at) - own.off
        if (far > ON) before = true
        else if (far < -ON) behind = true
      }
      if (before && behind) both++
      else if (before) front++
      else if (behind) back++
    }
    const cost = 4 * both + Math.abs(front - back)
    if (cost < least) [least, plane] = [cost, own]
  }
  const [front, back]: [Face[], Face[]] = [[], []]
  for (const face of faces) {
    const [before, behind] = split(face, plane)
    if (before && before !== 'on') front.push(before)
    if (behind && behind !== 'on') back.push(behind)
  }
  return { plane, front: { faces: front }, back: { faces: back } }
}

interface Sorted {
  inside: Face[]
  outside: Face[]
}

/**
 * The pieces of a face inside of a solid and outside of it. A face that lies on the skin counts as what is right before it
 * (`side` 1), or right behind it (-1).
 */
function sorted(face: Face, way: P3, side: 1 | -1, solid: Solid): Sorted {
  const { box, planes, tree, isInverted } = solid
  let out: Sorted
  if (areApart(boxOf([face]), box)) out = { inside: [], outside: [face] }
  else if (planes) out = byPlanes(face, way, side, planes)
  else out = byTree(face, way, side, tree!)
  return isInverted ? { inside: out.outside, outside: out.inside } : out
}

function byPlanes(face: Face, way: P3, side: 1 | -1, planes: Plane[]): Sorted {
  let inside: Face = face
  for (const plane of planes) {
    const [, behind] = split(inside, plane)
    if (behind === 'on' ? dot(way, plane.way) * side > 0 : !behind) return { inside: [], outside: [face] }
    if (behind !== 'on') inside = behind!
  }
  if (sizeOf(inside) < NOTHING / 100) return { inside: [], outside: [face] }
  if (inside === face) return { inside: [face], outside: [] }
  // What is around it, in as few pieces as it has edges.
  const outside: Face[] = []
  let rest: Face | undefined = face
  for (const [i, { at }] of inside.entries()) {
    const edge = minus(inside[(i + 1) % inside.length]!.at, at)
    if (dot(edge, edge) < SAME * SAME) continue
    const out = unit(cross(edge, way))
    const [before, behind]: [Side, Side] = split(rest, { way: out, off: dot(out, at) })
    if (before && before !== 'on') outside.push(before)
    if (!behind || behind === 'on') break
    rest = behind
  }
  return { inside: [inside], outside }
}

function byTree(face: Face, way: P3, side: 1 | -1, branch: Branch, isOutside = false): Sorted {
  if (!branch.faces.length) return isOutside ? { inside: [], outside: [face] } : { inside: [face], outside: [] }
  const { plane, front, back } = (branch.node ??= nodeOf(branch.faces))
  const [before, behind] = split(face, plane)
  if (before === 'on')
    return dot(way, plane.way) * side > 0 ? byTree(face, way, side, front, true) : byTree(face, way, side, back)
  const none: Sorted = { inside: [], outside: [] }
  const a = before ? byTree(before, way, side, front, true) : none
  const b = behind ? byTree(behind as Face, way, side, back) : none
  // In one piece again where nothing came of cutting it.
  if (!a.inside.length && !b.inside.length) return { inside: [], outside: [face] }
  if (!a.outside.length && !b.outside.length) return { inside: [face], outside: [] }
  return { inside: [...a.inside, ...b.inside], outside: [...a.outside, ...b.outside] }
}

// ---------------------------------------------------------------- cutting

const isThere = (faces: Face[]) => faces.reduce((sum, face) => sum + sizeOf(face), 0) > NOTHING

/** Throws `TooManyPieces` where it would never end. */
export function carve(target: Face[], cutters: Cutter[]): Carved {
  left = MOST_PIECES
  try {
    return carved(target, cutters)
  } finally {
    left = Infinity
  }
}

function carved(target: Face[], cutters: Cutter[]): Carved {
  const whole = solidOf({ faces: target })
  const solids = cutters.map(solidOf)
  const outsideOf = (faces: Face[], way: P3, side: 1 | -1, solid: Solid) =>
    faces.flatMap((face) => sorted(face, way, side, solid).outside)
  const faces = target.flatMap((face) => {
    const { way } = planeOf(face)
    return solids.reduce((rest, solid) => outsideOf(rest, way, -1, solid), [face])
  })
  const takes = cutters.map(({ faces: skin, keep }, i) => {
    let takesSome = false
    // What is left lies before what is taken, and within what is kept.
    const [before, behind] = keep ? ([-1, 1] as const) : ([1, -1] as const)
    for (const face of skin) {
      const { way } = planeOf(face)
      // On the skin of the one that is cut there is nothing before it or nothing behind it: that face is there already.
      const inner = ([1, -1] as const).reduce<Face[]>(
        (rest, side) => rest.flatMap((one) => sorted(one, way, side, whole).inside),
        [face],
      )
      if (!inner.length) continue
      takesSome ||= isThere(inner)
      const own = solids.reduce((rest, solid, j) => {
        if (j === i) return rest
        const free = outsideOf(rest, way, before, solid)
        // Where two of them end together only the first one has the face.
        return j < i ? outsideOf(free, way, behind, solid) : free
      }, inner)
      faces.push(...(keep ? own : own.map(turnedRound)))
    }
    // Without any face in it, all of it is inside or nothing.
    return takesSome || !isThere(target.flatMap((face) => sorted(face, planeOf(face).way, -1, solids[i]!).outside))
  })
  return { faces: isThere(faces) ? faces : [], takes }
}

export const turnedRound = (face: Face): Face =>
  face.toReversed().map(({ at, normal }) => ({ at, normal: [-normal[0], -normal[1], -normal[2]] }))

/** An outline against the clock, and its holes with it, as pieces without dents. */
export function cellsOf(rings: P2[][]): P2[][] {
  const lit: P3 = [0, 0, 1]
  const walls = rings.flatMap((ring) =>
    ring.map(([x, y], i): Face => {
      const [a, b] = ring[(i + 1) % ring.length]!
      return ([[x, y, 0], [a, b, 0], [a, b, 1], [x, y, 1]] as P3[]).map((at) => ({ at, normal: lit })) // prettier-ignore
    }),
  )
  const solid = solidOf({ faces: walls })
  if (solid.planes) return [rings[0]!]
  const [[w, s], [e, n]] = solid.box
  const all = ([[w, s, 0.5], [e, s, 0.5], [e, n, 0.5], [w, n, 0.5]] as P3[]).map((at) => ({ at, normal: lit })) // prettier-ignore
  return sorted(all, lit, 1, solid).inside.map((face) => face.map(({ at: [x, y] }): P2 => [x, y]))
}

// ---------------------------------------------------------------- triangles

/** The faces as triangles that share all their corners: where one face ends at the middle of another's edge, that gets a corner. */
export function trianglesOf(faces: Face[]): Faces {
  const { at, idOf } = pointsOf()
  let rings = faces
    .map((face) => ({
      ring: withoutSpikes(face.map((one) => ({ id: idOf(one.at), normal: one.normal }))),
      isBent: false,
    }))
    .filter(({ ring }) => ring.length > 2)
  let open = openEdges(rings.map(({ ring }) => ring))
  // A corner put in may itself belong on a third edge. What planes at a narrow angle have left open is further apart.
  for (const near of [2 * SAME, 2 * SAME, 1e-5, 5e-5, 2e-4]) {
    if (!open.size) break
    const loose = [...new Set([...open].flatMap((key) => key.split(' ').map(Number)))]
    const same = near > 2 * SAME ? togetherIn(loose, at, near) : new Map<number, number>()
    rings = rings
      .map(({ ring: own, isBent }) => {
        const ring = own.flatMap((corner, i) => {
          const next = own[(i + 1) % own.length]!
          return open.has(`${corner.id} ${next.id}`) ? [corner, ...onEdge(corner, next, loose, at, near)] : [corner]
        })
        const moved = ring.map(({ id, normal }) => ({ id: same.get(id) ?? id, normal }))
        return { ring: withoutSpikes(moved), isBent: isBent || ring.length > own.length }
      })
      .filter(({ ring }) => ring.length > 2)
    open = openEdges(rings.map(({ ring }) => ring))
  }
  const out: Faces = { positions: [], normals: [], isClosed: !open.size }
  for (const { ring, isBent } of rings)
    for (const { at: place, normal } of (isBent ? around : fan)(
      ring.map(({ id, normal }) => ({ at: at[id]!, normal })),
    )) {
      out.positions.push(place)
      out.normals.push(normal)
    }
  return out
}

interface Point {
  id: number
  normal: P3
}
/** Numbers for places: the same for those that are the same but for their last digits. */
function pointsOf(): { at: P3[]; idOf(p: P3): number } {
  const cells = new Map<string, number[]>()
  const at: P3[] = []
  const size = SAME * 8
  const idOf = (p: P3): number => {
    const cell = p.map((v) => Math.floor(v / size))
    // Only near the wall of a cell the next one is worth a look.
    const near = p.map((v, k) => {
      const within = v / size - cell[k]!
      return within < 0.125 ? [0, -1] : within > 0.875 ? [0, 1] : [0]
    })
    for (const i of near[0]!)
      for (const j of near[1]!)
        for (const k of near[2]!)
          for (const id of cells.get(`${cell[0]! + i} ${cell[1]! + j} ${cell[2]! + k}`) ?? []) {
            const d = minus(at[id]!, p)
            if (dot(d, d) < SAME * SAME) return id
          }
    const id = at.push(p) - 1
    const key = cell.join(' ')
    const there = cells.get(key)
    if (there) there.push(id)
    else cells.set(key, [id])
    return id
  }
  return { at, idOf }
}

/** Without corners twice after each other, and without a way there and back. */
function withoutSpikes(ring: Point[]): Point[] {
  const out = [...ring]
  for (let i = 0; out.length > 2 && i < out.length;) {
    const [before, here, next] = [out.at(i - 1)!, out[i]!, out[(i + 1) % out.length]!]
    if (here.id === next.id) out.splice(i, 1)
    else if (before.id === next.id) out.splice(i, 1)
    else {
      i++
      continue
    }
    i = Math.max(0, i - 2)
  }
  return out
}

/** The edges that no other face has the other way round. */
function openEdges(rings: Point[][]): Set<string> {
  const count = new Map<string, number>()
  for (const ring of rings)
    for (const [i, { id }] of ring.entries()) {
      const next = ring[(i + 1) % ring.length]!.id
      const [key, back] = [`${id} ${next}`, `${next} ${id}`]
      if (count.get(back)) count.set(back, count.get(back)! - 1)
      else count.set(key, (count.get(key) ?? 0) + 1)
    }
  return new Set([...count].flatMap(([key, n]) => (n ? [key] : [])))
}

/** Which of these points become which other one, as near as they are to it. */
function togetherIn(loose: number[], at: P3[], near: number): Map<number, number> {
  const out = new Map<number, number>()
  for (const [i, id] of loose.entries()) {
    const other = loose.slice(0, i).find((one) => {
      const d = minus(at[one]!, at[id]!)
      return dot(d, d) < near * near && !out.has(one)
    })
    if (other !== undefined) out.set(id, other)
  }
  return out
}

/** The points between the ends of an edge, in their order. */
function onEdge(from: Point, to: Point, loose: number[], at: P3[], near: number): Point[] {
  const [a, b] = [at[from.id]!, at[to.id]!]
  const way = minus(b, a)
  const long = dot(way, way)
  const box = boxOf([[from, to].map(({ id, normal }) => ({ at: at[id]!, normal }))])
  return loose
    .flatMap((id) => {
      if (id === from.id || id === to.id || areApart([at[id]!, at[id]!], box, near)) return []
      const there = minus(at[id]!, a)
      const share = dot(there, way) / long
      if (share <= 0 || share >= 1) return []
      const beside = minus(there, way.map((v) => v * share) as P3)
      if (dot(beside, beside) > near * near) return []
      const normal = between({ at: a, normal: from.normal }, { at: b, normal: to.normal }, share).normal
      return [{ id, normal, share }]
    })
    .sort((p, q) => p.share - q.share)
}

const fan = (ring: Face): Corner[] => ring.slice(2).flatMap((corner, i) => [ring[0]!, ring[i + 1]!, corner])
/** With corners along its edges a fan could have triangles that are only a line: from the middle there are none. */
function around(ring: Face): Corner[] {
  const mean = (list: P3[]) => [0, 1, 2].map((k) => list.reduce((sum, v) => sum + v[k]!, 0) / list.length) as P3
  const middle = { at: mean(ring.map(({ at }) => at)), normal: unit(mean(ring.map(({ normal }) => normal))) }
  return ring.flatMap((corner, i) => [middle, corner, ring[(i + 1) % ring.length]!])
}
