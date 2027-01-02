/** Meet the opposite edges in stretches. A long kerb can face several different pieces of road. */
import { cross2 } from '../house/convex.js'
import { bounds } from '../house/plan.js'
import type { P2, Rect, Surface } from '../house/schema.js'
import { reach } from './dice.js'
import { levelOf, type Paved, type Paving } from './paved.js'
import { fillIslands, type Border } from './paving-islands.js'
import type { Grown } from './schema.js'
import type { Cuts } from './paving-cuts.js'

const close = 0.00001
interface Stretch {
  from: number
  to: number
  other?: Paved
  square?: boolean
}

function stretches(a: P2, b: P2, piece: Paved, cuts: Cuts) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    length = reach(dx, dy)
  if (length < close) return []
  const along = ([x, y]: P2) => ((x - a[0]) * dx + (y - a[1]) * dy) / length
  const found: Stretch[] = []
  const match = (outline: P2[], other?: Paved, square = false) => {
    for (let i = 0; i < outline.length; i++) {
      const p = outline[i]!,
        q = outline[(i + 1) % outline.length]!
      if (Math.abs(cross2(a, b, p)) > close * length || Math.abs(cross2(a, b, q)) > close * length) continue
      const from = Math.max(0, along(q)),
        to = Math.min(length, along(p))
      if (to - from > close) found.push({ from, to, other, square })
    }
  }
  const [w, s, e, n] = bounds([a, b])
  const box: Rect = [w - close, s - close, e + close, n + close]
  for (const cut of cuts.near(box)) {
    if (cut.piece && cut.piece !== piece) match(cut.outline, cut.piece)
    else if (cut.kind === 'house' || cut.kind === 'square') match(cut.outline, undefined, cut.kind === 'square')
  }
  const point = (d: number): P2 => [a[0] + (dx * d) / length, a[1] + (dy * d) / length]
  const result: { a: P2; b: P2; other?: Paved; square?: boolean }[] = []
  let start = 0
  for (const { from, to, other, square } of found.sort((x, y) => x.from - y.from)) {
    if (from > start + close) result.push({ a: point(start), b: point(from) })
    if ((other || square) && to > start + close)
      result.push({ a: point(Math.max(start, from)), b: point(to), other, square })
    start = Math.max(start, to)
  }
  if (length > start + close) result.push({ a: point(start), b })
  return result
}

export function finishEdges(grown: Grown, paving: Paving, cuts: Cuts, surface: Surface, lay: (piece: Paved) => void) {
  const borders: Border[] = []
  function edge(piece: Paved, p: P2, q: P2, collect: boolean) {
    for (const { a, b, other, square } of stretches(p, q, piece, cuts)) {
      const heights = (one: Paved): P2 => [levelOf(one, a), levelOf(one, b)]
      const left = heights(piece)
      if (!other) {
        if (collect && !square) borders.push({ a, b, piece })
        else paving.edges.push({ a, b, left, ...(square && { square: true }) })
        continue
      }
      const right = heights(other)
      if (Math.max(Math.abs(left[0] - right[0]), Math.abs(left[1] - right[1])) < close) continue
      if (piece.is !== other.is) {
        if (piece.is === 'walk') paving.kerbs.push({ a, b, road: right, walk: left, surface })
      } else if (Math.abs(a[0] - b[0]) < close ? a[1] < b[1] : a[0] < b[0]) paving.edges.push({ a, b, left, right })
    }
  }
  function visit(piece: Paved, collect: boolean) {
    const { outline } = piece
    for (const [i, p] of outline.entries()) edge(piece, p, outline[(i + 1) % outline.length]!, collect)
  }
  for (const piece of paving.pieces) visit(piece, true)
  const before = paving.pieces.length
  const outside = fillIslands(grown, paving, cuts, borders, lay)
  // Only an edge of a filled circuit can have gained a neighbour.
  for (const { a, b, piece, filled } of outside) {
    if (!piece) continue
    if (filled) edge(piece, a, b, false)
    else paving.edges.push({ a, b, left: [levelOf(piece, a), levelOf(piece, b)] })
  }
  for (const piece of paving.pieces.slice(before)) visit(piece, false)
}
