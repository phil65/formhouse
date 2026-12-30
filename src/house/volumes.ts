/** How much there is of a part and where its middle is: cubic metres from the same skins that are drawn and cut. */
import { cross, dot, minus } from './carve.js'
import { partSize, turnedPart } from './catalog.js'
import { cutFaces } from './cuts.js'
import { expanded, sheetOf, slopesOf, tubeOf } from './expand.js'
import { area as flatArea } from './plan.js'
import type { P2, P3, Part } from './schema.js'
import { isSolid, skinOf } from './solids.js'

export interface Volume {
  /** Cubic metres. */
  volume: number
  /** Square metres of its skin. */
  area: number
  /** The middle of it. */
  center: P3
}

/** Those together, as one. */
function together(all: readonly Volume[]): Volume {
  const volume = all.reduce((sum, one) => sum + one.volume, 0)
  const along = (k: 0 | 1 | 2) => all.reduce((sum, one) => sum + one.volume * one.center[k], 0)
  const skin = all.reduce((sum, one) => sum + one.area, 0)
  return {
    volume,
    area: skin,
    center: volume > 0 ? [along(0) / volume, along(1) / volume, along(2) / volume] : [0, 0, 0],
  }
}
const middleOf = (points: readonly P3[]): P3 =>
  [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k]!, 0) / points.length) as P3

const areaOf = (a: P3, b: P3, c: P3) => {
  const way = cross(minus(b, a), minus(c, a))
  return Math.sqrt(dot(way, way)) / 2
}

const trianglesIn = (corners: readonly P3[]): [P3, P3, P3][] =>
  corners.slice(2).map((c, i) => [corners[0]!, corners[i + 1]!, c])

/** What is within a closed skin. In one loop, for a basket of fruit has thousands of faces. */
function within(rings: readonly (readonly P3[])[]): Volume {
  let [volume, area, x, y, z] = [0, 0, 0, 0, 0]
  for (const ring of rings) {
    const [a] = ring as [P3]
    for (let i = 2; i < ring.length; i++) {
      const [b, c] = [ring[i - 1]!, ring[i]!]
      // From the origin to the triangle: those on the far side count, those on the near side are taken off.
      const one = dot(a, cross(b, c)) / 6
      volume += one
      area += areaOf(a, b, c)
      x += one * (a[0] + b[0] + c[0])
      y += one * (a[1] + b[1] + c[1])
      z += one * (a[2] + b[2] + c[2])
    }
  }
  return { volume, area, center: volume > 0 ? [x / volume / 4, y / volume / 4, z / volume / 4] : [0, 0, 0] }
}

/** All the way round. */
const lengthOf = (ring: P2[]) =>
  ring.reduce((sum, [x, y], i) => sum + Math.hypot(x - ring.at(i - 1)![0], y - ring.at(i - 1)![1]), 0)

/** Of a round rod, or a strip: between two points of its line it changes evenly. */
function tube(part: Part): Volume {
  const { line, size, shares } = tubeOf(part)
  const { profile, thick, closed } = part
  const share = profile ? Math.abs(flatArea(profile)) : Array.isArray(thick) ? 1 : Math.PI / 4
  const across = share * size[0] * size[1]
  const around = profile ? lengthOf(profile.map(([a, b]) => [a * size[0], b * size[1]])) : (Array.isArray(thick) ? 2 : Math.PI / 2) * (size[0] + size[1]) // prettier-ignore
  const next = closed ? [...line.slice(1), line[0]!] : line.slice(1)
  return together(
    next.map((to, i) => {
      const [from, a, b] = [line[i]!, shares[i]!, shares[(i + 1) % shares.length]!]
      const length = Math.hypot(...minus(to, from))
      const sum = a * a + a * b + b * b
      // Nearer to its thicker end.
      const way = sum ? (a * a + 2 * a * b + 3 * b * b) / (4 * sum) : 0.5
      return {
        volume: (across * length * sum) / 3,
        area: (around * length * (a + b)) / 2,
        center: from.map((v, k) => v + (to[k]! - v) * way) as P3,
      }
    }),
  )
}

/** A cloth or a shell: as large as its middle, everywhere as thick. */
function sheet(part: Part): Volume {
  const { rows, thick } = sheetOf(part)
  return together(
    rows.slice(1).flatMap((row, n) =>
      row.slice(1).flatMap((_, i) =>
        trianglesIn([rows[n]![i]!, rows[n]![i + 1]!, row[i + 1]!, row[i]!]).map((corners) => {
          const one = areaOf(...corners)
          return { volume: one * thick, area: 2 * one, center: middleOf(corners) }
        }),
      ),
    ),
  )
}

/** Below its slopes, or with `thick` only the slopes themselves, which are as high upright everywhere. */
function roof(part: Part): Volume {
  const [, , high] = partSize(part)
  const { thick } = part
  const deep = thick === undefined ? undefined : Math.min(high * 0.9, Array.isArray(thick) ? thick[0] : thick)
  return together(
    slopesOf({ ...part, size: partSize(part) }).slopes.flatMap((slope) =>
      trianglesIn(slope.map(([x, y, h]): P3 => [x, y, h * (high - (deep ?? 0))])).map((corners) => {
        const [flat, slant] = [flatArea(corners.map(([x, y]) => [x, y])), areaOf(...corners)]
        const [x, y, h] = middleOf(corners)
        if (deep !== undefined) return { volume: flat * deep, area: 2 * slant, center: [x, y, h + deep / 2] as P3 }
        // A prism with a slanted top: more of it is where that is high.
        const along = (k: 0 | 1 | 2) => (h ? corners.reduce((sum, p) => sum + p[k] * (p[2] + 3 * h), 0) / (12 * h) : 0)
        return { volume: flat * h, area: slant + flat, center: [along(0), along(1), along(2) / 2] as P3 }
      }),
    ),
  )
}

/** Share of its box that a cushion fills, whose sides bulge by a power of 4.5. */
const CUSHION = 0.84

/** Of a plain shape around its own origin; of a finished thing its whole box. Letters have none. */
function own(part: Part): Volume | undefined {
  if (isSolid(part.shape)) {
    if (!part.cut?.length) return within(skinOf(part).map((face) => face.map(({ at }) => at)))
    const { positions } = cutFaces(part)
    return within(Array.from({ length: positions.length / 3 }, (_, i) => positions.slice(3 * i, 3 * i + 3) as [P3, P3, P3])) // prettier-ignore
  }
  if (part.shape === 'tube') return tube(part)
  if (part.shape === 'sheet') return sheet(part)
  if (part.shape === 'roof') return roof(part)
  if (part.shape !== 'cushion' && part.shape !== 'piece') return undefined
  const [w, d, h] = partSize(part)
  const share = part.shape === 'cushion' ? CUSHION : 1
  return { volume: w * d * h * share, area: 2 * (w * d + w * h + d * h) * share, center: [0, 0, h / 2] }
}

/** The volume of one shape of a part, and which it is: a wheel has a tyre, a rim, spokes and a hub. */
export interface ShapeVolume extends Volume {
  part: Part
}

/** All shapes of a part with its copies, in the frame of the piece. */
export function volumesOf(part: Part): ShapeVolume[] {
  // Copies differ by where they are and how they are turned, nothing else.
  const known = new Map<string, Volume | undefined>()
  return expanded(part).flatMap((one): ShapeVolume[] => {
    const { at: _, rotate: __, cut, ...shape } = one
    const key = cut?.length ? undefined : JSON.stringify(shape)
    const here = key !== undefined && known.has(key) ? known.get(key) : own(one)
    if (key !== undefined) known.set(key, here)
    if (!here?.volume) return []
    const [x, y, z] = turnedPart(one, here.center)
    const { mirror = '' } = one
    return [1, ...(mirror.includes('x') ? [-1] : [])].flatMap((mx) =>
      [1, ...(mirror.includes('y') ? [-1] : [])].map((my): ShapeVolume => ({
        ...here,
        part: one,
        center: [x * mx, y * my, z],
      })),
    )
  })
}
