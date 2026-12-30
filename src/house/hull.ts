/** The skin around a cloud of points, as a cloth drawn tight: flat faces without a dent. */
import { cross, dot, minus, unit } from './carve.js'
import type { P3 } from './schema.js'

/** Metres: what is as flat as this is flat. */
const FLAT = 1e-6

interface Side {
  corners: [number, number, number]
  way: P3
  off: number
}

/** The corners of each face, against the clock as seen from outside; none when all points lie in one plane. */
export function hullOf(given: P3[]): P3[][] {
  const points = given.filter((p, i) => given.findIndex((q) => isSame(p, q)) === i)
  const first = firstOf(points)
  if (!first) return []
  const [a, b, c, d] = first
  const inner = [0, 1, 2].map((k) => first.reduce((sum, i) => sum + points[i]![k]! / 4, 0)) as P3
  const side = (i: number, j: number, k: number): Side => {
    const way = unit(cross(minus(points[j]!, points[i]!), minus(points[k]!, points[i]!)))
    const off = dot(way, points[i]!)
    return dot(way, inner) < off
      ? { corners: [i, j, k], way, off }
      : { corners: [i, k, j], way: way.map((v) => -v) as P3, off: -off }
  }
  let sides = [side(a, b, c), side(a, b, d), side(a, c, d), side(b, c, d)]
  for (const [i, p] of points.entries()) {
    if (first.includes(i)) continue
    const sees = ({ way, off }: Side) => dot(way, p) - off > FLAT
    const seen = sides.filter(sees)
    if (!seen.length) continue
    // The edge of what one sees from there: it is on one of these sides only.
    const edges = seen.flatMap(({ corners: [x, y, z] }) => [[x, y], [y, z], [z, x]] as const) // prettier-ignore
    const rim = edges.filter(([x, y]) => !edges.some(([p1, q]) => p1 === y && q === x))
    sides = [...sides.filter((one) => !sees(one)), ...rim.map(([x, y]) => side(x, y, i))]
  }
  const planes: Side[] = []
  for (const one of sides)
    if (!planes.some(({ way, off }) => dot(way, one.way) > 1 - 1e-9 && Math.abs(off - one.off) < FLAT * 2))
      planes.push(one)
  return planes.map((plane) => rimOf(points, plane)).filter((face) => face.length > 2)
}
const isSame = (p: P3, q: P3) => p.every((v, k) => Math.abs(v - q[k]!) < FLAT)

/** Four points that are not in one plane, far from each other. */
function firstOf(points: P3[]): [number, number, number, number] | undefined {
  if (points.length < 4) return undefined
  const farthest = (far: (p: P3) => number) => {
    const all = points.map(far)
    const most = Math.max(...all)
    return most > FLAT ? all.indexOf(most) : -1
  }
  const from = points[0]!
  const a = farthest((p) => Math.hypot(...minus(p, from)))
  if (a < 0) return undefined
  const along = unit(minus(points[a]!, from))
  const b = farthest((p) => Math.hypot(...cross(minus(p, from), along)))
  if (b < 0) return undefined
  const way = unit(cross(along, minus(points[b]!, from)))
  const c = farthest((p) => Math.abs(dot(minus(p, from), way)))
  return c < 0 ? undefined : [0, a, b, c]
}

/** The corners of the points in one plane, around it. */
function rimOf(points: P3[], { way, off, corners }: Side): P3[] {
  const flat = points.filter((p) => Math.abs(dot(way, p) - off) < FLAT * 3)
  const across = unit(minus(points[corners[1]]!, points[corners[0]]!))
  const up = cross(way, across)
  const at = (p: P3) => [dot(p, across), dot(p, up)] as const
  const turn = (p: P3, q: P3, r: P3) => {
    const [[a, b], [c, d], [e, f]] = [at(p), at(q), at(r)]
    return (c - a) * (f - b) - (d - b) * (e - a)
  }
  const inOrder = flat.toSorted((p, q) => at(p)[0] - at(q)[0] || at(p)[1] - at(q)[1])
  const half = (list: P3[]) => {
    const out: P3[] = []
    for (const p of list) {
      while (out.length > 1 && turn(out.at(-2)!, out.at(-1)!, p) <= FLAT * Math.hypot(...minus(p, out.at(-2)!)))
        out.pop()
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...half(inOrder), ...half(inOrder.toReversed())]
}
