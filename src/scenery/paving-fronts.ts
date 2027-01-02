/** A recessed or oblique wall can be visible only between stations. Project its visible part back to the kerb. */
import { clipAll, edges, clip, counterClockwise } from '../house/clipping.js'
import { bounds } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { reach } from './dice.js'
import { heightAt } from './ground.js'
import { groundSurfaces, roadSurface } from './kinds.js'
import { type Paved, stationCount } from './paved.js'
import { type Cuts, localRoad } from './paving-cuts.js'
import type { Grown, Way } from './schema.js'
import { WAY, overBridge } from './stand.js'
import { between } from './water/canals.js'
import { walkOn } from './ways.js'

interface Span {
  from: number
  to: number
  wall: boolean
  at: (t: number) => number
}

/** Two oblique edges can exchange places between their endpoints. */
function stopsOf(spans: Span[]) {
  const stops = spans.flatMap((s) => [s.from, s.to])
  spans.sort((a, b) => a.from - b.from)
  for (const [i, a] of spans.entries()) {
    for (let j = i + 1; j < spans.length; j++) {
      const b = spans[j]!
      if (b.from >= a.to) break
      const end = Math.min(a.to, b.to)
      const d = a.at(b.from) - b.at(b.from),
        e = a.at(end) - b.at(end)
      if (d * e < 0) stops.push(b.from + ((end - b.from) * d) / (d - e))
    }
  }
  return stops.sort((a, b) => a - b)
}

function sweep(a: P2, b: P2, side: number, way: Way, cuts: Cuts, leg: number) {
  const length = reach(b[0] - a[0], b[1] - a[1])
  if (!length) return []
  const x = ((a[1] - b[1]) * side) / length,
    y = ((b[0] - a[0]) * side) / length
  const off = ([u, v]: P2, d: number): P2 => [u + x * d, v + y * d]
  const strip = [a, b, off(b, 16), off(a, 16)]
  const box = bounds(strip)
  const planes = edges(strip)
  // Along the road the first wall changes at the end or crossing of two edges.
  // Keep the nearest edge on each interval, including edges hidden at both stations.
  const along = ([u, v]: P2) => side * ((u - a[0]) * y - (v - a[1]) * x)
  const distance = ([u, v]: P2) => (u - a[0]) * x + (v - a[1]) * y
  const spans: Span[] = []
  for (const cut of cuts.near(box)) {
    if (cut.kind === 'laid' || localRoad(cut, way.id, leg)) continue
    const part = clipAll(cut.outline, planes)
    for (const [i, p] of part.entries()) {
      const q = part[(i + 1) % part.length]!
      const start = along(p),
        end = along(q)
      if ((end - start) * side < 1e-6) continue
      const d = distance(p),
        slope = (distance(q) - d) / (end - start)
      spans.push({
        from: Math.min(start, end),
        to: Math.max(start, end),
        wall: cut.kind === 'house',
        at: (t) => d + slope * (t - start),
      })
    }
  }
  const stops = stopsOf(spans)
  const active = new Set<Span>()
  const visibleWalls: { from: number; end: number; first: Span }[] = []
  const result: P2[][] = []
  const kerb = way.wide / 2
  const point = (t: number, d: number): P2 => [a[0] + side * y * t + x * d, a[1] - side * x * t + y * d]
  let index = 0
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1]!,
      to = stops[i]!
    if (to - from < 1e-6) continue
    const t = (from + to) / 2
    while (index < spans.length && spans[index]!.from <= from) active.add(spans[index++]!)
    let first: Span | undefined
    for (const span of active) {
      if (span.to <= from) active.delete(span)
      else if (!first || span.at(t) < first.at(t)) first = span
    }
    if (!first?.wall) continue
    const previous = visibleWalls.at(-1)
    if (previous?.first === first && previous.end === from) previous.end = to
    else visibleWalls.push({ from, end: to, first })
  }
  for (const { first, from, end } of visibleWalls) {
    const d = first.at(from),
      e = first.at(end)
    if (Math.max(d, e) <= kerb) continue
    const face = counterClockwise([point(from, 0), point(end, 0), point(end, e), point(from, d)])
    const visible = clip(face, (p) => distance(p) - kerb)
    if (visible.length) result.push(visible)
  }
  return result
}

/** Sample ungraded hills at exactly the same spacing as the road. */
function* slopes(grown: Grown, way: Way, i: number) {
  const a = way.line[i - 1]!,
    b = way.line[i]!
  const count = way.levels ? 1 : stationCount(a, b)
  const point = (k: number) => (!k ? a : k === count ? b : between(a, b, k / count))
  const heights = way.levels
    ? [way.levels[i - 1]!, way.levels[i]!]
    : Array.from({ length: count + 1 }, (_, k) => heightAt(grown, point(k)))
  let first = 0
  for (let k = 1; k <= count; k++) {
    const low = heights[first]!,
      high = heights[k]!
    if (low === high && heights[k + 1] === low) continue
    yield { start: point(first), end: point(k), low, high }
    first = k
  }
}

export function toFronts(grown: Grown, roads: Way[], cuts: Cuts, lay: (piece: Paved) => void) {
  for (const way of roads) {
    const over = overBridge(grown, way)
    for (const side of [1, -1]) {
      if (walkOn(way, side) !== 'fronts') continue
      const rise = way.kerb ?? 0.12
      const surface = rise ? groundSurfaces(grown.ground).square : roadSurface(grown, way)
      for (let i = 1; i < way.line.length; i++) {
        const a = way.line[i - 1]!,
          b = way.line[i]!
        if (over(a, b)) continue
        for (const { start, end, low, high } of slopes(grown, way, i)) {
          const pieces = sweep(start, end, side, way, cuts, i)
          if (!pieces.length) continue
          const dx = end[0] - start[0],
            dy = end[1] - start[1]
          const slope = (high - low) / (dx * dx + dy * dy)
          const plane: Paved['plane'] = [
            low + WAY + rise - slope * (dx * start[0] + dy * start[1]),
            slope * dx,
            slope * dy,
          ]
          for (const outline of pieces) lay({ way: way.id, is: 'walk', surface, outline, plane })
        }
      }
    }
  }
}
