/** A junction has one address, shared by every way that goes through it. */
import { area, pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { onPlan } from '../box.js'
import { angleOf, mm, reach } from '../dice.js'
import { withLevels } from '../grades.js'
import { nearestOn } from '../ground.js'
import { crossOf, lengthsOf, metresAt } from '../ways.js'
import type { Plot, Way } from '../schema.js'

export const keyOf = (p: P2) => p.join(',')
const distance = (a: P2, b: P2) => reach(a[0] - b[0], a[1] - b[1])

/** The original through way when both ends were cut. A way turned round at just one shore already had an `until`. */
export function shoreToShore(way: Way, originals: readonly Way[]): Way | undefined {
  if (way.through || way.until !== 'sea') return undefined
  return originals.find((w) => w.id === way.id && w.through && !w.until)
}

/** Insert crossings even in a drawing that only gives the corners. */
export function joinedWays<T extends Way>(ways: readonly T[]): T[] {
  const edges = ways.flatMap(({ line }) => line.slice(1).map((b, i) => ({ a: line[i]!, b, cuts: [] as P2[] })))
  // Rotation and rounding of an endpoint and of the two ends of the street it meets can differ by two millimetres.
  const ends = ways.flatMap(({ line }) => [line[0]!, line.at(-1)!])
  for (const edge of edges)
    for (const end of ends) {
      if (
        distance(edge.a, end) > 0.002 &&
        distance(edge.b, end) > 0.002 &&
        nearestOn([edge.a, edge.b], end).far < 0.002
      )
        edge.cuts.push(end)
    }
  for (const [i, edge] of edges.entries()) {
    const { a, b } = edge
    for (let j = 0; j < i; j++) {
      const other = edges[j]!
      const hit = crossOf(a, b, other.a, other.b)
      if (!hit) continue
      const [t, u] = hit
      const p: P2 = [mm(a[0] + t * (b[0] - a[0])), mm(a[1] + t * (b[1] - a[1]))]
      const end = [a, b, other.a, other.b].find((q) => distance(p, q) < 0.004) ?? p
      if (t > 0 && t < 1 && end !== a && end !== b) edge.cuts.push(end)
      if (u > 0 && u < 1 && end !== other.a && end !== other.b) other.cuts.push(end)
    }
  }
  let k = 0
  return ways.map((way) => {
    const line = [way.line[0]!]
    for (const b of way.line.slice(1)) {
      const { a, cuts } = edges[k++]!
      for (const p of [...cuts.sort((p, q) => distance(a, p) - distance(a, q)), b])
        if (distance(line.at(-1)!, p) > 0.0005) line.push(p)
    }
    return withLevels(way, line)
  })
}

interface Node {
  at: P2
  next: Node[]
  far: number
}

function graphOf(ways: readonly Way[]) {
  const nodes = new Map<string, Node>()
  const node = (p: P2) => {
    const key = keyOf(p)
    if (!nodes.has(key)) nodes.set(key, { at: p, next: [], far: Infinity })
    return nodes.get(key)!
  }
  for (const { line } of ways) {
    let a = node(line[0]!)
    for (const p of line.slice(1)) {
      const b = node(p)
      if (a !== b && !a.next.includes(b)) {
        a.next.push(b)
        b.next.push(a)
      }
      a = b
    }
  }
  return nodes
}

/** Walk each side of each street once, keeping the block on the left. Omit the outside face and blind alleys. */
export function blocksIn(ways: readonly Way[]): P2[][] {
  const nodes = graphOf(joinedWays(ways))
  for (const a of nodes.values()) {
    const angle = (b: Node) => angleOf([b.at[0] - a.at[0], b.at[1] - a.at[1]])
    a.next.sort((b, c) => angle(c) - angle(b))
  }
  const ends = [...nodes.values()].filter((a) => a.next.length === 1)
  for (const a of ends) {
    const b = a.next.pop()
    if (!b) continue
    b.next.splice(b.next.indexOf(a), 1)
    if (b.next.length === 1) ends.push(b)
  }
  const blocks: P2[][] = []
  const seen = new Set<string>()
  for (const start of nodes.values())
    for (const second of start.next) {
      let a = start,
        b = second
      const face: P2[] = []
      for (;;) {
        const edge = keyOf(a.at) + ' ' + keyOf(b.at)
        if (seen.has(edge)) break
        seen.add(edge)
        face.push(a.at)
        const next = b.next[(b.next.indexOf(a) + 1) % b.next.length]!
        a = b
        b = next
      }
      if (face.length && area(face) > 0) blocks.push(face)
    }
  return blocks
}

/** Whether a polyline enters the open ground interior (-half, half) x (-half, half). */
export function entersGround(line: readonly P2[], half: number): boolean {
  const eps = 1e-6
  const lo = -half + eps
  const hi = half - eps
  for (const [x, y] of line) {
    if (x > lo && x < hi && y > lo && y < hi) return true
  }
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!
    const [bx, by] = line[i]!
    const dx = bx - ax
    const dy = by - ay
    let t0 = 0
    let t1 = 1
    const checks: [number, number][] = [
      [-dx, ax - lo],
      [dx, hi - ax],
      [-dy, ay - lo],
      [dy, hi - ay],
    ]
    let ok = true
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-12) {
        if (q < 0) {
          ok = false
          break
        }
      } else {
        const r = q / p
        if (p < 0) {
          if (r > t1) {
            ok = false
            break
          }
          if (r > t0) t0 = r
        } else {
          if (r < t0) {
            ok = false
            break
          }
          if (r < t1) t1 = r
        }
      }
    }
    if (ok && t0 <= t1) return true
  }
  return false
}

/** Shortest walks from the square or a single junction. A front can be reached from either end of its segment. */
export function walksFrom(square: P2[], ways: readonly Way[], openPlaces?: readonly { id: string; outline: P2[] }[]) {
  const nodes = graphOf(ways)
  const rim = [...square, square[0]!]
  const open = new Set<Node>()
  const visit = (node: Node, far: number) => {
    if (far >= node.far) return
    node.far = far
    open.add(node)
  }
  const routes = new Map(
    ways.map(({ id, line, wide }) => {
      const lengths = lengthsOf(line)
      const stops = line.map((p, i) => {
        const node = nodes.get(keyOf(p))!
        if (
          square.length === 1
            ? keyOf(p) === keyOf(square[0]!)
            : pointInPolygon(p, square) || nearestOn(rim, p).far <= wide / 2 + 0.001
        )
          visit(node, 0)
        return { node, at: lengths[i]! }
      })
      return [id, { line, lengths, stops }]
    }),
  )
  while (open.size) {
    let a: Node | undefined
    for (const node of open) if (!a || node.far < a.far) a = node
    open.delete(a!)
    for (const b of a!.next) visit(b, a!.far + distance(a!.at, b.at))
  }
  const openFar = new Map<string, number>()
  if (openPlaces?.length) {
    openFar.set(openPlaces[0]!.id, 0)
    for (const place of openPlaces.slice(1)) {
      const placeRim = [...place.outline, place.outline[0]!]
      let best = Infinity
      for (const { id, line, wide } of ways) {
        const route = routes.get(id)!
        for (const [i, p] of line.entries()) {
          if (pointInPolygon(p, place.outline) || nearestOn(placeRim, p).far <= wide / 2 + 0.001) {
            const d = route.stops[i]!.node.far
            if (d < best) best = d
          }
        }
        for (const corner of place.outline) {
          const near = nearestOn(line, corner)
          if (near.far <= wide / 2 + 0.001) {
            const pos = metresAt(route.line, route.lengths, near.at).at
            const d = Math.min(...route.stops.map((stop) => stop.node.far + Math.abs(stop.at - pos)))
            if (d < best) best = d
          }
        }
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1]!
          const b = line[i]!
          for (let j = 0; j < place.outline.length; j++) {
            const hit = crossOf(a, b, place.outline[j]!, place.outline[(j + 1) % place.outline.length]!)
            if (!hit) continue
            const pos = route.lengths[i - 1]! + hit[0] * distance(a, b)
            const d = Math.min(...route.stops.map((stop) => stop.node.far + Math.abs(stop.at - pos)))
            if (d < best) best = d
          }
        }
      }
      openFar.set(place.id, best)
    }
  }
  const far = (plot: Plot) => {
    const { way, half } = plot
    if (plot.free) return reach(...plot.at)
    if (!way) return 0
    const route = routes.get(way)
    if (route) {
      const pos = metresAt(route.line, route.lengths, onPlan(plot, [0, -half[1]])).at
      return Math.min(...route.stops.map((stop) => stop.node.far + Math.abs(stop.at - pos)))
    }
    return openFar.get(way) ?? Infinity
  }
  const apart = ways.filter(({ line }) => !Number.isFinite(nodes.get(keyOf(line[0]!))!.far))
  return { far, apart, nodes }
}

/** Streets leading to different sides of the market can belong to separate components. */
export function networkMeasures(square: P2[], ways: readonly Way[]) {
  const { far, apart, nodes } = walksFrom(square, ways)
  const seen = new Set<Node>()
  let loops = 0
  let crossings = 0
  for (const start of nodes.values()) {
    if (seen.has(start)) continue
    loops++
    const part = new Set([start])
    for (const node of part) {
      seen.add(node)
      if (node.next.length > 2) crossings++
      loops += node.next.length / 2 - 1
      for (const next of node.next) part.add(next)
    }
  }
  const deadEnds = ways.filter((way) => way.until === way.id).length
  return { far, apart: apart.length, crossings, loops, deadEnds }
}
