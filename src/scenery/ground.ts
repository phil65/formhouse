/** The hills, and how the ground is levelled for the square, the ways and every plot. */
import type { P2 } from '../house/schema.js'
import type { Steps } from '../steps.js'
import { farFrom } from './box.js'
import { bumps, mm, reach, smooth } from './dice.js'
import type { Layout } from './layout.js'
import type { Ground } from './schema.js'
import type { Square } from './square.js'

/** So many metres from where they begin hills are as high as they get. */
const FULL = 67
/** Points on a way are so far apart. */
export const STEP = 4
/** Metres a cell, about. */
const CELL = 2
/** How far a level spot reaches beyond what stands on it, and how far it runs out into the slope. */
const APRON = 1.4
const RUNOUT = 3.5

export type Heights = (p: P2) => number

/** The hills before anything is levelled, from `level` metres on: the highest point is `hills` above the square. */
export function hillsOf(seed: number, size: number, hills: number, { level }: Square): Heights {
  if (!hills) return () => 0
  const large = bumps(85, seed, 'hills')
  const small = bumps(37, seed, 'knolls')
  const shape = ([x, y]: P2) => {
    const r = reach(x, y)
    const rise = smooth((r - level) / FULL)
    return rise * (0.55 * large(x, y) + 0.25 * small(x, y) + 0.2 * smooth(r / 160))
  }
  let top = 0
  const { count } = gridOf(size)
  for (let i = 0; i < (count + 1) ** 2; i++) top = Math.max(top, shape(pointOf(size, count, i)))
  return (p) => mm((shape(p) * hills) / top)
}

const gridOf = (size: number) => ({ size, count: Math.round(size / CELL) })
const pointOf = (size: number, count: number, i: number): P2 => [
  ((i % (count + 1)) / count - 0.5) * size,
  (Math.floor(i / (count + 1)) / count - 0.5) * size,
]

/** What of a way is closest to a point: how far it is, and where. */
export function nearestOn(line: readonly P2[], [x, y]: P2): { far: number; at: P2 } {
  let best = Infinity
  let [bestX, bestY] = line[0]!
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!
    const [bx, by] = line[i]!
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    const [px, py] = [ax + dx * t, ay + dy * t]
    const far = (x - px) * (x - px) + (y - py) * (y - py)
    if (far < best) [best, bestX, bestY] = [far, px, py]
  }
  return { far: Math.sqrt(best), at: [bestX, bestY] }
}

/** The ground as it is in the end. Every plot is level, used or not, so that it never changes with the houses. */
export function* levelled({ size, hills, square: { radius }, ways, plots }: Layout): Steps<Ground> {
  const { count } = gridOf(size)
  const points = Array.from({ length: (count + 1) ** 2 }, (_, i) => pointOf(size, count, i))
  const levels = points.map(() => ({ sum: 0, total: 0, most: 0 }))
  const cell = (n: number, round: (n: number) => number) =>
    Math.min(count, Math.max(0, round((n / size + 0.5) * count)))
  /** The points of the grid around a spot that may come within its run-out. */
  const around = ([x, y]: P2, reaches: number): number[] => {
    const [w, e] = [cell(x - reaches, Math.ceil), cell(x + reaches, Math.floor)]
    const [s, n] = [cell(y - reaches, Math.ceil), cell(y + reaches, Math.floor)]
    return Array.from({ length: Math.max(0, n - s + 1) }, (_, j) => j + s).flatMap((j) =>
      Array.from({ length: Math.max(0, e - w + 1) }, (_, i) => j * (count + 1) + i + w),
    )
  }
  /** So far from the edge of a level spot. What one stands on counts far more than what is beside it. */
  const level = (i: number, far: number, height: number) => {
    if (far >= RUNOUT) return
    const share = 1 - smooth(far / RUNOUT)
    const off = Math.max(0, far) + 0.05
    const weight = share / (off * off)
    const at = levels[i]!
    at.sum += weight * height
    at.total += weight
    at.most = Math.max(at.most, share)
  }
  for (const i of around([0, 0], radius + APRON + RUNOUT)) level(i, reach(...points[i]!) - radius - APRON, 0)
  for (const { line, wide } of ways) {
    const beside = wide / 2 + APRON / 2
    const near = new Set(line.flatMap((p) => around(p, beside + RUNOUT + STEP)))
    for (const i of near) {
      const { far, at } = nearestOn(line, points[i]!)
      if (far < beside + RUNOUT) level(i, far - beside, hills(at))
    }
    yield
  }
  for (const plot of plots) {
    for (const i of around(plot.at, reach(...plot.half) + APRON + RUNOUT))
      level(i, farFrom(plot, points[i]!) - APRON, plot.height)
    yield
  }
  const heights: number[] = []
  for (const [i, { sum, total, most }] of levels.entries()) {
    const natural = hills(points[i]!)
    heights.push(mm(total ? natural * (1 - most) + (sum / total) * most : natural))
    if (i % 1000 === 0) yield
  }
  return { size, count, heights }
}

/** How high the ground is at a point of the plan, as it is drawn: in flat triangles. Outside as at its edge. */
export function heightAt({ ground: { size, count, heights } }: { ground: Ground }, [x, y]: P2): number {
  const cell = (n: number) => Math.min(count, Math.max(0, (n / size + 0.5) * count))
  const [u, v] = [cell(x), cell(y)]
  const [i, j] = [Math.min(count - 1, Math.floor(u)), Math.min(count - 1, Math.floor(v))]
  const at = (di: number, dj: number) => heights[(j + dj) * (count + 1) + i + di]!
  const [s, t] = [u - i, v - j]
  // Cut from the north-west to the south-east.
  if (s + t <= 1) return at(0, 0) + (at(1, 0) - at(0, 0)) * s + (at(0, 1) - at(0, 0)) * t
  return at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - s) + (at(1, 0) - at(1, 1)) * (1 - t)
}
