/** The hills, and how the ground is levelled for the square, the ways and every plot. */
import { pointInPolygon } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import type { Steps } from '../steps.js'
import { farFrom, onPlan } from './box.js'
import { bumps, mm, reach, smooth } from './dice.js'
import type { Layout } from './layout.js'
import { isGraded, terraced, terraceAt } from './grades.js'
import { KINDS } from './kinds.js'
import { regionAt } from './regions.js'
import type { Box, Ground, Grown, Way } from './schema.js'
import type { Square } from './square.js'
import { QUAY } from './water/body.js'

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

const flat: Heights = () => 0

/**
 * The hills before anything is levelled, from `level` metres on: the highest point is `hills` above the square. With
 * `share` they are lower in some spots, there from 0 to 1.
 */
export function hillsOf(
  seed: number,
  size: number,
  hills: number,
  { level }: Pick<Square, 'level'>,
  share: Heights = () => 1,
): Heights {
  if (!hills) return flat
  const large = bumps(85, seed, 'hills')
  const small = bumps(37, seed, 'knolls')
  const shape = ([x, y]: P2) => {
    const r = reach(x, y)
    const rise = smooth((r - level) / FULL)
    return share([x, y]) * rise * (0.55 * large(x, y) + 0.25 * small(x, y) + 0.2 * smooth(r / 160))
  }
  let top = 0
  const { count } = gridOf(size)
  for (let i = 0; i < (count + 1) ** 2; i++) top = Math.max(top, shape(pointOf(size, count, i)))
  if (!top) return flat
  return (p) => mm((shape(p) * hills) / top)
}

const gridOf = (size: number) => ({ size, count: Math.round(size / CELL) })
const pointOf = (size: number, count: number, i: number): P2 => [
  ((i % (count + 1)) / count - 0.5) * size,
  (Math.floor(i / (count + 1)) / count - 0.5) * size,
]

/** What of a way is closest to a point: how far it is, and where. */
export function nearestOn(line: readonly P2[], [x, y]: P2, from = 0, to = line.length): { far: number; at: P2 } {
  let best = Infinity
  let [bestX, bestY] = line[from]!
  for (let i = from + 1; i < to; i++) {
    const a = line[i - 1]!,
      b = line[i]!
    const ax = a[0],
      ay = a[1],
      dx = b[0] - ax,
      dy = b[1] - ay
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    const px = ax + dx * t,
      py = ay + dy * t
    const far = (x - px) * (x - px) + (y - py) * (y - py)
    if (far < best) {
      best = far
      bestX = px
      bestY = py
    }
  }
  return { far: Math.sqrt(best), at: [bestX, bestY] }
}

type Levelled = Omit<Layout, 'plots'> & {
  plots: readonly (Box & { id?: string; height: number; free?: boolean })[]
  footprints?: Record<string, P2[][]>
}
/** The ground as it is in the end. Every ordinary plot is level, used or not, so that it never changes with the houses. */
export function* levelled({
  size,
  hills,
  square,
  paving,
  ways,
  plots: all,
  water,
  streets,
  footprints,
}: Levelled): Steps<Ground> {
  const plots = all.filter((p) => !p.free)
  const { count } = gridOf(size)
  if (isGraded(ways))
    return yield* terraced({ size, hills, square, paving, ways, streets, plots, water, footprints }, count)
  // Levelling zero against zero leaves every grid point at zero.
  if (hills === flat && plots.every((plot) => plot.height === 0))
    return { size, count, heights: new Array<number>((count + 1) ** 2).fill(0) }
  const points = Array.from({ length: (count + 1) ** 2 }, (_, i) => pointOf(size, count, i))
  const levels = points.map(() => ({ sum: 0, total: 0, most: 0 }))
  const cell = (n: number, round: (n: number) => number) =>
    Math.min(count, Math.max(0, round((n / size + 0.5) * count)))
  /** The points of the grid around a spot that may come within its run-out. */
  const around = ([x, y]: P2, reaches: number): number[] => {
    const [w, e] = [cell(x - reaches, Math.ceil), cell(x + reaches, Math.floor)]
    const [s, n] = [cell(y - reaches, Math.ceil), cell(y + reaches, Math.floor)]
    const indices: number[] = []
    for (let j = s; j <= n; j++) for (let i = w; i <= e; i++) indices.push(j * (count + 1) + i)
    return indices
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
  const squareCenter: P2 = square.center ?? [0, 0]
  const squareHeight = square.center ? hills(squareCenter) : 0
  for (const i of around(squareCenter, square.radius + APRON + RUNOUT))
    level(i, square.off(points[i]!) - APRON, squareHeight)
  for (const place of streets?.open.slice(1) ?? []) {
    const { outline } = place
    const rim = [...outline, outline[0]!]
    const center = outline[0]!
    const radius = Math.max(...outline.map((p) => reach(p[0] - center[0], p[1] - center[1])))
    const height = hills(center)
    for (const i of around(center, radius + APRON + RUNOUT)) {
      const p = points[i]!
      level(i, (pointInPolygon(p, outline) ? 0 : nearestOn(rim, p).far) - APRON, height)
    }
  }
  for (const site of streets?.sites ?? []) {
    const height = hills(onPlan(site, [0, -site.half[1]]))
    for (const i of around(site.at, reach(...site.half) + APRON + RUNOUT))
      level(i, farFrom(site, points[i]!) - APRON, height)
  }
  for (const { line, wide } of ways) {
    const beside = wide / 2 + APRON / 2
    const samples = streets
      ? line.flatMap((p, i) => {
          const q = line[i + 1]
          if (!q) return [p]
          const count = Math.ceil(reach(q[0] - p[0], q[1] - p[1]) / STEP)
          return Array.from({ length: count }, (_, j): P2 => [
            p[0] + ((q[0] - p[0]) * j) / count,
            p[1] + ((q[1] - p[1]) * j) / count,
          ])
        })
      : line
    const near = new Set<number>()
    for (const p of samples) for (const i of around(p, beside + RUNOUT + STEP)) near.add(i)
    for (const i of near) {
      const { far, at } = nearestOn(line, points[i]!)
      if (far < beside + RUNOUT && !water?.isBank(points[i]!)) level(i, far - beside, hills(at))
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
    const natural = most === 1 ? 0 : hills(points[i]!)
    heights.push(mm(total ? natural * (1 - most) + (sum / total) * most : natural))
    if (i % 1000 === 0) yield
  }
  return { size, count, heights }
}

/** Metres beyond the edge after which the hills there are as high as they get, and how far from a way they begin. */
const RIM = 110
const GAP = [12, 60] as const
/** The ground goes on as at its edge, in larger and larger cells: nobody sees where the place ends. Metres beyond the edge. */
export const BEYOND = [6, 16, 34, 70, 140, 280]
/** A sea goes on for longer: nobody sees where it ends. */
export const HORIZON = 900

/** Where the ground is cut from west to east, and from south to north, as it is drawn. */
export function cutsOf({ size, count }: Ground): number[] {
  const inner = Array.from({ length: count + 1 }, (_, i) => (i / count - 0.5) * size)
  return [...BEYOND.toReversed().map((far) => -size / 2 - far), ...inner, ...BEYOND.map((far) => size / 2 + far)]
}

/** The same for water, which goes on further. */
export const waterCutsOf = (ground: Ground): number[] => {
  const cuts = cutsOf(ground)
  const far = ground.size / 2 + HORIZON
  return [-far, ...cuts, far]
}

/** Between which of these cuts a number is, and how far from the first to the second. */
function cellOf({ size, count }: Ground, n: number): [from: number, to: number, share: number] {
  const out = Math.abs(n) - size / 2
  if (out <= 0) {
    const i = Math.min(count - 1, Math.floor((n / size + 0.5) * count))
    return [(i / count - 0.5) * size, ((i + 1) / count - 0.5) * size, (n / size + 0.5) * count - i]
  }
  const found = BEYOND.findIndex((far) => far >= out)
  const k = found < 0 ? BEYOND.length - 1 : found
  const [near, far] = [BEYOND[k - 1] ?? 0, BEYOND[k]!]
  const share = Math.min(1, (out - near) / (far - near))
  return n < 0 ? [-size / 2 - far, -size / 2 - near, 1 - share] : [size / 2 + near, size / 2 + far, share]
}

type Place = Partial<Grown> & { ground: Ground }

/** The hills beyond the edge as they are drawn, in flat triangles. */
function rimAt(place: Place, [x, y]: P2): number {
  const { ground } = place
  if (!KINDS[ground.kind ?? 'meadow'].rim || Math.max(Math.abs(x), Math.abs(y)) <= ground.size / 2) return 0
  const [[west, east, s], [south, north, t]] = [cellOf(ground, x), cellOf(ground, y)]
  const at = (p: P2) => hillBeyond(place, p)
  const [second, third] = [at([east, south]), at([west, north])]
  if (s + t <= 1) return at([west, south]) * (1 - s - t) + second * s + third * t
  return at([east, north]) * (s + t - 1) + third * (1 - s) + second * (1 - t)
}

/** How far it is to water; there it is 0. */
const offWater = (water: Grown['water'], p: P2): number =>
  Math.min(
    Infinity,
    ...(water?.waters ?? []).map(({ outline }) =>
      pointInPolygon(p, outline) ? 0 : nearestOn([...outline, outline[0]!], p).far,
    ),
  )

/** How far it is to where a way would go on beyond its end. */
function offWays(ways: readonly Way[], p: P2): number {
  const beyond = ([ax, ay]: P2, last: P2, is: Way['is']) => {
    const by = is ? 900 / reach(last[0] - ax, last[1] - ay) : 200
    const on: P2 = [last[0] + (last[0] - ax) * by, last[1] + (last[1] - ay) * by]
    return nearestOn([last, on], p).far
  }
  return Math.min(
    ...ways.map(({ line, until, through, is }) =>
      Math.min(
        until ? Infinity : beyond(line.at(-2)!, line.at(-1)!, is),
        through ? beyond(line[1]!, line[0]!, is) : Infinity,
      ),
    ),
  )
}

const openFrom = (far: number) => smooth((far - GAP[0]) / (GAP[1] - GAP[0]))

/** From 0, in a gap for a way or for water, to 1: how high something beyond the edge may be. */
export const openAt = ({ ways, water }: Pick<Grown, 'ways' | 'water'>, p: P2): { ways: number; water: number } => ({
  ways: openFrom(offWays(ways, p)),
  water: openFrom(offWater(water, p)),
})

/** Low hills beyond the edge, where the ground has some. The ways go on through gaps. */
function hillBeyond({ ground: { size, kind = 'meadow' }, seed, ways, water }: Place, p: P2): number {
  const out = Math.max(Math.abs(p[0]), Math.abs(p[1])) - size / 2
  const { rim } = KINDS[kind]
  if (!rim || out <= 0 || seed === undefined || !ways) return 0
  const open = openFrom(Math.min(offWays(ways, p), offWater(water, p)))
  if (!open) return 0
  return mm(rim * smooth(out / RIM) * open * (0.35 + 0.65 * bumps(70, seed, 'rim')(...p)))
}

/**
 * How high the ground is at a point of the plan, as it is drawn: in flat triangles. Outside as at its edge, and with the
 * hills that some kinds of ground have there.
 */
export function heightAt(place: Place, p: P2): number {
  const region = regionAt(place.regions, p)
  if (region) return region.height
  if (isGraded(place.ways)) {
    const height = terraceAt(place, p)
    if (height !== undefined) return height
  }
  const canal = place.water?.waters.find((w) => w.kind === 'canal' && pointInPolygon(p, w.outline))
  return canal ? canal.level - QUAY.depth : gridAt(place, p)
}

/** The grid under terraces and canals, or the height of the free house that owns this spot. */
export function landAt(place: Place, p: P2): number {
  return regionAt(place.regions, p)?.height ?? gridAt(place, p)
}

function gridAt(place: Place, p: P2): number {
  return withinAt(place.ground, p) + rimAt(place, p)
}

function withinAt({ size, count, heights }: Ground, [x, y]: P2): number {
  const cell = (n: number) => Math.min(count, Math.max(0, (n / size + 0.5) * count))
  const [u, v] = [cell(x), cell(y)]
  const [i, j] = [Math.min(count - 1, Math.floor(u)), Math.min(count - 1, Math.floor(v))]
  const at = (di: number, dj: number) => heights[(j + dj) * (count + 1) + i + di]!
  const [s, t] = [u - i, v - j]
  // Cut from the north-west to the south-east.
  if (s + t <= 1) return at(0, 0) + (at(1, 0) - at(0, 0)) * s + (at(0, 1) - at(0, 0)) * t
  return at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - s) + (at(1, 0) - at(1, 1)) * (1 - t)
}
