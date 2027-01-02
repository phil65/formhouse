/** The streets underfoot, including the index so a copy can be walked on straight away. */
import type { Half } from '../house/clipping.js'
import { cross2 } from '../house/convex.js'
import type { P2, Rect, Surface } from '../house/schema.js'
import { reach } from './dice.js'
import type { Grown, Way } from './schema.js'

export interface Paved {
  way: string
  is: 'road' | 'walk'
  flush?: true
  surface: Surface
  /** Convex, counter-clockwise, disjoint from all others. */
  outline: P2[]
  /** Height at [x,y] is a + b x + c y. */
  plane: [number, number, number]
}

/** The pavement is on the left, with heights at both ends. */
export interface Kerb {
  a: P2
  b: P2
  road: P2
  walk: P2
  surface: Surface
}

export interface Paving {
  pieces: Paved[]
  kerbs: Kerb[]
  /** Exposed edges and steps between two roads or two pavements. */
  edges: { a: P2; b: P2; left: P2; right?: P2; square?: true }[]
  cells: Record<number, number[]>
}

export const stationCount = (a: P2, b: P2) => Math.ceil(reach(b[0] - a[0], b[1] - a[1]) / 2.5)

export const isRoad = ({ paths }: Pick<Grown, 'paths'>, way: Way) =>
  way.is !== 'footpath' && way.is !== 'stairs' && !paths?.includes(way.id)

export const levelOf = ({ plane: [a, b, c] }: Paved, [x, y]: P2) => a + b * x + c * y

const cell = (n: number) => Math.floor(n / 8)
const key = (i: number, j: number) => i * 4096 + j

export const cellAt = ([x, y]: P2) => key(cell(x), cell(y))

export function visitCells([west, south, east, north]: Rect, visit: (id: number) => void) {
  for (let i = cell(west); i <= cell(east); i++) for (let j = cell(south); j <= cell(north); j++) visit(key(i, j))
}

export function pavingAt(paving: Paving | undefined, p: P2): Paved | undefined {
  if (!paving) return
  const local = paving.cells[cellAt(p)]
  if (!local) return
  for (const i of local) {
    const piece = paving.pieces[i]!
    if (piece.outline.every((a, k, all) => cross2(a, all[(k + 1) % all.length]!, p) >= -1e-8)) return piece
  }
}

/** Most neighbours touch at most along an edge. Reject them before clipping the polygon into pieces. */
export function outside(outline: P2[], planes: Half[]) {
  for (const inside of planes) if (outline.every((p) => inside(p) <= 0)) return true
  return false
}

/** Only the pieces in cells touched by the rectangle. */
export function nearby(paving: Paving, box: Rect) {
  const pieces = new Set<Paved>()
  visitCells(box, (key) => {
    for (const index of paving.cells[key] ?? []) pieces.add(paving.pieces[index]!)
  })
  return pieces
}
