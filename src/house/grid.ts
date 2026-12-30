/** The plan in squares of 10 cm, for the question where one can stand: the checks of rooms and the ways through a house go by the same. */
import type { Column } from './filled.js'
import { pointInPolygon } from './plan.js'
import type { P2, Rect } from './schema.js'

/** Of the squares it is walked on, in metres. */
export const STEP = 0.1
/** Half of what one needs to get through. */
export const REACH = 0.26
/** The same past a thing, less by half a square: whether there are squares in a narrow way is chance. */
const PAST = REACH - STEP / 2

export class Grid {
  readonly corner: P2
  readonly across: number
  readonly up: number

  constructor([w, s, e, n]: Rect) {
    this.corner = [w, s]
    this.across = Math.ceil((e - w) / STEP)
    this.up = Math.ceil((n - s) / STEP)
  }

  get count(): number {
    return this.across * this.up
  }

  /** The middle of a square. */
  at(i: number): P2 {
    const [w, s] = this.corner
    return [w + ((i % this.across) + 0.5) * STEP, s + (Math.floor(i / this.across) + 0.5) * STEP]
  }

  /** The square a point is in, or -1. */
  cell([x, y]: P2): number {
    const [column, row] = [Math.floor((x - this.corner[0]) / STEP), Math.floor((y - this.corner[1]) / STEP)]
    return column < 0 || row < 0 || column >= this.across || row >= this.up ? -1 : row * this.across + column
  }

  /** A free square near a point, or -1. */
  near(cells: Uint8Array, [x, y]: P2, most: number, ok?: (i: number) => boolean): number {
    let [best, off] = [-1, most]
    const [w, s] = this.corner
    const [column, row] = [Math.floor((x - w) / STEP), Math.floor((y - s) / STEP)]
    const reach = Math.ceil(most / STEP)
    for (let j = Math.max(0, row - reach); j <= Math.min(this.up - 1, row + reach); j++)
      for (let k = Math.max(0, column - reach); k <= Math.min(this.across - 1, column + reach); k++) {
        const i = j * this.across + k
        if (!cells[i]) continue
        const far = Math.hypot(w + (k + 0.5) * STEP - x, s + (j + 0.5) * STEP - y)
        if (far < off && (!ok || ok(i))) [best, off] = [i, far]
      }
    return best
  }

  /** The squares whose middles are in a box. */
  *within([west, south, east, north]: Rect): Generator<number> {
    const [w, s] = this.corner
    const first = (edge: number, from: number) => Math.max(0, Math.floor((edge - from) / STEP))
    for (let j = first(south, s); j < this.up && s + j * STEP < north; j++)
      for (let k = first(west, w); k < this.across && w + k * STEP < east; k++) yield j * this.across + k
  }

  /** Takes away where one can't stand for a convex shape; in `narrow` squares one may be so near to it. */
  block(
    free: Uint8Array,
    { outline, box: [w, s, e, n] }: Pick<Column, 'outline' | 'box'>,
    narrow?: { squares: ReadonlySet<number>; reach: number },
  ): void {
    for (const i of this.within([w - PAST, s - PAST, e + PAST, n + PAST]))
      if (free[i] && isNearer(this.at(i), outline, narrow?.squares.has(i) ? narrow.reach : PAST)) free[i] = 0
  }

  /** Lets one stand in an outline. */
  open(free: Uint8Array, outline: P2[], box: Rect): void {
    for (const i of this.within(box)) if (!free[i] && pointInPolygon(this.at(i), outline)) free[i] = 1
  }
}

/** Whether a point is in a convex outline or nearer to it than this. */
export function isNearer([x, y]: P2, outline: P2[], reach: number): boolean {
  let [left, right] = [true, true]
  for (const [i, [ax, ay]] of outline.entries()) {
    const [bx, by] = outline[(i + 1) % outline.length]!
    const [dx, dy, px, py] = [bx - ax, by - ay, x - ax, y - ay]
    const cross = dx * py - dy * px
    if (cross < 0) left = false
    if (cross > 0) right = false
    const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
    if ((px - dx * t) ** 2 + (py - dy * t) ** 2 < reach * reach) return true
  }
  return left || right
}
