import { area, pointInPolygon } from '../../house/plan.js'
import type { Fault } from '../../house/problem.js'
import type { P2 } from '../../house/schema.js'
import { corners, meet, onPlan } from '../box.js'
import { mm } from '../dice.js'
import { nearestOn } from '../ground.js'
import type { Layout } from '../layout.js'
import { isThingId } from '../outside/ids.js'
import { crossOf, lengthOf, wayId } from '../ways.js'
import { walksFrom } from './network.js'
import { clearOf } from './plots.js'
import type { Drawn, Streets } from './types.js'

function simple(outline: P2[]) {
  const edges = outline.map((p, i) => [p, outline[(i + 1) % outline.length]!] as const)
  return (
    Math.abs(area(outline)) > 0.01 &&
    edges.every(
      ([a, b], i) =>
        lengthOf([a, b]) > 0.001 &&
        edges.every(([p, q], j) => j <= i + 1 || (i === 0 && j === edges.length - 1) || !crossOf(a, b, p, q)),
    )
  )
}

/** Check the drawing before doing any work proportional to the length of the streets. */
export function drawingFaults(drawing: Drawn): Fault[] {
  const { square, open, ways, sites = [], plots = [] } = drawing
  const faults: Fault[] = []
  const fault = (item: unknown, key: string, message: string) =>
    faults.push({ item, key, message: 'layout: ' + message })
  if (!!square === !!open) fault(drawing, 'open', 'give either square or open with the square first')
  const market = square ?? open?.[0]?.outline
  if (market && (!pointInPolygon([0, 0], market) || (open && open[0]!.is !== 'square')))
    fault(drawing, square ? 'square' : 'open', 'the first open place must be a square around [0, 0]')
  if (square && !simple(square)) fault(drawing, 'square', 'give the corners of a simple polygon once around its edge')
  const ids = new Set<string>()
  const take = (item: unknown, key: string, id: string) => {
    if (!id || ids.has(id)) fault(item, key, `give each way, open place, site and plot its own id, got "${id}"`)
    ids.add(id)
  }
  if (square) ids.add('square')
  for (const place of open ?? []) {
    take(place, 'id', place.id)
    if (!simple(place.outline)) fault(place, 'outline', 'give the corners once around a simple polygon')
  }
  for (const one of [...sites, ...plots]) take(one, 'id', one.id)
  for (const way of ways) {
    const id = wayId(way.name)
    take(way, 'name', id)
    if (way.id !== undefined && way.id !== id) fault(way, 'id', `use "${id}" for "${way.name}" or leave id out`)
    if (isThingId(id, [], drawing.frontage === 'garden') || /^square(-\d+)?$/.test(id))
      fault(way, 'name', 'use a name of its own for the way')
    if (way.line.some((p, i) => i && p.every((v, k) => mm(v) === mm(way.line[i - 1]![k]!))))
      fault(way, 'line', 'leave out repeated points')
  }
  if (ways.reduce((n, w) => n + w.line.length, 0) > 1200 || ways.reduce((n, w) => n + lengthOf(w.line), 0) > 12000)
    fault(drawing, 'ways', 'use at most 1200 points and 12000 metres of ways')
  for (const way of ways)
    if (way.until && !ids.has(way.until) && !['river', 'lake', 'sea'].includes(way.until))
      fault(way, 'until', 'name the way or place it ends at, or leave until out')
  return faults
}

/** Checks which need the actual crossings and the water. */
export function placedFaults(drawing: Drawn, { streets, ways, plots, size, water, paving }: Layout): Fault[] {
  const here = { ...streets!, ways: ways as Streets['ways'] }
  const faults: Fault[] = []
  const fault = (item: unknown, key: string, message: string) =>
    faults.push({ item, key, message: 'layout: ' + message })
  const { apart } = walksFrom(paving, ways)
  for (const way of apart)
    fault(drawing.ways[ways.indexOf(way)], 'line', `connect "${way.name}" to the square or a way that leads there`)
  const clear = clearOf(here)
  for (const [i, way] of streets!.ways.entries()) {
    const out = (p: P2) => Math.max(...p.map(Math.abs)) >= size / 2
    const first = way.line[0]!
    const last = way.line.at(-1)!
    const touches = (p: P2, id?: string) =>
      streets!.ways.some(
        (other) => other !== way && (!id || other.id === id) && nearestOn(other.line, p).far < 0.002,
      ) ||
      here.open.some(
        ({ outline, id: own }) =>
          (!id || id === own) &&
          (pointInPolygon(p, outline) || nearestOn([...outline, outline[0]!], p).far <= way.wide / 2),
      )
    if (way.through ? !out(first) : !touches(first))
      fault(drawing.ways[i], 'line', `start "${way.name}" at a way, the square or the edge`)
    if (
      way.until &&
      way.until !== way.id &&
      !touches(last, way.until) &&
      !water?.waters.some((w) => w.id === way.until && water.off(last) < 5)
    )
      fault(drawing.ways[i], 'until', `end "${way.name}" at "${way.until}" or leave until out`)
  }
  const inside = (box: (typeof plots)[number] | NonNullable<Streets['sites']>[number]) =>
    corners(box).every((p) => Math.max(...p.map(Math.abs)) < size / 2) && !water?.isNear(box, 1)
  const sites = here.sites ?? []
  const vacant = clearOf({ ...here, sites: [] })
  for (const [i, site] of sites.entries()) {
    if (!inside(site) || !vacant(site) || sites.slice(0, i).some((other) => meet(site, other)))
      fault(site, 'at', `put "${site.id}" on free land`)
  }
  if (!drawing.plots) return faults
  for (const [i, plot] of plots.entries()) {
    const way = ways.find((one) => one.id === plot.way)
    const front = onPlan(plot, [0, -plot.half[1]])
    const line = way?.line ?? [...paving, paving[0]!]
    const near = nearestOn(line, front)
    if (way?.is === 'footpath') fault(plot, 'way', `footpaths have no fronts, choose a road for "${plot.id}"`)
    else if ((plot.way && !way) || near.far > (way?.wide ?? 0) / 2 + 4 || nearestOn(line, plot.at).far <= near.far)
      fault(plot, 'way', `put the front of "${plot.id}" at its way or square`)
    if (!inside(plot) || !clear(plot) || plots.slice(0, i).some((other) => meet(plot, other)))
      fault(plot, 'at', `put "${plot.id}" on free land beside its way`)
  }
  return faults
}
