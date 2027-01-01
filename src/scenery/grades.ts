/** Heights along a road, and the land between roads at different heights. */
import { pointInPolygon } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import type { Steps } from '../steps.js'
import { farFrom, onPlan, seenFrom } from './box.js'
import { mm, reach, smooth, towards } from './dice.js'
import type { Heights } from './ground.js'
import type { Layout } from './layout.js'
import type { Box, Ground, Grown, Region, Way } from './schema.js'

/** Whether these ways carry explicit road heights (a graded hill town). Valid graded layouts set `levels` on every way, so checking the first suffices and stays O(1) in `heightAt`. */
export const isGraded = (ways: readonly Way[] | undefined): boolean => Boolean(ways?.[0]?.levels)

/** One flight between junctions, with a landing at either end. */
export function flight(length: number, rise: number) {
  const end = Math.min(2.8, length * 0.2)
  const count = Math.max(1, Math.ceil(Math.abs(rise) / 0.17))
  const run = length - 2 * end
  return {
    count,
    run,
    edge: (i: number) => end + (run * (i + 0.5)) / count,
    step: (m: number) => Math.round(count * Math.max(0, Math.min(1, (m - end) / run))) / count,
  }
}

function segment(way: Way, i: number) {
  const [x, y] = way.line[i - 1]!
  const [bx, by] = way.line[i]!
  const dx = bx - x,
    dy = by - y
  const length = reach(dx, dy)
  const start = way.levels![i - 1]!
  const rise = way.levels![i]! - start
  const stairs = way.is === 'stairs' ? flight(length, rise) : undefined
  return { x, y, dx, dy, length, start, rise, stairs }
}
type Segment = ReturnType<typeof segment>

function project({ x, y, dx, dy, length, start, rise, stairs }: Segment, p: P2, stepped = false) {
  const u = p[0] - x,
    v = p[1] - y
  const t = Math.max(0, Math.min(1, (u * dx + v * dy) / (length * length)))
  const far = reach(u - dx * t, v - dy * t)
  return { far, height: start + rise * (stepped && stairs ? stairs.step(t * length) : t) }
}

/** The height at the nearest point of a graded way, before the steps are cut or with them. */
export function gradeOf(way: Way, stepped = false): Heights {
  const pieces = way.line.slice(1).map((_, i) => segment(way, i + 1))
  return (p) => {
    let best = Infinity,
      height = 0
    for (const piece of pieces) {
      const on = project(piece, p, stepped)
      if (on.far < best) {
        best = on.far
        height = on.height
      }
    }
    return mm(height)
  }
}

/** Keep the heights with the points when a junction or a bridge divides a segment. */
export function withLevels<T extends Way>(way: T, line: P2[]): T {
  if (!way.levels || (line.length === way.line.length && line.every((p, i) => p === way.line[i])))
    return { ...way, line }
  const levels = line.map(gradeOf(way))
  return { ...way, line, levels }
}

/** Nearby contours have most say. On a road itself only its own height counts. */
export function hillOf(ways: Way[], plain: Heights): Heights {
  const cells = new Map<number, Segment[]>()
  const cell = (n: number) => Math.floor(n / 24)
  for (const way of ways)
    if (way.levels && way.is !== 'stairs')
      for (let i = 1; i < way.line.length; i++) {
        const piece = segment(way, i)
        const { x, y, dx, dy } = piece
        for (let a = cell(Math.min(x, x + dx) - 39); a <= cell(Math.max(x, x + dx) + 39); a++)
          for (let b = cell(Math.min(y, y + dy) - 39); b <= cell(Math.max(y, y + dy) + 39); b++) {
            const key = a * 100 + b
            const list = cells.get(key)
            if (list) list.push(piece)
            else cells.set(key, [piece])
          }
      }
  return (p) => {
    let sum = 0,
      total = 0,
      least = 39
    for (const piece of cells.get(cell(p[0]) * 100 + cell(p[1])) ?? []) {
      const { far, height } = project(piece, p)
      if (far >= 39) continue
      if (far < 0.002) return mm(height)
      const w = (39 - far) / (far * far)
      sum += height * w
      total += w
      least = Math.min(least, far)
    }
    // Hold the shoulder of an isolated lane out to the depth of a house.
    const back = smooth((least - 16) / 23)
    return mm((total ? sum / total : 0) * (1 - back) + plain(p) * back)
  }
}

/** The square is at the head of the highest road. */
export const summitOf = (ways: Way[]) => Math.max(...ways.flatMap((w) => w.levels ?? []))

function distanceToRim(rim: readonly P2[], [x, y]: P2): number {
  let best = Infinity
  for (let i = 1; i < rim.length; i++) {
    const [ax, ay] = rim[i - 1]!
    const [bx, by] = rim[i]!
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const t = len2 < 1e-12 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2))
    const far = reach(x - (ax + dx * t), y - (ay + dy * t))
    if (far < best) best = far
  }
  return best
}

/** Elevation of the square, from graded ways incident to `paving` (falls back to 0 when none touch `paving`). */
export function squareElevation(ways: readonly Way[], paving?: P2[]): number {
  if (!paving?.length) {
    const levels = ways.flatMap((w) => w.levels ?? [])
    return levels.length ? Math.max(...levels) : 0
  }
  const rim = [...paving, paving[0]!]
  const incident: number[] = []
  for (const way of ways) {
    if (!way.levels || way.levels.length !== way.line.length) continue
    const margin = way.wide / 2 + 0.1
    for (let i = 0; i < way.line.length; i++) {
      const p = way.line[i]!
      if (pointInPolygon(p, paving) || distanceToRim(rim, p) <= margin) incident.push(way.levels[i]!)
    }
  }
  return incident.length ? Math.max(...incident) : 0
}

/** Distance from `p` to the nearest point inside or on the boundary of `polys` (0 when inside). */
export function farFromPolys(polys: readonly P2[][], p: P2, limit = Infinity): number {
  let best = Infinity
  const [x, y] = p
  for (const poly of polys) {
    if (poly.length < 3) continue
    if (limit < Infinity) {
      let w = Infinity,
        s = Infinity,
        e = -Infinity,
        n = -Infinity
      for (const [px, py] of poly) {
        if (px < w) w = px
        if (px > e) e = px
        if (py < s) s = py
        if (py > n) n = py
      }
      if (x < w - limit || x > e + limit || y < s - limit || y > n + limit) continue
    }
    if (pointInPolygon(p, poly)) return 0
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i]!
      const [bx, by] = poly[(i + 1) % poly.length]!
      const dx = bx - ax
      const dy = by - ay
      const len2 = dx * dx + dy * dy
      const t = len2 < 1e-12 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2))
      const far = reach(x - (ax + dx * t), y - (ay + dy * t))
      if (far < best) best = far
    }
  }
  return best
}

/** Cut into the hill, never through the bed of a river. The masonry fills back up to the exact level. */
export function* terraced(
  {
    size,
    hills,
    square,
    paving,
    ways,
    streets,
    plots,
    water,
    footprints,
  }: Pick<Layout, 'size' | 'hills' | 'square' | 'ways' | 'streets' | 'water'> & {
    paving?: P2[]
    plots: readonly (Box & { id?: string; height: number })[]
    footprints?: Record<string, P2[][]>
  },
  count: number,
): Steps<Ground> {
  const points = Array.from({ length: count + 1 }, (_, i) => (i / count - 0.5) * size)
  const heights: number[] = []
  const summit = squareElevation(ways, paving ?? streets?.open[0]?.outline)
  const [sx, sy] = square.center ?? [0, 0]
  for (const y of points) {
    for (const x of points) {
      const p: P2 = [x, y]
      const near = Math.max(Math.abs(x - sx), Math.abs(y - sy)) < square.radius + 10
      const share = near ? smooth((square.off(p) - 2) / 8) : 1
      heights.push(mm(summit * (1 - share) + hills(p) * share))
    }
    yield
  }
  const span = size / count
  // Even the opposite corner of a cell may still be under a plot.
  const margin = span * Math.SQRT2
  function visit(x: number, y: number, w: number, d: number, set: (p: P2, z: number, index: number) => number) {
    const first = (n: number) => Math.max(0, Math.floor(n / span + count / 2))
    const last = (n: number) => Math.min(count, Math.ceil(n / span + count / 2))
    const east = last(x + w),
      north = last(y + d)
    for (let j = first(y - d); j <= north; j++)
      for (let i = first(x - w); i <= east; i++) {
        const k = j * (count + 1) + i
        heights[k] = mm(set([points[i]!, points[j]!], heights[k]!, k))
      }
  }
  for (const site of streets?.sites ?? []) {
    const front = site.is === 'hilltop' ? onPlan(site, [0, -site.half[1] - 3]) : site.at
    const high = site.is === 'church' ? summit : site.is === 'gate' || site.is === 'tower' ? 0 : hills(front)
    const radius = reach(...site.half) + 14
    visit(...site.at, radius, radius, (p, h) => {
      const share = smooth((farFrom(site, p) - margin) / 11)
      return high + (h - high) * share
    })
  }
  // At a junction the ground must stay below both surfaces.
  const cut = new Uint8Array(heights.length)
  for (const way of ways) {
    for (let i = 1; i < way.line.length; i++) {
      const piece = segment(way, i)
      const { x, y, dx, dy } = piece
      const edge = way.wide / 2 + margin
      visit(x + dx / 2, y + dy / 2, Math.abs(dx) / 2 + edge, Math.abs(dy) / 2 + edge, (p, h, k) => {
        const { height, far } = project(piece, p, true)
        if (far > edge || water?.isBank(p)) return h
        const bottom = height - (piece.stairs ? 0.6 : 0.05)
        if (cut[k]) return Math.min(h, bottom)
        cut[k] = 1
        return bottom
      })
    }
    yield
  }
  for (const plot of plots) {
    const {
      at: [x, y],
      half: [w, d],
      height,
    } = plot
    const radius = reach(w, d) + margin
    const polys = plot.id ? footprints?.[plot.id] : undefined
    if (polys?.length) {
      visit(x, y, radius, radius, (p, h) => {
        if (h <= height - 0.035 || farFromPolys(polys, p, margin) > margin) return h
        return height - 0.035
      })
    } else {
      const [c, s] = towards(plot.rotation)
      visit(x, y, radius, radius, ([u, v], h) => {
        const a = (u - x) * c + (v - y) * s,
          b = (v - y) * c - (u - x) * s
        if (Math.abs(a) > w + margin || Math.abs(b) > d + margin) return h
        return Math.min(h, height - 0.035)
      })
    }
    yield
  }
  return { size, count, heights }
}

/** Three triangles from a sloping kerb to the level doorstep, split at the middle of the kerb. */
export function frontAt(front: NonNullable<Grown['fronts']>[number], p: P2) {
  const [left, right, door] = front.levels!
  const [w, d] = front.half
  const [x, y] = seenFrom(front, p)
  const t = (d - y) / (2 * d)
  const mid = (left + right) / 2
  return door + t * (mid - door) + Math.max(0, t + Math.abs(x) / w - 1) * ((x < 0 ? left : right) - mid)
}

/** On the face of a terrace or a road the grid below it doesn't decide where one stands. */
export function terraceAt(
  { ways, plots, fronts, water, square, footprints }: Partial<Grown>,
  p: P2,
): number | undefined {
  if (water?.bridges.some((deck) => farFrom(deck, p) === 0)) return undefined
  if (ways && square && pointInPolygon(p, square)) return squareElevation(ways, square)
  for (const plot of plots ?? []) {
    if (plot.free) continue
    if (Math.abs(p[0] - plot.at[0]) + Math.abs(p[1] - plot.at[1]) > 2 * (plot.half[0] + plot.half[1])) continue
    const polys = footprints?.[plot.id]
    if (polys?.length ? farFromPolys(polys, p, 0.0001) < 0.0001 : farFrom(plot, p) < 0.0001) return plot.height
  }
  for (const front of fronts ?? []) {
    if (Math.abs(p[0] - front.at[0]) + Math.abs(p[1] - front.at[1]) > 2 * (front.half[0] + front.half[1])) continue
    if (front.levels && farFrom(front, p) < 0.0001) return frontAt(front, p)
  }
  let best = Infinity,
    height
  for (const way of ways ?? []) {
    if (!way.levels) continue
    const r = way.wide / 2
    for (let i = 1; i < way.line.length; i++) {
      const a = way.line[i - 1]!,
        b = way.line[i]!
      if (
        p[0] < Math.min(a[0], b[0]) - r ||
        p[0] > Math.max(a[0], b[0]) + r ||
        p[1] < Math.min(a[1], b[1]) - r ||
        p[1] > Math.max(a[1], b[1]) + r
      )
        continue
      const on = project(segment(way, i), p, true)
      if (on.far <= r && on.far < best) {
        best = on.far
        height = on.height
      }
    }
  }
  return height
}

/** The regions are ordered by area, so where two overlap the smaller one's height counts. */
export function regionAt(regions: readonly Region[] | undefined, p: P2): Region | undefined {
  const EPS = 1e-6
  const [x, y] = p
  return regions?.find(
    ({ bounds: [w, s, e, n], pieces }) =>
      x >= w - EPS && x <= e + EPS && y >= s - EPS && y <= n + EPS && farFromPolys(pieces, p, EPS) <= EPS,
  )
}
