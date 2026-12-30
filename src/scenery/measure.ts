/**
 * What a street plan is like in numbers: how it is joined, how crooked it is, how much of it has houses. To compare one way of laying out
 * places with another, over many seeds; nothing is decided by it when a place grows.
 */
import { pointInPolygon } from '../house/plan.js'
import type { P2 } from '../house/schema.js'
import { reach } from './dice.js'
import { nearestOn } from './ground.js'
import type { Grown, Way } from './schema.js'

export interface Measures {
  plots: number
  /** Metres of all ways. */
  length: number
  /** Spots where ways meet or cross; those at the square are one of them. */
  crossings: number
  /** Ends of ways that lead nowhere: neither to another way, nor to the square, to water or out of the place. */
  deadEnds: number
  /** How many ways around there are: 0 in a tree of ways, one for each block that is closed. */
  loops: number
  /** Ways one can't walk to from the square. */
  apart: number
  /** Degrees that the ways turn on 100 m. */
  bend: number
  /** The share of both sides of the ways that has plots beside it. */
  lined: number
  /** Plots a hectare of the land around all of them. */
  dense: number
  /** Metres to walk from the square to the plots: half of them are nearer, and the furthest. */
  walk: [half: number, most: number]
}

/** So near to a way another one ends at it. */
const JOINED = 1.5

/** A spot on a way: so many metres from where it begins. */
interface Stop {
  at: number
  node: number
}

const lengthsOf = (line: readonly P2[]): number[] => {
  let sum = 0
  return line.map((p, i) => {
    const before = line[i - 1]
    if (before) sum += reach(p[0] - before[0], p[1] - before[1])
    return sum
  })
}

/** Where two pieces cross, as shares of both; nothing when they don't. */
function crossOf([ax, ay]: P2, [bx, by]: P2, [cx, cy]: P2, [dx, dy]: P2): [number, number] | undefined {
  const [ux, uy, vx, vy] = [bx - ax, by - ay, dx - cx, dy - cy]
  const det = ux * vy - uy * vx
  if (Math.abs(det) < 1e-9) return undefined
  const [s, t] = [((cx - ax) * vy - (cy - ay) * vx) / det, ((cx - ax) * uy - (cy - ay) * ux) / det]
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? [s, t] : undefined
}

/** How many metres along a line the spot on it is that is nearest to a point, and how far that is. */
function metresAt(line: readonly P2[], lengths: readonly number[], p: P2): { at: number; far: number } {
  let best = { at: 0, far: Infinity }
  for (let i = 1; i < line.length; i++) {
    const { far, at } = nearestOn([line[i - 1]!, line[i]!], p)
    if (far < best.far) best = { far, at: lengths[i - 1]! + reach(at[0] - line[i - 1]![0], at[1] - line[i - 1]![1]) }
  }
  return best
}

/** The ways as a net: where each stops at a crossing, and which of these are the same one. Node 0 is the square. */
class Net {
  readonly stops: Stop[][]
  readonly lengths: number[][]
  /** Which node each has become one with. */
  #same = [0]

  constructor(
    readonly ways: readonly Way[],
    square: readonly P2[],
  ) {
    this.lengths = ways.map(({ line }) => lengthsOf(line))
    this.stops = ways.map(() => [])
    for (const [i, { line, wide }] of ways.entries()) {
      const isAt = (p: P2) =>
        pointInPolygon(p, [...square]) || nearestOn([...square, square[0]!], p).far < wide / 2 + JOINED
      const [first, last] = [line.findIndex(isAt), line.findLastIndex(isAt)]
      if (first >= 0) this.stops[i]!.push({ at: this.lengths[i]![first]!, node: 0 })
      if (last > first) this.stops[i]!.push({ at: this.lengths[i]![last]!, node: 0 })
      for (let j = 0; j < i; j++) this.#join(i, j)
    }
    if (!this.stops.some((own) => own.some(({ node }) => node === 0))) this.#pass()
    for (const own of this.stops) own.sort((a, b) => a.at - b.at)
  }

  /** In a city no way ends at the square, they go past it: one steps onto it from the nearest. */
  #pass(): void {
    const near = this.ways.map(({ line }, i) => metresAt(line, this.lengths[i]!, [0, 0]))
    const i = near.reduce((best, { far }, k) => (far < near[best]!.far ? k : best), 0)
    if (near[i]) this.stops[i]!.push({ at: near[i].at, node: 0 })
  }

  #join(i: number, j: number): void {
    const [a, b] = [this.ways[i]!, this.ways[j]!]
    const put = (one: number, other: number) => {
      const node = this.#nodeAt(i, one) ?? this.#nodeAt(j, other) ?? this.#same.push(this.#same.length) - 1
      this.stops[i]!.push({ at: one, node })
      this.stops[j]!.push({ at: other, node })
    }
    for (let m = 1; m < a.line.length; m++)
      for (let n = 1; n < b.line.length; n++) {
        const cross = crossOf(a.line[m - 1]!, a.line[m]!, b.line[n - 1]!, b.line[n]!)
        if (!cross) continue
        const on = (lengths: number[], k: number, share: number) =>
          lengths[k - 1]! + (lengths[k]! - lengths[k - 1]!) * share
        put(on(this.lengths[i]!, m, cross[0]), on(this.lengths[j]!, n, cross[1]))
      }
    // One that ends at the edge of the other, and doesn't quite reach its middle.
    for (const [one, other, k] of [
      [a, b, j],
      [b, a, i],
    ] as const)
      for (const [end, metres] of [
        [one.line[0]!, 0],
        [one.line.at(-1)!, this.lengths[k === j ? i : j]!.at(-1)!],
      ] as const) {
        const near = metresAt(other.line, this.lengths[k]!, end)
        if (near.far < other.wide / 2 + JOINED) put(...((k === j ? [metres, near.at] : [near.at, metres]) as P2))
      }
  }

  /** The node that is there already, within a way's width. */
  #nodeAt(way: number, at: number): number | undefined {
    return this.stops[way]!.find((stop) => Math.abs(stop.at - at) < this.ways[way]!.wide)?.node
  }

  /** All spots on a way that are one node are one stop. */
  stopsOf(way: number): Stop[] {
    return this.stops[way]!.filter(({ node }, i, all) => all[i - 1]?.node !== node)
  }

  /** How many nets there are that no way joins. */
  parts(nodes: ReadonlySet<number>): number {
    const root = new Map([...nodes].map((node) => [node, node]))
    const top = (node: number): number => (root.get(node) === node ? node : top(root.get(node)!))
    for (const i of this.ways.keys())
      for (const [k, { node }] of this.stopsOf(i).entries()) if (k) root.set(top(node), top(this.stopsOf(i)[0]!.node))
    return new Set([...nodes].map(top)).size
  }

  /** Metres to walk from the square to each node. */
  walks(): Map<number, number> {
    const next = new Map<number, [number, number][]>()
    const link = (a: number, b: number, far: number) => next.set(a, [...(next.get(a) ?? []), [b, far]])
    for (const i of this.ways.keys())
      for (const [k, to] of this.stopsOf(i).entries()) {
        const from = this.stopsOf(i)[k - 1]
        if (!from) continue
        link(from.node, to.node, to.at - from.at)
        link(to.node, from.node, to.at - from.at)
      }
    const far = new Map([[0, 0]])
    const open = [0]
    while (open.length) {
      const node = open.shift()!
      for (const [to, metres] of next.get(node) ?? []) {
        const sum = far.get(node)! + metres
        if (sum >= (far.get(to) ?? Infinity) - 1e-9) continue
        far.set(to, sum)
        open.push(to)
      }
    }
    return far
  }
}

/** The land around some points: the area of their hull, in square metres. */
function hullOf(points: readonly P2[]): number {
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: readonly P2[]) => {
    const hull: P2[] = []
    for (const p of list) {
      while (hull.length > 1) {
        const [a, b] = [hull.at(-2)!, hull.at(-1)!]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        hull.pop()
      }
      hull.push(p)
    }
    return hull.slice(0, -1)
  }
  const hull = [...half(sorted), ...half(sorted.toReversed())]
  return Math.abs(hull.reduce((sum, [x, y], i) => sum + x * hull[(i + 1) % hull.length]![1] - y * hull[(i + 1) % hull.length]![0], 0)) / 2 // prettier-ignore
}

/** `ids`: only these plots count, those with a house for example. */
export function measureLayout(
  { ways, square, plots: all, ground }: Pick<Grown, 'ways' | 'square' | 'plots' | 'ground'>,
  ids?: ReadonlySet<string>,
): Measures {
  const plots = ids ? all.filter(({ id }) => ids.has(id)) : all
  const net = new Net(ways, square)
  const walks = net.walks()
  const length = net.lengths.reduce((sum, own) => sum + own.at(-1)!, 0)
  const nodes = new Set<number>()
  let [links, deadEnds, turned, apart] = [0, 0, 0, 0]
  for (const [i, { line, until }] of ways.entries()) {
    const stops = net.stopsOf(i)
    for (const { node } of stops) nodes.add(node)
    links += Math.max(0, stops.length - 1)
    if (!stops.some(({ node }) => walks.has(node))) apart++
    const whole = net.lengths[i]!.at(-1)!
    for (const [end, at] of [
      [line[0]!, 0],
      [line.at(-1)!, whole],
    ] as const) {
      const isOut = Math.max(Math.abs(end[0]), Math.abs(end[1])) > ground.size / 2 - 2
      const isMet = net.stops[i]!.some((stop) => Math.abs(stop.at - at) < ways[i]!.wide)
      if (!isOut && !isMet && !(until && at)) deadEnds++
    }
    for (let k = 2; k < line.length; k++) {
      const [a, b, c] = [line[k - 2]!, line[k - 1]!, line[k]!]
      const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]]
      turned += (Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180) / Math.PI
    }
  }
  const wide = plots.filter(({ way }) => way).reduce((sum, { half }) => sum + 2 * half[0], 0)
  const far = plots.map((plot) => {
    const i = ways.findIndex(({ id }) => id === plot.way)
    if (i < 0) return 0
    const { at } = metresAt(ways[i]!.line, net.lengths[i]!, plot.at)
    return Math.min(...net.stops[i]!.map((stop) => (walks.get(stop.node) ?? Infinity) + Math.abs(stop.at - at)))
  })
  const sorted = far.filter(Number.isFinite).sort((a, b) => a - b)
  return {
    plots: plots.length,
    length: Math.round(length),
    crossings: nodes.size,
    deadEnds,
    loops: links - nodes.size + net.parts(nodes),
    apart,
    bend: Math.round((turned / Math.max(1, length)) * 100),
    lined: Math.round((wide / Math.max(1, 2 * length)) * 100) / 100,
    dense: plots.length > 2 ? Math.round((plots.length / hullOf(plots.map(({ at }) => at))) * 1e5) / 10 : 0,
    walk: [Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0), Math.round(sorted.at(-1) ?? 0)],
  }
}

/** In one line, for whoever compares many. */
export const measureLine = ({ plots, length, crossings, deadEnds, loops, apart, bend, lined, dense, walk }: Measures) =>
  [
    `${plots} plots`,
    `${length} m of ways, ${Math.round(lined * 100)} % lined`,
    `${crossings} crossings, ${loops} loops, ${deadEnds} dead ends`,
    ...(apart ? [`${apart} ways CUT OFF from the square`] : []),
    `bend ${bend} deg/100 m`,
    `${dense} plots/ha`,
    `walk ${walk[0]} m, at most ${walk[1]}`,
  ].join('; ')
