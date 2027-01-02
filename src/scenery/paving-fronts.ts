/** A recessed or oblique wall can be visible only between stations. Project its visible part back to the kerb. */
import { clipAll, edges, clip, counterClockwise } from '../house/clipping.js'
import { bounds } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { reach } from './dice.js'
import { heightAt } from './ground.js'
import { groundSurfaces, roadSurface } from './kinds.js'
import type { Paved } from './paved.js'
import type { Cuts } from './paving-cuts.js'
import type { Grown, Way } from './schema.js'
import { WAY, overBridge } from './stand.js'
import { walkOn } from './ways.js'

function sweep(a: P2, b: P2, side: number, way: Way, cuts: Cuts) {
  const length = reach(b[0] - a[0], b[1] - a[1])
  const x = ((a[1] - b[1]) * side) / length,
    y = ((b[0] - a[0]) * side) / length
  const off = ([u, v]: P2, d: number): P2 => [u + x * d, v + y * d]
  const strip = [a, b, off(b, 16), off(a, 16)]
  const box = bounds(strip)
  const planes = edges(strip)
  // Along the road the first wall changes at the end of a wall or an obstacle.
  // Keep the nearest edge on each interval, including edges hidden at both stations.
  const along = ([u, v]: P2) => side * ((u - a[0]) * y - (v - a[1]) * x)
  const distance = ([u, v]: P2) => (u - a[0]) * x + (v - a[1]) * y
  const spans: { from: number; to: number; wall: boolean; at: (t: number) => number }[] = []
  for (const cut of cuts.near(box)) {
    if (cut.kind === 'laid' || cut.way === way.id) continue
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
  const stops = spans.flatMap((s) => [s.from, s.to]).sort((a, b) => a - b)
  const active = new Set<(typeof spans)[number]>()
  spans.sort((a, b) => a.from - b.from)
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
    let first: (typeof spans)[number] | undefined
    for (const span of active) {
      if (span.to <= from) active.delete(span)
      else if (!first || span.at(t) < first.at(t)) first = span
    }
    if (!first?.wall) continue
    while (
      i + 1 < stops.length &&
      stops[i + 1]! <= first.to &&
      (index === spans.length || spans[index]!.from > stops[i]!)
    )
      i++
    const end = stops[i]!
    const d = first.at(from),
      e = first.at(end)
    if (Math.max(d, e) <= kerb) continue
    const face = counterClockwise([point(from, 0), point(end, 0), point(end, e), point(from, d)])
    const visible = clip(face, (p) => distance(p) - kerb)
    if (visible.length) result.push(visible)
  }
  return result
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
        const pieces = sweep(a, b, side, way, cuts)
        if (!pieces.length) continue
        const start = way.levels?.[i - 1] ?? heightAt(grown, a),
          end = way.levels?.[i] ?? heightAt(grown, b)
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          slope = (end - start) / (dx * dx + dy * dy)
        const plane: Paved['plane'] = [start + WAY + rise - slope * (dx * a[0] + dy * a[1]), slope * dx, slope * dy]
        for (const outline of pieces) lay({ way: way.id, is: 'walk', surface, outline, plane })
      }
    }
  }
}
