/**
 * What a thing really fills where it stands, for the question whether two of them are in each other's way. A piece made of
 * parts is mostly air: curtains around a window, an arc lamp over a table, the railing of a terrace.
 */
import { objectSize, partSize, partsSize, turnedPart } from './catalog.js'
import { curved, distinct } from './curve.js'
import type { HouseObject, P2, P3, Part } from './schema.js'
import { isStairs, stepsOf } from './stairs.js'

/** Upright, with a convex outline on the plan; the heights count from the base of the thing. */
export interface Column {
  outline: P2[]
  low: number
  high: number
}

/** Long or bent parts are looked at in pieces of about this length: one box around an arc has everything under it in it. */
const PIECE = 0.25
/** Of what carries a step, below its top. Under it there may be a cupboard. */
const STEP = 0.25
/** Corners of a round part. */
const ROUND = 8

/** Undefined: nobody knows more than its size. */
export function columnsOf(object: HouseObject): Column[] | undefined {
  if (isStairs(object.type)) {
    return stepsOf(object).map(({ outline, top }) => ({ outline, low: Math.max(0, top - STEP), high: top }))
  }
  if (object.type !== 'custom' || !object.parts?.length) return undefined
  const { size, columns } = ownColumns(object.parts)
  const [w, d, h] = objectSize(object).map((side, i) => side / size[i]!) as P3
  const [cos, sin] = [Math.cos((object.rotation * Math.PI) / 180), Math.sin((object.rotation * Math.PI) / 180)]
  const [x, y] = object.position
  return columns.map(({ outline, low, high }) => ({
    outline: outline.map(([a, b]): P2 => [x + a * w * cos - b * d * sin, y + a * w * sin + b * d * cos]),
    low: low * h,
    high: high * h,
  }))
}

/** By the list of parts, as their size: a house has hundreds of pieces, and each is asked for with every other one. */
const known = new WeakMap<Part[], { size: P3; columns: Column[] }>()

function ownColumns(parts: Part[]) {
  const before = known.get(parts)
  if (before) return before
  const own = { size: partsSize(parts), columns: parts.flatMap(columnsOfPart) }
  known.set(parts, own)
  return own
}

function columnsOfPart(part: Part): Column[] {
  const { mirror = '' } = part
  return piecesOf(part).flatMap((points) => {
    const there = points.map((point) => turnedPart(part, point))
    const heights = there.map(([, , z]) => z)
    const outline = hull(there.map(([x, y]): P2 => [x, y]))
    // As thin as a line: nothing gets into it.
    if (outline.length < 3) return []
    return [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
      [1, ...(mirror.includes('y') ? [-1] : [])].map((my) => ({
        outline: outline.map(([x, y]): P2 => [x * mx, y * my]),
        low: Math.min(...heights),
        high: Math.max(...heights),
      })),
    )
  })
}

/** Points around each piece of a part, before it is turned and put in its place. */
function piecesOf(part: Part): P3[][] {
  const { thick = 0.02 } = part
  switch (part.shape) {
    case 'tube': {
      const half = (Array.isArray(thick) ? Math.max(...thick) : thick) / 2
      const given = distinct(part.path ?? [])
      const line = (given.length < 3 || part.sharp ? given : curved(given, part.closed ?? false, 160)) as P3[]
      const points = divided(part.closed && line.length > 2 ? [...line, line[0]!] : line)
      return points.slice(1).map((point, i) => [...cube(points[i]!, half), ...cube(point, half)])
    }
    case 'outline': {
      const deep = Array.isArray(thick) ? thick[0] : thick
      const outline = (part.smooth ? curved(part.outline ?? [], true, 240) : (part.outline ?? [])) as P2[]
      return [
        outline.flatMap(([a, b]): P3[] =>
          part.flat
            ? [
                [a, b, 0],
                [a, b, deep],
              ]
            : [
                [a, -deep / 2, b],
                [a, deep / 2, b],
              ],
        ),
      ]
    }
    case 'body': {
      const rings = (part.sections ?? []).map(([z = 0, w = 0, d = 0, x = 0, y = 0]) => ring(w, d, z, [x, y]))
      return rings.slice(1).map((one, i) => [...rings[i]!, ...one])
    }
    default:
      return slices(part)
  }
}

/** A part with a size, cut across its height: where it is round upwards, or leans, each slice fills something else. */
function slices(part: Part): P3[][] {
  const [w, d, h] = partSize(part)
  const round = ['cylinder', 'sphere', 'cone', 'turned'].includes(part.shape)
  const { rotate = 0, top = 1 } = part
  const leans = typeof rotate !== 'number' && (rotate[0] !== 0 || rotate[1] !== 0)
  const count = Math.max(
    leans ? Math.min(40, Math.ceil(h / PIECE)) : 1,
    ['sphere', 'cone'].includes(part.shape) ? 4 : 1,
  )
  /** How wide it is at this share of its height. */
  const wide = (k: number) => {
    if (part.shape === 'sphere') return Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2))
    if (part.shape === 'cone') return 1 - k
    return part.shape === 'box' || part.shape === 'cylinder' ? 1 + (top - 1) * k : 1
  }
  const at = (k: number, by: number) => (round ? ring(w * by, d * by, h * k) : square(w * by, d * by, h * k))
  return Array.from({ length: count }, (_, i) => {
    const [low, high] = [i / count, (i + 1) / count]
    // The widest of a ball is in the middle, where two slices meet.
    return [...at(low, wide(low)), ...at(high, wide(high))]
  }).flatMap((slice) => (leans && !round && Math.max(w, d) > 4 * PIECE ? across(slice, w, d) : [slice]))
}

/** A slice of a long part that leans, cut along its longer side. */
function across(slice: P3[], w: number, d: number): P3[][] {
  const side = w >= d ? 0 : 1
  const count = Math.min(40, Math.ceil(Math.max(w, d) / PIECE))
  return Array.from({ length: count }, (_, i) =>
    slice.map((point) => {
      const moved: P3 = [...point]
      const length = 2 * Math.abs(point[side])
      moved[side] = length * ((i + (point[side] > 0 ? 1 : 0)) / count - 0.5)
      return moved
    }),
  )
}

const square = (w: number, d: number, z: number): P3[] => [
  [-w / 2, -d / 2, z],
  [w / 2, -d / 2, z],
  [w / 2, d / 2, z],
  [-w / 2, d / 2, z],
]

const ring = (w: number, d: number, z: number, [x, y]: P2 = [0, 0]): P3[] =>
  Array.from({ length: ROUND }, (_, i) => {
    const angle = ((i + 0.5) / ROUND) * 2 * Math.PI
    return [x + (w / 2) * Math.cos(angle), y + (d / 2) * Math.sin(angle), z]
  })

const cube = ([x, y, z]: P3, half: number): P3[] =>
  [-half, half].flatMap((c) => square(2 * half, 2 * half, z + c).map(([a, b, up]): P3 => [x + a, y + b, up]))

/** The points of a line about a piece apart: fewer where they are dense, more where they are far from each other. */
function divided(line: P3[]): P3[] {
  const out = line.slice(0, 1)
  for (const [i, point] of line.entries()) {
    const last = out.at(-1)!
    const way = Math.hypot(...point.map((v, k) => v - last[k]!))
    if (!way || (way < PIECE && i < line.length - 1)) continue
    const steps = Math.min(200, Math.ceil(way / PIECE - 0.5) || 1)
    for (let step = 1; step <= steps; step++)
      out.push(point.map((v, k) => last[k]! + ((v - last[k]!) * step) / steps) as P3)
  }
  return out
}

/** The convex outline around points, counter-clockwise; fewer than three corners when they are in one line. */
function hull(points: P2[]): P2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: P2[]) => {
    const out: P2[] = []
    for (const p of list) {
      while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, p) <= 1e-9) out.pop()
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

const turn = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
