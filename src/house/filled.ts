/**
 * What a thing really fills where it stands, for the question whether two of them are in each other's way. A piece made of
 * parts is mostly air: curtains around a window, an arc lamp over a table, the railing of a terrace.
 */
import { extentOfParts, objectSize, partBoxes, partSize, turnedPart } from './catalog.js'
import { curved } from './curve.js'
import { aboveFoot, expanded, feetOf, sheetOf, slopesOf, stripOf, tubeOf } from './expand.js'
import { hullOf } from './hull.js'
import type { Ball } from './motion.js'
import type { HouseObject, P2, P3, Part, Rect } from './schema.js'
import { isStairs, stepsOf } from './stairs.js'

/** Upright, with a convex outline on the plan; the heights count from the base of the thing. */
export interface Column {
  outline: P2[]
  low: number
  high: number
  /** West, south, east, north of the outline. */
  box: Rect
}

/** Long or bent parts are looked at in pieces of about this length: one box around an arc has everything under it in it. */
const PIECE = 0.25
/** At most so many pieces of a part, however long it is. */
const MOST = 200
/** The strips an upright outline is cut into are at least so wide; wider when it has more corners than this, as a smooth one. */
const NARROW = 0.05
/** Under a slope, as the head of an arch: about so wide. */
const SLOPE = 0.1
const MOST_CORNERS = 80
/** Of what carries a step, below its top: under it there may be a cupboard. Above it somebody walks. */
const STEP = 0.25
const HEAD = 1.9
/** Corners of a round part. */
const ROUND = 8

/** Undefined: nobody knows more than its size. Of stairs it is the steps, with the room to walk on them. */
export function columnsOf(object: HouseObject): Column[] | undefined {
  if (isStairs(object.type)) {
    return stepsOf(object).map(({ outline, top }) => column(outline, Math.max(0, top - STEP), top + HEAD))
  }
  const own = placedColumns(object)
  return own?.columns.map(own.place)
}

/**
 * The same for a piece, one after the other and only what comes near to this ball: mostly that is a small part of it, and
 * who only asks whether something is in the way stops at the first.
 */
export function columnsNear(object: HouseObject, near: Ball): Iterable<Column> | undefined {
  const own = placedColumns(object)
  return own && nearOf(own, near)
}

function* nearOf({ columns, place, distance }: Placed, { middle, radius }: Ball) {
  for (const one of columns) if (distance(one, middle) < radius + 0.01) yield place(one)
}

type Placed = NonNullable<ReturnType<typeof placedColumns>>

/** The columns of a piece in its own frame, and how one of them gets to where it stands. */
function placedColumns(object: HouseObject) {
  if (object.type !== 'custom' || !object.parts?.length) return undefined
  const { size, columns } = ownColumns(object.parts)
  if (!columns.length) return undefined
  const [w, d, h] = objectSize(object).map((side, i) => side / size[i]!) as P3
  const [cos, sin] = [Math.cos((object.rotation * Math.PI) / 180), Math.sin((object.rotation * Math.PI) / 180)]
  const [x, y] = object.position
  const place = ({ outline, low, high }: Column): Column =>
    column(
      outline.map(([a, b]): P2 => [x + a * w * cos - b * d * sin, y + a * w * sin + b * d * cos]),
      low * h,
      high * h,
    )
  /** At least so far one is from a point on the plan. */
  const distance = ({ box: [west, south, east, north] }: Column, [px, py]: P3): number => {
    const [dx, dy] = [px - x, py - y]
    const [a, b] = [dx * cos + dy * sin, dy * cos - dx * sin]
    return Math.hypot(Math.max(0, west * w - a, a - east * w), Math.max(0, south * d - b, b - north * d))
  }
  return { columns, place, distance }
}

export function column(outline: P2[], low: number, high: number): Column {
  const [xs, ys] = [outline.map(([x]) => x), outline.map(([, y]) => y)]
  return {
    outline,
    low,
    high,
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
  }
}

/** By the list of parts, as their size: a house has hundreds of pieces, and each is asked for with every other one. */
const known = new WeakMap<Part[], { size: P3; columns: Column[] }>()

function ownColumns(parts: Part[]) {
  const before = known.get(parts)
  if (before) return before
  const own = {
    size: extentOfParts(parts).size,
    columns: parts.flatMap(columnsOfPart),
  }
  known.set(parts, own)
  return own
}

function columnsOfPart(part: Part): Column[] {
  const { mirror = '' } = part
  const all = expanded(part)
  if (all.length > 1 || all[0] !== part) return all.flatMap(columnsOfPart)
  // Of what is kept of a part one knows how far it reaches.
  if (part.cut?.some(({ keep }) => keep))
    return partBoxes(part).map(
      ({ min: [w, s, low], max: [e, n, high] }) =>
      column([[w, s], [e, s], [e, n], [w, n]], low, high), // prettier-ignore
    )
  return piecesOf(part).flatMap((points) => {
    const there = points.map((point) => turnedPart(part, point))
    const heights = there.map(([, , z]) => z)
    const outline = hull(there.map(([x, y]): P2 => [x, y]))
    // As thin as a line: nothing gets into it.
    if (outline.length < 3) return []
    return [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
      [1, ...(mirror.includes('y') ? [-1] : [])].map((my) =>
        column(
          outline.map(([x, y]): P2 => [x * mx, y * my]),
          Math.min(...heights),
          Math.max(...heights),
        ),
      ),
    )
  })
}

/** Points around each piece of a part, before it is turned and put in its place. */
function piecesOf(part: Part): P3[][] {
  const { thick = 0.02 } = part
  switch (part.shape) {
    case 'tube': {
      const strip = stripOf(part)
      if (strip) return (part.closed ? [...strip, strip[0]!] : strip).slice(1).map((row, i) => [...strip[i]!, ...row])
      const { line, size, shares } = tubeOf(part)
      const half = (Math.max(...size) / 2) * (part.widths ? Math.max(...shares) : 1)
      const feet = feetOf(part, line)
      return stretches(part.closed && line.length > 2 ? [...line, line[0]!] : line).map((points) =>
        points.flatMap((point) => aboveFoot(cube(point, half), point, half, feet)),
      )
    }
    case 'outline': {
      const deep = Array.isArray(thick) ? thick[0] : thick
      const outline = (part.smooth ? curved(part.outline ?? [], true, 240) : (part.outline ?? [])) as P2[]
      if (part.flat) return [outline.flatMap(([a, b]): P3[] => [[a, b, 0], [a, b, deep]])] // prettier-ignore
      // Upright it may be an arch or a gable: under it there is room.
      const isTilted = Math.abs(turnedPart({ ...part, at: [0, 0, 0] }, [1, 0, 0])[2]) > 0.02
      return strips(outline, part.holes ?? [], isTilted).map((strip) => strip.flatMap(([a, b]): P3[] => [[a, -deep / 2, b], [a, deep / 2, b]])) // prettier-ignore
    }
    case 'sheet': {
      const { rows, thick: cloth } = sheetOf(part)
      const step = Math.max(1, Math.floor((rows[0]!.length - 1) / 8))
      return rows.slice(1).flatMap((row, n) =>
        Array.from({ length: Math.ceil((row.length - 1) / step) }, (_, i) => {
          const ends = [i * step, Math.min(row.length, (i + 1) * step + 1)] as const
          return [...rows[n]!.slice(...ends), ...row.slice(...ends)].flatMap((point) => cube(point, cloth / 2))
        }),
      )
    }
    case 'roof': {
      const [, , high] = partSize(part)
      const deep = part.thick === undefined ? undefined : Math.min(high, Array.isArray(thick) ? thick[0] : thick)
      return slopesOf(part).slopes.flatMap((slope) =>
        [0, 0.25, 0.5, 0.75].flatMap((from): P3[][] => {
          const band = between(slope, from, from + 0.25)
          if (band.length < 3) return []
          const rise = high - (deep ?? 0)
          return [
            band.flatMap(([x, y, h]): P3[] => [
              [x, y, deep === undefined ? 0 : h * rise],
              [x, y, h * rise + (deep ?? 0)],
            ]),
          ]
        }),
      )
    }
    case 'hull': {
      const faces = hullOf(part.points ?? [])
      const [low, high] = [Math.min, Math.max].map((pick) => pick(...faces.flat().map(([, , z]) => z))) as P2
      const count = Math.min(14, Math.ceil((high - low) / PIECE)) || 0
      const at = (i: number) => low + ((high - low) * i) / count
      return Array.from({ length: count }, (_, i) => faces.flatMap((face) => between(face, at(i), at(i + 1))))
    }
    case 'body': {
      const rings = (part.sections ?? []).map(([z = 0, w = 0, d = 0, x = 0, y = 0]) => ring(w, d, z, [x, y]))
      return rings.slice(1).map((one, i) => [...rings[i]!, ...one])
    }
    default:
      return slices(part)
  }
}

/** What of a flat face lies between these two heights. */
function between(slope: P3[], low: number, high: number): P3[] {
  const cut = (points: P3[], at: number, side: 1 | -1): P3[] =>
    points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length]!
      const [from, to] = [(p[2] - at) * side, (q[2] - at) * side]
      const own = from >= 0 ? [p] : []
      return from * to >= 0 ? own : [...own, p.map((v, k) => v + ((q[k]! - v) * from) / (from - to)) as P3]
    })
  return cut(cut(slope, low, 1), high, -1)
}

/**
 * What an upright outline fills, in pieces from left to right: cut at its corners, and between these where an
 * edge slopes, or all of it does. Above and below a gap, a gate in a wall or a hole, are two of them.
 */
function strips(outline: P2[], holes: P2[][], isTilted: boolean): P2[][] {
  // Four corners and less have no room under them.
  if (outline.length < 5 && !holes.length) return [outline]
  const edges = [outline, ...holes].flatMap((ring) =>
    ring.map((p, i): [P2, P2] => {
      const q = ring[(i + 1) % ring.length]!
      return p[0] < q[0] ? [p, q] : [q, p]
    }),
  )
  const corners = edges.flat().map(([a]) => a).sort((a, b) => a - b) // prettier-ignore
  const [left, right] = [corners[0]!, corners.at(-1)!]
  let least = NARROW
  /** How many are left when none is nearer to the one before. */
  const kept = () => corners.reduce(([n, last], at): P2 => (at - last < least ? [n, last] : [n + 1, at]), [0, left] as P2)[0] // prettier-ignore
  while (kept() > MOST_CORNERS) least *= 1.5
  const cuts = [left]
  for (const at of corners) {
    const last = cuts.at(-1)!
    if (at - last < least && at !== right) continue
    // The last piece is not narrower either.
    if (at === right && at - last < least && cuts.length > 1) cuts.pop()
    const from = cuts.at(-1)!
    const middle = (from + at) / 2
    const isSlope = edges.some(([[a, low], [b, high]]) => a <= middle && b > middle && Math.abs(high - low) > 0.02)
    const count = Math.min(14, Math.ceil((at - from) / (isSlope ? SLOPE : isTilted ? PIECE : Infinity)) || 1)
    for (let i = 1; i <= count; i++) cuts.push(from + ((at - from) * i) / count)
    if (at === right) break
  }
  return cuts.slice(1).flatMap((to, i) => {
    const from = cuts[i]!
    const middle = (from + to) / 2
    const met = edges
      .filter(([[a], [b]]) => a <= middle && b > middle)
      .map(([p, q]) => {
        const at = (x: number) => p[1] + ((q[1] - p[1]) * (Math.min(q[0], Math.max(p[0], x)) - p[0])) / (q[0] - p[0])
        return { middle: at(middle), from: at(from), to: at(to) }
      })
      .sort((one, other) => one.middle - other.middle)
    return met.flatMap((low, k): P2[][] => {
      const high = met[k + 1]
      return k % 2 || !high ? [] : [[[from, low.from], [to, low.to], [to, high.to], [from, high.from]]] // prettier-ignore
    })
  })
}

/** A part with a size, cut where it is round upwards or leans: there each piece fills something else. */
function slices(part: Part): P3[][] {
  const [w, d, h] = partSize(part)
  const round = ['cylinder', 'sphere', 'cone', 'turned'].includes(part.shape)
  const { top = 1 } = part
  /** Into how many, along one of its sides: what lies flat or stands upright stays whole. */
  const cuts = (way: P3, length: number) => {
    const up = Math.abs(turnedPart({ ...part, at: [0, 0, 0] }, way)[2])
    return up < 0.02 || up > 0.999 ? 1 : Math.min(14, Math.ceil(length / PIECE))
  }
  const layers = Math.max(cuts([0, 0, 1], h), ['sphere', 'cone'].includes(part.shape) ? 4 : 1)
  /** How wide it is at this share of its height. */
  const wide = (k: number) => {
    if (part.shape === 'sphere' && part.half) return Math.sqrt(Math.max(0, 1 - k ** 2))
    if (part.shape === 'sphere') return Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2))
    if (part.shape === 'cone') return 1 - k
    return part.shape === 'box' || part.shape === 'cylinder' ? 1 + (top - 1) * k : 1
  }
  const between = (count: number) => Array.from({ length: count }, (_, i) => [i / count, (i + 1) / count] as const)
  if (round) {
    return between(layers).map((ends) => ends.flatMap((k) => ring(w * wide(k), d * wide(k), h * k)))
  }
  const [columns, rows] = [cuts([1, 0, 0], w), cuts([0, 1, 0], d)]
  return between(layers).flatMap((ks) =>
    between(columns).flatMap((us) =>
      between(rows).map((vs) =>
        ks.flatMap((k) =>
          us.flatMap((u) => vs.map((v): P3 => [(u - 0.5) * w * wide(k), (v - 0.5) * d * wide(k), h * k])),
        ),
      ),
    ),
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

/** A line in stretches about a piece long, each with all of its points: short ones go together, long ones are cut. */
function stretches(line: P3[]): P3[][] {
  const long = line.slice(1).reduce((sum, p, i) => sum + apart(line[i]!, p), 0)
  const piece = Math.max(PIECE, long / MOST)
  const out: P3[][] = []
  let open = line.slice(0, 1)
  for (const point of line.slice(1)) {
    const last = open.at(-1)!
    const steps = Math.max(1, Math.round(apart(last, point) / piece))
    for (let step = 1; step <= steps; step++) {
      const next = point.map((v, k) => last[k]! + ((v - last[k]!) * step) / steps) as P3
      open.push(next)
      if (apart(open[0]!, next) < piece * 0.9) continue
      out.push(open)
      open = [next]
    }
  }
  return open.length > 1 || !out.length ? [...out, open] : out
}

const apart = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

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
