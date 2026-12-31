import { pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { aheadOf, meet, onPlan } from '../box.js'
import { angleOf, chance, mm, reach, smooth, towards } from '../dice.js'
import { gradeOf, isGraded } from '../grades.js'
import { nearestOn } from '../ground.js'
import type { Lie } from '../layout.js'
import { isOnLand, plotFrom } from '../plots.js'
import type { Box, Plot } from '../schema.js'
import type { Room } from '../style.js'
import { along, lengthOf } from '../ways.js'
import { banksOf } from '../water/canals.js'
import { walksFrom } from './network.js'
import type { Streets } from './types.js'

export interface BesideOptions {
  size: number
  seed: number
  hills: Lie['hills']
  water?: Lie['water']
  roomAt?: (way: string) => Room
  gap?: number
}

/** A street has to miss the whole rectangle, even where it just clips a rear corner. */
export function clearOf({ ways, open, sites = [], rails = [] }: Streets, banks: P2[][] = []) {
  const outlines = [...open.map((place) => place.outline), ...banks]
  const edges = [...ways, ...outlines.map((outline) => ({ line: [...outline, outline[0]!], wide: 0 }))].flatMap(
    ({ line, wide }) =>
      line.slice(1).map((b, i) => {
        const a = line[i]!
        const r = wide / 2 + 0.12
        // A corner of the enlarged rectangle can move diagonally.
        const margin = r * Math.SQRT2
        return {
          a,
          step: [b[0] - a[0], b[1] - a[1]] as P2,
          r,
          west: Math.min(a[0], b[0]) - margin,
          east: Math.max(a[0], b[0]) + margin,
          south: Math.min(a[1], b[1]) - margin,
          north: Math.max(a[1], b[1]) + margin,
        }
      }),
  )
  for (const rail of rails) {
    if (rail.kind === 'tram') continue
    const r = (rail.gauge ?? 1.435) / 2 + 1.2
    const margin = r * Math.SQRT2
    for (let i = 0; i < rail.line.length - 1; i++) {
      if (rail.levels?.length === rail.line.length && rail.levels[i]! > 4 && rail.levels[i + 1]! > 4) continue
      const a = rail.line[i]!
      const b = rail.line[i + 1]!
      edges.push({
        a,
        step: [b[0] - a[0], b[1] - a[1]] as P2,
        r,
        west: Math.min(a[0], b[0]) - margin,
        east: Math.max(a[0], b[0]) + margin,
        south: Math.min(a[1], b[1]) - margin,
        north: Math.max(a[1], b[1]) + margin,
      })
    }
  }
  return (box: Box) => {
    const {
      at: [x, y],
      half: [w, d],
    } = box
    const radius = reach(w, d)
    for (const edge of edges) {
      if (x + radius < edge.west || x - radius > edge.east || y + radius < edge.south || y - radius > edge.north)
        continue
      const { r, a, step } = edge
      const hit = aheadOf({ at: box.at, rotation: box.rotation, half: [w + r, d + r] }, a, step)
      if (hit !== undefined && hit <= 1) return false
    }
    return !outlines.some((outline) => pointInPolygon(box.at, outline)) && !sites.some((site) => meet(site, box, 0.5))
  }
}

export function inWalkingOrder({ open, ways, sites, canals }: Streets, plots: Plot[]) {
  const walks = walksFrom(open[0]!.outline, ways)
  // A second cluster grows just inside the gate while the market fills.
  const gate = isGraded(ways) && sites?.some((site) => site.is === 'gate') && walksFrom([ways[0]!.line[0]!], ways)
  const quays = canals?.length && new Set(ways.filter((way) => way.is === 'street').map((way) => way.id))
  const order = (plot: Plot) => {
    const far = walks.far(plot)
    if (gate) return Math.min(far, 25 + 2 * gate.far(plot))
    // Beyond the market the two banks fill before the lanes behind them.
    if (quays && plot.way && quays.has(plot.way)) return Math.min(far, 55 + (far - 55) * 0.58)
    return far
  }
  return plots
    .map((plot) => ({ plot, far: order(plot) }))
    .sort((a, b) => a.far - b.far)
    .map(({ plot }) => plot)
}

/** Plots that were there before the hills and the water, which can also move a way by a little. */
export function settled(streets: Streets, plots: Plot[], size: number, lie: Lie): Plot[] {
  const clear = clearOf(streets)
  return plots
    .map((plot) => {
      const way = streets.ways.find(({ id }) => id === plot.way)
      if (!way) return plot
      return { ...plot, height: lie.hills(nearestOn(way.line, onPlan(plot, [0, -plot.half[1]])).at) }
    })
    .filter((plot) => clear(plot) && isOnLand(plot, size, lie))
}

/** The last house in a row can take a corner too narrow for another house. */
function toCorner(plot: Plot, side: number, ways: Streets['ways'], low: number, high: number): Plot | undefined {
  const end = onPlan(plot, [side * plot.half[0], -plot.half[1]])
  let left = Infinity
  for (const other of ways)
    if (other.id !== plot.way) left = Math.min(left, nearestOn(other.line, end).far - other.wide / 2)
  if (left >= low || left <= 0.8) return
  const by = mm(Math.min(high - 2 * plot.half[0], left - 0.45) / 2)
  return {
    ...plot,
    at: onPlan(plot, [side * by, 0]).map(mm) as P2,
    half: [mm(plot.half[0] + by), plot.half[1]],
  }
}

/** The first streets get their corners first. Outside the core, setbacks and gaps increase. */
export function plotsBeside(streets: Streets, room: Room, how: BesideOptions): Plot[] {
  const { seed, size, hills } = how
  const garden = streets.frontage === 'garden'
  const continuous = streets.frontage === 'row'
  const gap = Math.max(0, how.gap ?? (continuous ? 0 : 0.12))
  const clear = clearOf(streets, how.water ? [] : streets.canals?.map(banksOf))
  const plots: Plot[] = []
  const free = (box: Box) => clear(box) && !plots.some((other) => meet(box, other, gap))
  const lie = { ...how, ways: streets.ways }
  // The lower lane claims the shelf above it before the upper lane can build out over the drop.
  const roads = [...streets.ways.entries()]
  if (isGraded(streets.ways)) roads.sort(([, a], [, b]) => Math.min(...a.levels!) - Math.min(...b.levels!))
  for (const [i, way] of roads) {
    if (way.is === 'footpath' || way.is === 'stairs') continue
    const { wide: range, row, deep, setback } = how.roomAt?.(way.id) ?? room
    const [low, high] = (!garden && row) || range
    const height = way.levels ? gradeOf(way) : hills
    const length = lengthOf(way.line)
    for (const side of [1, -1]) {
      let n = 1
      const roll = (what: string) => chance(seed, 'front', i, side, n, what)
      let width = roll('width'),
        back = roll('back')
      for (let m = 0; m + low <= length;) {
        const a = along(way.line, m)!
        const outer =
          continuous || garden || streets.canals || way.levels ? 0 : smooth((reach(...a) - size * 0.2) / (size * 0.28))
        const group = (what: string) => chance(seed, 'group', i, side, Math.floor((n - 1) / 3), what)
        const wide = garden
          ? mm(low + (high - low) * group('width') ** 3)
          : mm(low + (high - low) * (row ? 1 : 0.28 + outer * 0.55) * width)
        const b = along(way.line, m + wide)
        if (!b) break
        const into = angleOf([b[0] - a[0], b[1] - a[1]]) + 90 * side
        const [c, s] = towards(into)
        const middle = along(way.line, m + wide / 2)!
        const off = garden
          ? way.wide / 2 + 1.65 + 1.1 * group('back')
          : way.wide / 2 +
            Math.max(0.65, setback[0]) +
            (setback[1] - setback[0]) * (continuous ? 0 : back * (0.1 + outer * 0.9))
        const front: P2 = [middle[0] + c * off, middle[1] + s * off]
        const base = plotFrom(front, into, [wide, deep])
        // On the water side of a quay the front itself can still be on dry paving.
        if (streets.canals && how.water?.isWet(base.at)) {
          m += 0.7
          continue
        }
        if (free(base)) {
          const plot = { ...base, id: `${way.id}-${side > 0 ? 'l' : 'r'}${n}`, way: way.id, height: height(middle) }
          const cliff = way.levels && plot.height - hills(onPlan(plot, [0, deep / 2])) > 5
          if (!cliff && isOnLand(plot, size, lie, way.levels ? Infinity : undefined)) {
            const corner =
              !garden && !streets.canals && !way.levels && !outer && toCorner(plot, side, streets.ways, low, high)
            const extend = corner && free(corner) && isOnLand(corner, size, lie)
            plots.push(extend ? corner : plot)
            // On the outside of a bend the back gardens fan out, so the next front can start sooner.
            const bow = (middle[0] - a[0]) * c + (middle[1] - a[1]) * s
            m +=
              garden && bow > 0.3
                ? wide * 0.78
                : (extend ? 2 * corner.half[0] : wide) + gap + 0.005 + outer * roll('gap') * 2.7
            n++
            width = roll('width')
            back = roll('back')
            continue
          }
        }
        m += way.levels ? 1.15 : 0.7
      }
    }
  }
  // Let neighbours on opposite streets take turns in claiming the ground behind them.
  if (garden) {
    for (let i = 0; i < 3; i++)
      for (const plot of plots) {
        const [w, d] = plot.half
        if (d >= 15) continue
        const extra = Math.min(1, 15 - d)
        const larger = { ...plot, half: [w, mm(d + extra)] as P2, at: onPlan(plot, [0, extra]).map(mm) as P2 }
        if (
          clear(larger) &&
          !plots.some((other) => other !== plot && meet(larger, other)) &&
          isOnLand(larger, size, lie)
        )
          Object.assign(plot, larger)
      }
  }
  return inWalkingOrder(streets, plots)
}
