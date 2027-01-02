/** Where there is still room outside: nothing new stands in a way, before a door, in a house or in another thing. */
import { edges, clipAll } from '../../house/clipping.js'
import { nearby, pavingAt } from '../paved.js'
import { bounds } from '../../house/plan.js'
import type { P2, Rect } from '../../house/schema.js'
import { corners, farFrom, onPlan } from '../box.js'
import { reach } from '../dice.js'
import { nearestOn } from '../ground.js'
import { farFromPolys } from '../grades.js'
import type { Layout } from '../layout.js'
import type { Box, Grown, Tree } from '../schema.js'
import { HABITS } from '../species.js'
import { LEVEL, standAt } from '../stand.js'
import type { Around, Door } from './around.js'

/** Radius kept free for a trunk or shrub, in metres. */
export const trunkOf = ({ size, species }: Tree) =>
  size * (species ? Math.max(0.45, HABITS[species].trunk * 1.25) : 0.45)
/** From the plot of a house on, further away it can't be in the way. */
const NEAR = 3
/** Metres a side of the squares in which it is noted what is near: whoever looks at a spot looks only there. */
const CELL = 16
/** Largest query radius passed to `isFree` (callers ask up to 3 m): items are noted this far beyond their own edge so one cell suffices. */
const REACH = 4
/** A door needs so much room before it. */
const BEFORE = 2
/** And so much one who is about to cross a way. */
const WAIT = 1.5

interface Segment {
  a: P2
  b: P2
  wide: number
}

export type Land = Pick<
  Grown,
  'ground' | 'seed' | 'square' | 'ways' | 'water' | 'city' | 'layout' | 'fronts' | 'paths' | 'regions' | 'paving'
>

const cellOf = ([x, y]: P2) => Math.floor(x / CELL) * 4096 + Math.floor(y / CELL)
/** In all cells within so many metres of the rectangle around these points. */
function note<T>(cells: Map<number, T[]>, points: readonly P2[], far: number, one: T): void {
  const [west, south, east, north] = bounds([...points]).map((n, i) =>
    Math.floor((n + (i < 2 ? -far : far)) / CELL),
  ) as Rect
  for (let x = west; x <= east; x++)
    for (let y = south; y <= north; y++) {
      const key = x * 4096 + y
      const known = cells.get(key)
      if (known) known.push(one)
      else cells.set(key, [one])
    }
}

export class Site {
  /** What is within a cell of each cell: spots, lines, ways, houses, rectangles and paved fronts. */
  readonly #spots = new Map<number, { at: P2; far: number }[]>()
  readonly #lines = new Map<number, Segment[]>()
  readonly #ways = new Map<number, Segment[]>()
  readonly #pieces = new Map<number, P2[][]>()
  readonly #houses = new Map<number, Around[]>()
  readonly #boxes = new Map<number, Box[]>()
  readonly #fronts = new Map<number, Box[]>()

  constructor(
    readonly layout: Layout,
    readonly land: Land,
    readonly arounds: readonly Around[],
    readonly trees: readonly Tree[],
  ) {
    for (const { line, wide } of layout.ways)
      for (const [i, b] of line.entries()) {
        const a = line[i - 1]
        if (a) note(this.#ways, [a, b], CELL / 2 + wide / 2, { a, b, wide })
      }
    for (const region of layout.free?.regions ?? [])
      for (const piece of region.pieces) note(this.#pieces, piece, 2 * NEAR, piece)
    for (const around of arounds) note(this.#houses, corners(around.plot), 2 * NEAR, around)
    // A centimetre more: a turned box ends at a rounded corner.
    for (const box of land.fronts ?? []) note(this.#fronts, corners(box), 0.01, box)
    // Nothing stands where one comes to a crossing.
    for (const box of layout.city?.crossings ?? []) {
      const ends = [-1, 1].map((side) => onPlan(box, [side * (box.half[0] + WAIT), 0]))
      this.takeLine(ends, 2 * box.half[1])
    }
    for (const tree of trees) this.take(tree.at, trunkOf(tree))
    for (const { door, toPlan } of arounds) if (door) this.takeDoor(door, toPlan)
  }

  takeDoor({ at, out, wide }: Door, toPlan: (p: P2) => P2): void {
    this.takeLine([toPlan(at), toPlan([at[0] + out[0] * BEFORE, at[1] + out[1] * BEFORE])], wide)
  }

  /** Something round stands there from now on. */
  take(at: P2, far: number): void {
    note(this.#spots, [at], far + REACH, { at, far })
  }

  /** The same for a path, a fence or a hedge. */
  takeLine(line: readonly P2[], wide: number): void {
    for (const [i, b] of line.entries()) {
      const a = line[i - 1]
      if (a) note(this.#lines, [a, b], wide / 2 + REACH, { a, b, wide })
    }
  }

  /** The same for a rectangle. */
  takeBox(box: Box): void {
    note(this.#boxes, corners(box), REACH, box)
  }

  /** How far it is to the edge of the nearest way, less than 0 on it; never more than some metres, for further away it doesn't matter. */
  offWays(p: P2): number {
    let least = CELL / 2
    for (const { a, b, wide } of this.#ways.get(cellOf(p)) ?? [])
      least = Math.min(least, nearestOn([a, b], p).far - wide / 2)
    return least
  }

  /** Whether a point lies within `share` of a way's width from its centre line. */
  isOnWay(p: P2, share = LEVEL): boolean {
    return (this.#ways.get(cellOf(p)) ?? []).some(({ a, b, wide }) => nearestOn([a, b], p).far < wide * share)
  }

  /** Whether neither water nor its bank is there, up to so far to each side. */
  isDry(p: P2, far = 0): boolean {
    const { water } = this.layout
    return !water || water.off(p) > far
  }

  onStreet(p: P2) {
    return pavingAt(this.land.paving, p)
  }

  meetsStreet(box: Box, walkOnly = false) {
    const { paving } = this.land
    if (!paving) return false
    const ring = corners(box)
    const cut = edges(ring)
    for (const piece of nearby(paving, bounds(ring)))
      if ((!walkOnly || piece.is === 'walk') && clipAll(piece.outline, cut).length) return true
    return false
  }

  isPaved(p: P2): boolean {
    return this.layout.isPaved(p) || !!this.#fronts.get(cellOf(p))?.some((box) => farFrom(box, p) === 0)
  }

  isInside([x, y]: P2, margin: number): boolean {
    return Math.max(Math.abs(x), Math.abs(y)) < this.layout.size / 2 - margin
  }

  /** Whether something as wide as `far` (up to `REACH`) to each side has room there: `walls` metres from any house. */
  isFree(p: P2, far: number, walls = 0.3): boolean {
    const cell = cellOf(p)
    return (
      this.isInside(p, far + 1) &&
      this.isDry(p, far) &&
      this.offWays(p) > far + 0.2 &&
      !this.#spots.get(cell)?.some(({ at, far: other }) => reach(at[0] - p[0], at[1] - p[1]) < far + other + 0.15) &&
      !this.#lines.get(cell)?.some(({ a, b, wide }) => nearestOn([a, b], p).far < far + wide / 2 + 0.05) &&
      !this.#boxes.get(cell)?.some((box) => farFrom(box, p) < far + 0.05) &&
      !this.isAtHouse(p, far + walls)
    )
  }

  /** Whether a house, or what stands around it, is so near. */
  isAtHouse(p: P2, margin: number, but?: Around): boolean {
    const pieces = this.#pieces.get(cellOf(p))
    if (pieces && farFromPolys(pieces, p, margin) < margin) return true
    return (this.#houses.get(cellOf(p)) ?? []).some(
      (around) =>
        around !== but &&
        farFrom(around.plot, p) < NEAR + margin &&
        (around.isBlocked(around.fromPlan(p), margin) || around.isYard(around.fromPlan(p))),
    )
  }

  height(p: P2): number {
    return standAt(this.land, p)
  }
}
