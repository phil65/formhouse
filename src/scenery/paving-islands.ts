/** Walk the uncovered edges with the bare ground on the right. A clockwise circuit encloses an island. */
import { clipAll, type Half } from '../house/clipping.js'
import { convexPieces, cross2 } from '../house/convex.js'
import { area, bounds } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { angleOf, reach } from './dice.js'
import { heightAt } from './ground.js'
import { groundSurfaces } from './kinds.js'
import { cellAt, type Paved, type Paving, visitCells } from './paved.js'
import type { Cuts } from './paving-cuts.js'
import type { Grown } from './schema.js'
import { SQUARE } from './stand.js'
import { between } from './water/canals.js'

export interface Border {
  a: P2
  b: P2
  piece?: Paved
  square?: string
  filled?: boolean
}

/** The interval where the right side of an edge is inside a neighbouring tile. */
function covered(a: P2, b: P2, planes: Half[], out: P2): P2 | undefined {
  let start = 0,
    end = 1
  for (const inside of planes) {
    const u = inside(a),
      v = inside(b)
    if (Math.abs(u) < 1e-6 && Math.abs(v) < 1e-6) {
      if (inside(out) <= u) return
    } else if (u < 0 && v < 0) return
    else if (u < 0) start = Math.max(start, u / (u - v))
    else if (v < 0) end = Math.min(end, u / (u - v))
    if (start >= end) return
  }
  return [start, end]
}

/** Houses can touch each other, overlap a square or cut through the edge of one. */
function outer(borders: Border[], cuts: Cuts) {
  for (const { a, b, square } of cuts.blocks) {
    const out: P2 = [a[0] + b[1] - a[1], a[1] + a[0] - b[0]]
    const [w, s, e, n] = bounds([a, b])
    const box: [number, number, number, number] = [w - 1e-6, s - 1e-6, e + 1e-6, n + 1e-6]
    const spans: P2[] = []
    for (const other of cuts.near(box)) {
      if (!other.piece && other.kind !== 'house' && other.kind !== 'square') continue
      const span = covered(a, b, other.planes, out)
      if (span) spans.push(span)
    }
    const add = (start: number, end: number) => borders.push({ a: between(a, b, start), b: between(a, b, end), square })
    let last = 0
    for (const [from, to] of spans.sort((x, y) => x[0] - y[0])) {
      if (from > last) add(last, from)
      last = Math.max(last, to)
    }
    if (last < 1) add(last, 1)
  }
}

const key = ([x, y]: P2) => Math.round(x * 10000) + ',' + Math.round(y * 10000)
function byCell<T>(items: T[], point: (item: T) => P2, margin: number) {
  const cells = new Map<number, T[]>()
  for (const item of items) {
    const [x, y] = point(item)
    visitCells([x - margin, y - margin, x + margin, y + margin], (id) => {
      const list = cells.get(id)
      if (list) list.push(item)
      else cells.set(id, [item])
    })
  }
  return cells
}

/** A corner can land in the middle of a long edge. Both circuits then turn at that point. */
function* splitAtCorners(borders: Border[]) {
  // A wall may end against the middle of a strip with no edge starting at the contact.
  const corners = borders.map((edge) => edge.a)
  const starts = new Set(corners.map(key))
  for (const { b } of borders) if (!starts.has(key(b))) corners.push(b)
  const cells = byCell(corners, (p) => p, 0)
  for (const edge of borders) {
    const { a, b } = edge
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = reach(dx, dy)
    if (length < 1e-5) continue
    const [w, s, e, n] = bounds([a, b])
    const stops: { p: P2; t: number }[] = []
    visitCells([w - 1e-5, s - 1e-5, e + 1e-5, n + 1e-5], (id) => {
      for (const p of cells.get(id) ?? []) {
        if (Math.abs(cross2(a, b, p)) > length * 1e-5) continue
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length
        if (t > 1e-5 && t < length - 1e-5) stops.push({ p, t })
      }
    })
    let start = a
    for (const { p } of stops.sort((x, y) => x.t - y.t)) {
      if (key(start) !== key(p)) yield { ...edge, a: start, b: p }
      start = p
    }
    yield start === a ? edge : { ...edge, a: start }
  }
}

function* loops(borders: Border[]) {
  const leaving = new Map<string, Border[]>()
  for (const edge of borders) {
    const at = key(edge.a)
    const list = leaving.get(at)
    if (list) list.push(edge)
    else leaving.set(at, [edge])
  }
  // At a clipped tip the two ends can round to different keys. Search just its cell.
  let cells: Map<number, Border[]> | undefined
  function closeTo(p: P2) {
    cells ??= byCell(borders, (edge) => edge.a, 0.001)
    return (cells.get(cellAt(p)) ?? []).filter((e) => reach(p[0] - e.a[0], p[1] - e.a[1]) < 0.001)
  }
  const seen = new Set<Border>()
  for (const first of borders) {
    if (seen.has(first)) continue
    const chain: Border[] = []
    let edge: Border | undefined = first
    while (edge && !seen.has(edge)) {
      seen.add(edge)
      chain.push(edge)
      const { a, b }: Border = edge
      const next: Border[] | undefined = leaving.get(key(b)) ?? closeTo(b)
      if (!next.length) {
        edge = undefined
        break
      }
      if (next.length === 1) edge = next[0]
      else {
        const angle = angleOf([a[0] - b[0], a[1] - b[1]])
        const turn = (e: Border) => (angleOf([e.b[0] - b[0], e.b[1] - b[1]]) - angle + 360) % 360 || 360
        edge = next.reduce((best, e) => (turn(e) < turn(best) ? e : best))
      }
    }
    if (edge) {
      const start = chain.indexOf(edge)
      if (start >= 0) yield chain.slice(start)
    }
  }
}

function neighbour(loop: Border[], grown: Grown) {
  let border = 0,
    paved = 0
  const lengths = new Map<string, { piece: Paved; length: number; longest: number }>()
  let road: Paved | undefined, square: string | undefined
  for (const { a, b, piece, square: id } of loop) {
    const length = reach(b[0] - a[0], b[1] - a[1])
    border += length
    if (piece || id) paved += length
    if (id) square = id
    if (!piece) continue
    if (piece.is === 'road') {
      road ??= piece
      continue
    }
    const owner = lengths.get(piece.way) ?? { piece, length: 0, longest: 0 }
    owner.length += length
    if (length > owner.longest) {
      owner.longest = length
      owner.piece = piece
    }
    lengths.set(piece.way, owner)
  }
  if (paved <= border / 2 + 1e-6) return
  const best = [...lengths.values()].sort((x, y) => y.length - x.length)[0]
  if (best) return best.piece
  const surface = groundSurfaces(grown.ground).square
  if (square) return { is: 'walk', surface, way: square, plane: [heightAt(grown, loop[0]!.a) + SQUARE, 0, 0] } as const
  if (road) {
    const rise = grown.ways.find((w) => w.id === road!.way)?.kerb ?? 0.12
    const [z, x, y] = road.plane
    return { ...road, is: 'walk', surface: rise ? surface : road.surface, plane: [z + rise, x, y] } as const
  }
}

export function fillIslands(grown: Grown, paving: Paving, cuts: Cuts, borders: Border[], lay: (piece: Paved) => void) {
  outer(borders, cuts)
  const split = [...splitAtCorners(borders)]
  for (const loop of loops(split.filter((edge) => key(edge.a) !== key(edge.b)))) {
    const ring = loop.map((edge) => edge.a)
    const size = -area(ring)
    if (size < 0.001 || size >= 60) continue
    const owner = neighbour(loop, grown)
    if (!owner) continue
    const clean = ring.filter((p, i) => {
      const a = ring[(i + ring.length - 1) % ring.length]!,
        b = ring[(i + 1) % ring.length]!
      return Math.abs(cross2(a, p, b)) > 1e-9
    })
    // Tiny returns in a wall can be smaller than the ear clipper's tolerance in metres.
    const parts = convexPieces(clean.reverse().map(([x, y]) => [x * 1000, y * 1000])).map((part) =>
      part.map(([x, y]): P2 => [x / 1000, y / 1000]),
    )
    // A site, green, track or water inside the circuit breaks the enclosure.
    if (
      [...cuts.near(bounds(ring))].some(
        (c) => (c.kind === 'walk' || c.kind === 'both') && parts.some((p) => clipAll(p, c.planes).length),
      )
    )
      continue
    const before = paving.pieces.length
    for (const outline of parts) lay({ ...owner, plane: [...owner.plane], outline })
    if (paving.pieces.length > before) for (const edge of loop) edge.filled = true
  }
  return split
}
