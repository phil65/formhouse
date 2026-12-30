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
    return { corners: [i, j, k], way, off: dot(way, points[i]!) }
  }
  const outwards = (i: number, j: number, k: number) => {
    const { way, off } = side(i, j, k)
    return dot(way, inner) < off ? side(i, j, k) : side(i, k, j)
  }
  let sides = [outwards(a, b, c), outwards(a, b, d), outwards(a, c, d), outwards(b, c, d)]
  const at = new Map<string, Side>()
  for (const one of sides) for (const [x, y] of edgesOf(one)) at.set(`${x} ${y}`, one)
  for (const [i, p] of points.entries()) {
    if (first.includes(i)) continue
    const far = new Map(sides.map((one) => [one, dot(one.way, p) - one.off]))
    const most = sides.reduce((a, b) => (far.get(b)! > far.get(a)! ? b : a))
    if (far.get(most)! <= FLAT) continue
    // All that one sees from there hangs together.
    const seen = connected(at, most, (one) => far.get(one)! > 1e-9)
    const rim = rimOf([...seen].flatMap(edgesOf))
    // Only the last digits can have it otherwise: then the skin stays closed without it.
    if (!rim) continue
    const more = rim.map((x, n) => side(x, rim[(n + 1) % rim.length]!, i))
    for (const one of seen) for (const [x, y] of edgesOf(one)) at.delete(`${x} ${y}`)
    for (const one of more) for (const [x, y] of edgesOf(one)) at.set(`${x} ${y}`, one)
    sides = [...sides.filter((one) => !seen.has(one)), ...more]
  }
  return facesOf(points, sides, at).map((face) => face.map((i) => points[i]!))
}

const edgesOf = ({ corners: [x, y, z] }: Side) => [[x, y], [y, z], [z, x]] as const // prettier-ignore

/** Those that one comes to from the first one over edges, as long as they are of the kind. */
function connected(at: ReadonlyMap<string, Side>, first: Side, isOne: (side: Side) => boolean): Set<Side> {
  const own = new Set([first])
  // What is put in while this goes on is looked at, too.
  for (const one of own)
    for (const [x, y] of edgesOf(one)) {
      const next = at.get(`${y} ${x}`)
      if (next && isOne(next)) own.add(next)
    }
  return own
}

/** The triangles that lie in one plane as one face. They are joined along their edges, so that none is left open. */
function facesOf(points: P3[], sides: Side[], at: ReadonlyMap<string, Side>): number[][] {
  const done = new Set<Side>()
  const rings: number[][] = []
  for (const first of sides) {
    if (done.has(first)) continue
    const isLevel = (i: number) => Math.abs(dot(first.way, points[i]!) - first.off) < FLAT
    const own = connected(at, first, (one) => !done.has(one) && one.corners.every(isLevel))
    const ring = rimOf([...own].flatMap(edgesOf))
    const corners = (ring ?? []).map((i) => points[i]!)
    const isOne = own.size > 1 && ring !== undefined && hasNoDent(corners, first.way)
    rings.push(isOne ? ring : [...first.corners])
    for (const one of isOne ? own : [first]) done.add(one)
  }
  // A corner in the middle of an edge, which only the two faces beside it have.
  const count = new Map<number, number>()
  for (const i of rings.flat()) count.set(i, (count.get(i) ?? 0) + 1)
  const needed = (ring: number[], i: number, n: number) => {
    if (count.get(i)! > 2) return true
    const [p, before, after] = [i, ring.at(n - 1)!, ring[(n + 1) % ring.length]!].map((k) => points[k]!) as [P3, P3, P3]
    return Math.hypot(...cross(minus(p, before), unit(minus(after, before)))) > FLAT
  }
  const spare = new Set(rings.flatMap((ring) => ring.filter((i, n) => !needed(ring, i, n))))
  return rings.map((ring) => ring.filter((i) => !spare.has(i))).filter((ring) => ring.length > 2)
}

/** The one line around these edges, those between two triangles left out; undefined where there are several. */
function rimOf(edges: (readonly [number, number])[]): number[] | undefined {
  const keys = new Set(edges.map(([x, y]) => `${x} ${y}`))
  const open = edges.filter(([x, y]) => !keys.has(`${y} ${x}`))
  const next = new Map(open)
  const [start] = next.keys()
  const ring: number[] = []
  for (let i = start; i !== undefined && ring.length < next.size; i = next.get(i)) ring.push(i)
  return new Set(ring).size === open.length && next.get(ring.at(-1)!) === start ? ring : undefined
}
const hasNoDent = (ring: P3[], way: P3) =>
  ring.every((p, i) => {
    const [before, after] = [ring.at(i - 1)!, ring[(i + 1) % ring.length]!]
    const along = unit(minus(after, before))
    return dot(cross(along, minus(p, before)), way) < FLAT
  })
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
