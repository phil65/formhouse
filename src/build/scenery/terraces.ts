/** Masonry carrying a street, a flight of steps or a row of houses above the cut hillside. */
import type { P2 } from '../../house/schema.js'
import { corners, onPlan } from '../../scenery/box.js'
import { reach } from '../../scenery/dice.js'
import { flight, frontAt } from '../../scenery/grades.js'
import { landAt } from '../../scenery/ground.js'
import { groundSurfaces, roadSurface } from '../../scenery/kinds.js'
import type { Grown, Way } from '../../scenery/schema.js'
import { drawnLine, PAVED, WAY } from '../../scenery/stand.js'
import { Builder } from '../geometry.js'
import type { Materials } from '../types.js'

const STONE = 'stone:#b49e7c'
const CAP = 'concrete:#d4bf9e'

export function terraces(b: Builder, grown: Grown, lib: Materials) {
  const wall = lib.get(STONE)
  const cap = lib.get(CAP)
  const earth = lib.get(groundSurfaces(grown.ground).ground)
  for (const front of grown.fronts ?? []) {
    if (!front.levels) continue
    const [a, c, d, e] = corners(front) as [P2, P2, P2, P2]
    const mid = onPlan(front, [0, -front.half[1]])
    const high = (p: P2) => frontAt(front, p) + PAVED
    for (const triangle of [
      [a, mid, e],
      [mid, d, e],
      [mid, c, d],
    ])
      b.level(triangle, high, lib.get(groundSurfaces(grown.ground).square))
    for (const [p, q] of [
      [e, a],
      [c, d],
    ] as const)
      b.strip(p, q, -3, high, wall, [q[1] - p[1], p[0] - q[0]])
  }
  for (const plot of grown.plots) {
    if (plot.free) continue
    const z = plot.height
    const polys = grown.footprints?.[plot.id]
    if (polys?.length) {
      for (const poly of polys) {
        b.level(poly, z, earth)
        for (const [i, p] of poly.entries()) {
          const q = poly[(i + 1) % poly.length]!
          const out: P2 = [q[1] - p[1], p[0] - q[0]]
          if (reach(...out) < 1e-4) continue
          b.strip(p, q, -3, z, wall, out)
        }
      }
      continue
    }
    const rim = corners(plot)
    b.level(rim, z, earth)
    for (const [i, p] of rim.entries()) {
      const q = rim[(i + 1) % 4]!
      const out: P2 = [q[1] - p[1], p[0] - q[0]]
      b.strip(p, q, -3, z, wall, out)
      // A course of larger stones below the lip, and buttresses on the exposed faces.
      if (!i) continue
      const length = reach(...out)
      const at = (m: number, d: number): P2 => [
        p[0] + (m * (q[0] - p[0]) + out[0] * d) / length,
        p[1] + (m * (q[1] - p[1]) + out[1] * d) / length,
      ]
      b.strip(at(0, 0.01), at(length, 0.01), z - 0.32, z - 0.06, cap, out)
      for (const m of [0.65, length - 0.65]) {
        if (landAt(grown, at(m, 0)) > z - 2.5) continue
        const base = [at(m - 0.28, 0), at(m - 0.28, 0.24), at(m + 0.28, 0.24), at(m + 0.28, 0)]
        b.level(base, z - 0.36, cap)
        for (let j = 1; j < base.length; j++) {
          const a = base[j - 1]!,
            c = base[j]!
          b.strip(a, c, -3, z - 0.36, wall, [c[1] - a[1], a[0] - c[0]])
        }
      }
    }
  }
}

export function raisedWay(b: Builder, way: Way, grown: Grown, lib: Materials, over: (a: P2, b: P2) => boolean): void {
  const paving = lib.get(roadSurface(grown, way))
  const wall = lib.get(STONE)
  const cap = lib.get(CAP)
  const points = drawnLine(way)
  const levels = way.levels!
  const z = (i: number) => WAY + levels[Math.max(0, Math.min(levels.length - 1, i - (way.through ? 1 : 0)))]!
  const r = way.wide / 2
  // At a bend the two lengths share the same cut across the road.
  const edge = (i: number, side: number): P2 => {
    const a = points[Math.max(0, i - 1)]!,
      p = points[i]!,
      c = points[Math.min(points.length - 1, i + 1)]!
    const k = (side * r) / (reach(c[0] - a[0], c[1] - a[1]) || 1)
    return [p[0] + (c[1] - a[1]) * k, p[1] - (c[0] - a[0]) * k]
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!,
      c = points[i]!
    if (over(a, c)) continue
    const h = z(i - 1),
      end = z(i)
    const dx = c[0] - a[0],
      dy = c[1] - a[1]
    const long = reach(dx, dy)
    const flightOfSteps = way.is === 'stairs' ? flight(long, end - h) : undefined
    const n = flightOfSteps?.count ?? 0
    const at = (m: number, side: number): P2 => {
      const from = edge(i - 1, side),
        to = edge(i, side)
      return [from[0] + ((to[0] - from[0]) * m) / long, from[1] + ((to[1] - from[1]) * m) / long]
    }
    let from = 0
    for (let k = 0; k <= n; k++) {
      const to = k === n ? long : flightOfSteps!.edge(k)
      const low = n ? h + ((end - h) * k) / n : h
      const high = n ? low : end
      const left = at(from, -1),
        right = at(from, 1),
        next = at(to, 1),
        last = at(to, -1)
      b.face(
        [
          [...left, low],
          [...right, low],
          [...next, high],
          [...last, high],
        ],
        [
          [0, from],
          [way.wide, from],
          [way.wide, to],
          [0, to],
        ],
        n ? cap : paving,
        [0, 0, 1],
      )
      if (k < n) {
        const rise = (end - h) / n
        const base = low + Math.min(0, rise)
        const top = low + Math.max(0, rise)
        const lip = top - Math.abs(rise) * 0.25
        const out: P2 = rise > 0 ? [-dx, -dy] : [dx, dy]
        b.strip(last, next, base, lip, wall, out)
        b.strip(last, next, lip, top, cap, out)
      }
      for (const side of [-1, 1]) {
        const p = at(from, side),
          q = at(to, side)
        const out: P2 = [dy * side, -dx * side]
        b.strip(p, q, -3, (v) => (v === p ? low : high), wall, out)
        if (k > 0 && k < n) {
          const u = at(from, side * (1 - 0.18 / r)),
            v = at(to, side * (1 - 0.18 / r))
          b.level([p, q, v, u], low + 0.28, wall)
          b.strip(u, v, low, low + 0.28, wall, [-out[0], -out[1]])
          b.strip(p, q, low, low + 0.28, wall, out)
          b.strip(p, u, low, low + 0.28, wall, [-dx, -dy])
          b.strip(q, v, low, low + 0.28, wall, [dx, dy])
        }
      }
      from = to
    }
  }
}
