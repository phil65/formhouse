/** The land a finished house occupies, including the thickness of its outside walls. */
import { areaOf, clipAll, edges, rect, subtractEach } from '../house/clipping.js'
import { convexPieces, cross2 } from '../house/convex.js'
import { area, bounds, convexHull2D, pointInPolygon } from '../house/plan.js'
import type { House, P2, Rect } from '../house/schema.js'
import { corners } from './box.js'
import { reach } from './dice.js'
import { farFromPolys } from './grades.js'
import { nearestOn } from './ground.js'
import { houseGroundFootprint } from './layouts/plots.js'
import type { Box, Plot, Region } from './schema.js'
import { crossOf } from './ways.js'

type Edge = [P2, P2]
const EPS = 1e-6

export function apart([w, s, e, n]: Rect, [l, b, r, t]: Rect): boolean {
  return w > r || l > e || s > t || b > n
}

const sides = (poly: P2[]) => poly.map((p, i): Edge => [p, poly[(i + 1) % poly.length]!])

/** In a disjoint tiling an internal edge has a mate running the other way, possibly in several stretches. */
function outer(pieces: P2[][]): Edge[] {
  const all = pieces.flatMap(sides)
  return all.flatMap(([a, b]) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1]
    const len = reach(dx, dy)
    if (len < EPS) return []
    const along = ([x, y]: P2) => ((x - a[0]) * dx + (y - a[1]) * dy) / len
    const point = (d: number): P2 => [a[0] + (dx * d) / len, a[1] + (dy * d) / len]
    let spans = [[0, len] as P2]
    for (const [p, q] of all) {
      if (Math.abs(cross2(a, b, p)) > EPS * len || Math.abs(cross2(a, b, q)) > EPS * len) continue
      const from = along(q),
        to = along(p)
      if (to <= from || to <= 0 || from >= len) continue
      spans = spans
        .flatMap(([l, r]): P2[] => [
          [l, Math.min(r, from)],
          [Math.max(l, to), r],
        ])
        .filter(([l, r]) => r - l > EPS)
      if (!spans.length) break
    }
    return spans.map(([l, r]): Edge => [point(l), point(r)])
  })
}

// Two disjoint tiles can be drawn as one when their convex hull adds no ground.
function joined(pieces: P2[][]): P2[][] {
  const tiles = pieces.map((poly) => ({ poly, box: bounds(poly), size: area(poly) }))
  for (let i = 0; i < tiles.length; i++) {
    const a = tiles[i]!
    for (let j = i + 1; j < tiles.length; j++) {
      const b = tiles[j]!
      if (apart(a.box, b.box)) continue
      const poly = convexHull2D([...a.poly, ...b.poly])
      if (Math.abs(area(poly) - a.size - b.size) > 1e-8) continue
      a.poly = poly
      a.size += b.size
      a.box = bounds(poly)
      tiles.splice(j, 1)
      j = i
    }
  }
  return tiles.map((t) => t.poly)
}

export function groundOf(plot: Plot, house: House): Region | undefined {
  const pieces: P2[][] = []
  const cuts: { box: Rect; planes: ReturnType<typeof edges> }[] = []
  for (const poly of houseGroundFootprint(plot, house).flatMap((poly) => convexPieces(poly))) {
    if (area(poly) <= EPS) continue
    const box = bounds(poly)
    let rest = [poly]
    for (const cut of cuts) {
      if (!apart(box, cut.box)) rest = subtractEach(rest, cut.planes)
      if (!rest.length) break
    }
    if (!rest.length) continue
    pieces.push(...rest)
    cuts.push({ box, planes: edges(poly) })
  }
  if (!pieces.length) return
  const size = areaOf(pieces)
  const points = pieces.flat()
  const hull = convexHull2D(points)
  // Most rooms and their four walls make one rectangle.
  const tiles = Math.abs(area(hull) - size) < EPS ? [hull] : joined(pieces)
  return { id: plot.id, height: plot.height, bounds: bounds(points), area: size, pieces: tiles, edges: outer(tiles) }
}

export function nearGround(regions: readonly Region[] | undefined, p: P2, margin: number): boolean {
  const [x, y] = p
  return !!regions?.some(
    ({ bounds: [w, s, e, n], pieces }) =>
      x >= w - margin &&
      x <= e + margin &&
      y >= s - margin &&
      y <= n + margin &&
      farFromPolys(pieces, p, margin) < margin,
  )
}

export function regionAt(regions: readonly Region[] | undefined, p: P2): Region | undefined {
  const [x, y] = p
  return regions?.find(
    ({ bounds: [w, s, e, n], pieces }) =>
      x >= w - EPS && x <= e + EPS && y >= s - EPS && y <= n + EPS && farFromPolys(pieces, p, EPS) <= EPS,
  )
}

export function occupies(region: Region, box: Box): boolean {
  const ring = corners(box)
  if (apart(region.bounds, bounds(ring))) return false
  const cut = edges(ring)
  return region.pieces.some((poly) => clipAll(poly, cut).length > 0)
}

/** The translations for which two convex pieces intersect form the convex hull of their corner differences.
 * If none of the space left lies within half a metre of zero, the overlap is deeper even across seams. */
export function deepOverlap(a: Region, b: Region): boolean {
  if (apart(a.bounds, b.bounds)) return false
  // The axis-aligned bounds alone may give a translation that separates the two.
  for (const [lo, hi] of [
    [0, 2],
    [1, 3],
  ] as const)
    if (a.bounds[hi] - b.bounds[lo] <= 0.5 || b.bounds[hi] - a.bounds[lo] <= 0.5) return false
  let free = [rect(-1, -1, 1, 1)]
  const near = b.pieces.map((poly) => ({ poly, box: bounds(poly) }))
  for (const one of a.pieces) {
    // Farther apart than the square of translations looked at, they say nothing about it.
    const [w, s, e, n] = bounds(one)
    const around: Rect = [w - 1, s - 1, e + 1, n + 1]
    for (const { poly: two, box } of near) {
      if (apart(around, box)) continue
      const hull = convexHull2D(one.flatMap(([x, y]) => two.map(([u, v]): P2 => [x - u, y - v])))
      const cut = edges(hull)
      // A single piece can cover the entire disc of translations.
      if (cut.length && cut.every((plane) => plane([0, 0]) > 0.5 + EPS)) return true
      free = subtractEach(free, cut)
      if (!free.length) return true
    }
  }
  return farFromPolys(free, [0, 0]) > 0.5 + EPS
}

/** Split at the actual boundary so a line right along a wall doesn't count, but one along an internal seam does. */
export function through(region: Region, line: P2[]): boolean {
  if (apart(region.bounds, bounds(line))) return false
  return line.slice(1).some((b, i) => {
    const a = line[i]!
    if (apart(region.bounds, bounds([a, b]))) return false
    const ts = [0, 1]
    for (const [p, q] of region.edges) {
      const cross = crossOf(a, b, p, q)
      if (cross) ts.push(cross[0])
    }
    ts.sort((l, r) => l - r)
    return ts.slice(1).some((end, j) => {
      const start = ts[j]!
      if (end - start < 1e-9) return false
      const t = (start + end) / 2
      const mid: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      return (
        farFromPolys(region.pieces, mid, EPS) <= EPS && region.edges.every((edge) => nearestOn(edge, mid).far > EPS)
      )
    })
  })
}

export function inWater(region: Region, ring: P2[]): boolean {
  return region.pieces.some((poly) => pointInPolygon(poly[0]!, ring)) || through(region, [...ring, ring[0]!])
}
