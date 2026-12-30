/** How much there is of a part and where its middle is: cubic metres from the same skins that are drawn and cut. */
import { cross, dot, minus, unit } from './carve.js'
import { partSize, turnedPart } from './catalog.js'
import { cutFaces } from './cuts.js'
import { endWays, expanded, sheetOf, slopesOf, tubeOf } from './expand.js'
import type { P2, P3, Part } from './schema.js'
import { isSolid, skinOf } from './solids.js'

interface Volume {
  /** Cubic metres. */
  volume: number
  /** Its faces, each as an arrow out of it as long as the face is large: so their sizes are known when it is stretched, too. */
  skin: P3[]
  /** The middle of it. */
  center: P3
}
type Ring = readonly P3[]

const middleOf = (points: Ring): P3 =>
  [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k]!, 0) / points.length) as P3
const plus = (a: P3, b: P3, by = 1): P3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by]

/** What is within a closed skin. In one loop, for a basket of fruit has thousands of faces. */
function within(rings: readonly Ring[]): Volume {
  let [volume, x, y, z] = [0, 0, 0, 0]
  const skin: P3[] = []
  for (const ring of rings) {
    const [a] = ring as [P3]
    const way: P3 = [0, 0, 0]
    for (let i = 2; i < ring.length; i++) {
      const [b, c] = [ring[i - 1]!, ring[i]!]
      const out = cross(minus(b, a), minus(c, a))
      for (const k of [0, 1, 2] as const) way[k] += out[k] / 2
      // From the origin to the triangle: those on the far side count, those on the near side are taken off.
      const one = dot(a, out) / 6
      volume += one
      x += one * (a[0] + b[0] + c[0])
      y += one * (a[1] + b[1] + c[1])
      z += one * (a[2] + b[2] + c[2])
    }
    skin.push(way)
  }
  // Inside out it is as large.
  return {
    volume: Math.abs(volume),
    skin,
    center: volume ? [x / volume / 4, y / volume / 4, z / volume / 4] : [0, 0, 0],
  }
}

/** Corners of a round rod: twelve, so far out that the way around them is as long as the circle. */
const ROUND = Array.from({ length: 12 }, (_, i): P2 => {
  const [angle, far] = [(i / 12) * 2 * Math.PI, Math.PI / 24 / Math.sin(Math.PI / 12)]
  return [Math.cos(angle) * far, Math.sin(angle) * far]
})
const STRIP: P2[] = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] // prettier-ignore

interface Section {
  size: number
  /** That of a cornice is beside the line it goes along. */
  middle: P2
  /** How far it spreads around that: across, up, and both together. */
  spread: P3
}
function sectionOf(corners: P2[]): Section {
  const sums = [0, 0, 0, 0, 0, 0] as [number, number, number, number, number, number]
  for (const [i, [a, b]] of corners.entries()) {
    const [c, d] = corners[(i + 1) % corners.length]!
    const own = (a * d - c * b) / 2
    const all = [1, (a + c) / 3, (b + d) / 3, (a * a + a * c + c * c) / 6, (b * b + b * d + d * d) / 6, (2 * a * b + a * d + c * b + 2 * c * d) / 12] // prettier-ignore
    for (const [k, one] of all.entries()) sums[k]! += own * one
  }
  const [size, x, y, xx, yy, xy] = sums
  if (!size) return { size, middle: [0, 0], spread: [0, 0, 0] }
  const middle: P2 = [x / size, y / size]
  return {
    size: Math.abs(size),
    middle,
    spread: [xx / size - middle[0] ** 2, yy / size - middle[1] ** 2, xy / size - middle[0] * middle[1]],
  }
}

/** A straight piece of a line, between two of its points, and which way is across and up there. */
interface Stretch {
  from: number
  to: number
  way: P3
  long: number
  across: P3
  up: P3
}
/** A strip stands upright as far as it can, as `src/build/shapes.ts` draws it. */
function stretchesOf(line: P3[], closed: boolean, isStrip: boolean): Stretch[] {
  const all: Stretch[] = []
  for (const [from, p] of line.entries()) {
    const to = (from + 1) % line.length
    const step = minus(line[to]!, p)
    const long = Math.sqrt(dot(step, step))
    if (!long || !(closed || to)) continue
    const way = unit(step)
    const before = all.at(-1)
    let side = before?.up ?? (Math.abs(way[2]) > 0.95 ? ([1, 0, 0] as P3) : ([0, 0, 1] as P3))
    if (isStrip && Math.abs(way[2]) < 0.9) side = [0, 0, 1]
    // Turned by a right angle, what was up is along the way now.
    if (Math.abs(dot(side, way)) > 0.999) side = before?.way ?? [1, 0, 0]
    const up = unit(plus(side, way, -dot(side, way)))
    all.push({ from, to, way, long, across: cross(up, way), up })
  }
  return all
}

/**
 * A rod, a strip or a profile: straight pieces, mitred where two of them meet. Each is as long as the line that the middle of
 * its cross-section goes, and each of its sides as that side.
 */
function tube(part: Part): Volume {
  const { line, size, shares } = tubeOf(part)
  const { profile, thick, closed = false } = part
  const isStrip = Array.isArray(thick) || profile !== undefined
  const corners = profile?.map(([a, b]): P2 => [a - 0.5, b - 0.5]) ?? (isStrip ? STRIP : ROUND)
  const [w, h] = size
  const section = corners.map(([a, b]): P2 => [a * w, b * h])
  const round: Section = { size: (Math.PI / 4) * w * h, middle: [0, 0], spread: [(w * w) / 16, (h * h) / 16, 0] }
  const { size: large, middle, spread } = isStrip ? sectionOf(section) : round
  const pieces = stretchesOf(line, closed, isStrip)
  const ends = closed || line.length < 2 ? undefined : endWays(part, line)
  const skin: P3[] = []
  let [volume, center]: [number, P3] = [0, [0, 0, 0]]
  for (const [n, { from: i, to: j, way, long, across, up }] of pieces.entries()) {
    const [last, next] = [
      pieces[n - 1] ?? (closed ? pieces.at(-1) : undefined),
      pieces[n + 1] ?? (closed ? pieces[0] : undefined),
    ]
    const beside = ([a, b]: P2) => plus(plus([0, 0, 0], across, a), up, b)
    const [thin, wide] = [shares[i]!, shares[j]!]
    /** The planes it goes to: between this piece and the other, or where the tube is cut off. */
    const [begin, finish] = [last ? unit(plus(way, last.way)) : ends?.[0], next ? unit(plus(way, next.way)) : ends?.[1]]
    /** How much further than the line it goes there. */
    const further = (off: P3, joint: P3 | undefined, share: number) =>
      joint ? (-dot(off, joint) * share) / Math.max(1 / 3, dot(way, joint)) : 0
    const reach = (off: P3) => [further(off, begin, thin), long + further(off, finish, wide)] as const
    const off = beside(middle)
    const [from, to] = reach(off)
    const sum = thin * thin + thin * wide + wide * wide
    const own = (large * Math.max(0, to - from) * sum) / 3
    // Nearer to its thicker end.
    const share = sum ? (thin * thin + 2 * thin * wide + 3 * wide * wide) / (4 * sum) : 0.5
    const about = thin + (wide - thin) * share
    // Around a corner there is more of it on the outer side.
    const [right, above] = ([[1, 0], [0, 1]] as P2[]).map((one) => { const [begins, ends] = reach(beside(one)); return ends - begins - long }) as P2 // prettier-ignore
    const more = own ? about ** 2 / (to - from) : 0
    const outer = beside([(spread[0] * right + spread[2] * above) * more, (spread[2] * right + spread[1] * above) * more]) // prettier-ignore
    const there = plus(plus(plus(line[i]!, way, from + (to - from) * share), off, about), outer)
    volume += own
    center = plus(center, there, own)
    for (const [k, [a, b]] of section.entries()) {
      const [c, d] = section[(k + 1) % section.length]!
      const [begins, ends] = reach(beside([(a + c) / 2, (b + d) / 2]))
      const edge = cross(beside([c - a, d - b]), way)
      skin.push(plus([0, 0, 0], edge, (Math.max(0, ends - begins) * (thin + wide)) / 2))
    }
    if (!last) skin.push(plus([0, 0, 0], way, large * thin * thin))
    if (!next) skin.push(plus([0, 0, 0], way, large * wide * wide))
  }
  return { volume, skin, center: volume ? plus([0, 0, 0], center, 1 / volume) : center }
}

/** A cloth or a shell: as large as its middle, everywhere as thick. */
function sheet(part: Part): Volume {
  const { rows, thick } = sheetOf(part)
  let [volume, middle]: [number, P3] = [0, [0, 0, 0]]
  const skin: P3[] = []
  const last = [rows.length - 2, rows[0]!.length - 2]
  for (const [n, row] of rows.slice(1).entries())
    for (const [i, q] of row.slice(1).entries()) {
      const [a, b, d] = [rows[n]![i]!, rows[n]![i + 1]!, row[i]!]
      for (const corners of [
        [a, b, q],
        [a, q, d],
      ] as const) {
        const way = cross(minus(corners[1], corners[0]), minus(corners[2], corners[0]))
        const own = (Math.sqrt(dot(way, way)) / 2) * thick
        volume += own
        middle = plus(middle, middleOf(corners), own)
        // Its front and its back.
        skin.push(way)
      }
      const out = unit(cross(minus(b, a), minus(d, a)))
      const rim: [boolean, P3, P3][] = [[!n, a, b], [n === last[0], d, q], [!i, a, d], [i === last[1], b, q]] // prettier-ignore
      for (const [isEnd, from, to] of rim) if (isEnd) skin.push(plus([0, 0, 0], cross(minus(to, from), out), thick))
    }
  return { volume, skin, center: volume ? plus([0, 0, 0], middle, 1 / volume) : middle }
}

/** What is below its slopes, or with `thick` only the slopes themselves, open below. */
function roof(part: Part): Volume {
  const size = partSize(part)
  const { thick } = part
  const { slopes, edge } = slopesOf({ ...part, size })
  const deep = thick === undefined ? undefined : Math.min(size[2] * 0.9, Array.isArray(thick) ? thick[0] : thick)
  const rise = size[2] - (deep ?? 0)
  const top = ([x, y, h]: P3): P3 => [x, y, h * rise + (deep ?? 0)]
  const under = ([x, y, h]: P3): P3 => [x, y, deep === undefined ? 0 : h * rise]
  return within([
    ...slopes.flatMap((slope) => [slope.map(top), slope.map(under).toReversed()]),
    ...edge.map((from, i) => {
      const to = edge[(i + 1) % edge.length]!
      return [under(from), under(to), top(to), top(from)]
    }),
  ])
}

/** Share of its box that a cushion fills, whose sides bulge by a power of 4.5. */
const CUSHION = 0.84

/** Of a plain shape around its own origin; of a finished thing its whole box. Letters have none. */
function own(part: Part): Volume | undefined {
  if (isSolid(part.shape)) {
    if (!part.cut?.length) return within(skinOf(part).map((face) => face.map(({ at }) => at)))
    const { positions } = cutFaces(part)
    return within(Array.from({ length: positions.length / 3 }, (_, i) => positions.slice(3 * i, 3 * i + 3)))
  }
  if (part.shape === 'tube') return tube(part)
  if (part.shape === 'sheet') return sheet(part)
  if (part.shape === 'roof') return roof(part)
  if (part.shape !== 'cushion' && part.shape !== 'piece') return undefined
  const [w, d, h] = partSize(part)
  const share = part.shape === 'cushion' ? CUSHION : 1
  const skin: P3[] = [[2 * d * h * share, 0, 0], [0, 2 * w * h * share, 0], [0, 0, 2 * w * d * share]] // prettier-ignore
  return { volume: w * d * h * share, skin, center: [0, 0, h / 2] }
}

/** One shape of a part, and which it is: a wheel has a tyre, a rim, spokes and a hub. */
export interface ShapeVolume {
  part: Part
  /** Cubic metres. */
  volume: number
  /** Square metres of its skin. */
  area: number
  /** The middle of it. */
  center: P3
}

/** All shapes of a part with its copies, in the frame of the piece, when that is stretched as much as this. */
export function volumesOf(part: Part, stretch: P3 = [1, 1, 1]): ShapeVolume[] {
  const [sx, sy, sz] = stretch
  const all = sx * sy * sz
  const isEven = sx === sy && sy === sz
  const large = (skin: P3[], by: (way: P3) => P3) =>
    skin.reduce((sum, way) => {
      const [x, y, z] = by(way)
      return sum + Math.sqrt(x * x + y * y + z * z)
    }, 0)
  // Copies differ by where they are and how they are turned, nothing else.
  const known = new Map<string, Volume | undefined>()
  return expanded(part).flatMap((one): ShapeVolume[] => {
    const { at: _, rotate, cut, ...shape } = one
    const key = cut?.length ? undefined : JSON.stringify(shape)
    const here = key !== undefined && known.has(key) ? known.get(key) : own(one)
    if (key !== undefined) known.set(key, here)
    if (!here?.volume) return []
    const area = isEven
      ? large(here.skin, (way) => way) * sx * sx
      : large(here.skin, (way) => {
          const [x, y, z] = turnedPart({ shape: one.shape, rotate }, way)
          return [x * sy * sz, y * sx * sz, z * sx * sy]
        })
    const [x, y, z] = turnedPart(one, here.center)
    const { mirror = '' } = one
    return [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
      [1, ...(mirror.includes('y') ? [-1] : [])].map((my): ShapeVolume => ({
        part: one,
        volume: here.volume * all,
        area,
        center: [x * mx * sx, y * my * sy, z * sz],
      })),
    )
  })
}
