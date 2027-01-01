/** Flat polygons cut by half-planes: what is drawn and what is counted cut the same way. */
import { area } from './plan.js'
import type { P2, Rect } from './schema.js'

/** A half-plane: a linear function, not negative inside. */
export type Half = (p: P2) => number

const EPS = 1e-6

/** The part of a polygon where these values, one for each corner, are not negative. */
function kept(polygon: P2[], values: number[]): P2[] {
  const out: P2[] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!
    const j = (i + 1) % polygon.length
    const b = polygon[j]!
    const [da, db] = [values[i]!, values[j]!]
    if (da >= 0) out.push(a)
    if (da * db < 0) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}

/** Keeps the part of a polygon inside a half-plane, for pieces that are drawn: without slivers, `inside` in metres. */
export function clip(polygon: P2[], inside: Half): P2[] {
  const out = kept(
    polygon,
    polygon.map((p) => {
      const v = inside(p)
      return Math.abs(v) < EPS ? 0 : v
    }),
  )
  return Math.abs(area(out)) > EPS ? out : []
}

/** The same as it is, for measuring: an edge that only touches is left as a line, and `inside` may be anything linear. */
export const clipExactly = (polygon: P2[], inside: Half): P2[] => kept(polygon, polygon.map(inside))

export function clipAll(polygon: P2[], region: Half[]): P2[] {
  let out = polygon
  for (const half of region) {
    if (out.length === 0) break
    out = clip(out, half)
  }
  return out
}

/** A convex polygon without a convex region, as convex pieces. */
export function subtract(polygon: P2[], region: Half[]): P2[][] {
  if (!region.length || clipAll(polygon, region).length === 0) return [polygon]
  const pieces: P2[][] = []
  let rest = polygon
  for (const half of region) {
    const outside = clip(rest, (p) => -half(p))
    if (outside.length) pieces.push(outside)
    rest = clip(rest, half)
    if (rest.length === 0) break
  }
  return pieces
}

export function subtractEach(polygons: P2[][], region: Half[]): P2[][] {
  const out: P2[][] = []
  for (const polygon of polygons) for (const piece of subtract(polygon, region)) out.push(piece)
  return out
}

/** The edges of a convex polygon as half-planes; `inset` moves them inwards. */
export function edges(polygon: P2[], inset: (a: P2, b: P2) => number = () => 0): Half[] {
  const points = counterClockwise(polygon)
  return points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length]!
    const l = Math.sqrt((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2)
    if (l < EPS) return []
    const by = inset(a, b)
    return [(p: P2) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l - by]
  })
}

export function inset(polygon: P2[], by: number | ((a: P2, b: P2) => number)): P2[] {
  return clipAll(polygon, edges(polygon, typeof by === 'number' ? () => by : by))
}

export function rect(x0: number, y0: number, x1: number, y1: number): P2[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]
}

export function rectOutline(r: Rect): P2[] {
  return rect(...r)
}

export function counterClockwise(polygon: P2[]): P2[] {
  return area(polygon) < 0 ? polygon.toReversed() : polygon
}

/** All of them together, in square metres. */
export const areaOf = (polygons: P2[][]): number => polygons.reduce((sum, one) => sum + Math.abs(area(one)), 0)
