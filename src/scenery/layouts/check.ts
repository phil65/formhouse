import { area, pointInPolygon } from '../../house/plan.js'
import type { Fault } from '../../house/problem.js'
import type { P2 } from '../../house/schema.js'
import { nearGround, occupies } from '../regions.js'
import { freeFaults } from './free.js'
import { corners, farFrom, meet, onPlan } from '../box.js'
import { cm, mm } from '../dice.js'
import { flight, gradeOf, isGraded } from '../grades.js'
import { nearestOn } from '../ground.js'
import type { Layout } from '../layout.js'
import { isThingId, thingHalf } from '../outside/ids.js'
import type { Scenery } from '../schema.js'
import { crossOf, lengthOf, wayId } from '../ways.js'
import { banksOf } from '../water/canals.js'
import { shoreToShore, entersGround, keyOf, walksFrom } from './network.js'
import { clearFootprintOf, clearOf, offStreet, plotClearance } from './plots.js'
import type { Drawn, Streets } from './types.js'

/** Metres a way may be above the plain where a bridge goes on. */
const STEP = 0.1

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

function overlaps(a: P2[], b: P2[]) {
  return (
    pointInPolygon(a[0]!, b) ||
    pointInPolygon(b[0]!, a) ||
    a.some((p, i) => b.some((q, j) => crossOf(p, a[(i + 1) % a.length]!, q, b[(j + 1) % b.length]!)))
  )
}

/** Check the drawing before doing any work proportional to the length of the streets. */
export function drawingFaults(drawing: Drawn): Fault[] {
  const { square, open, ways, sites = [], plots = [], things = [], rails = [] } = drawing
  const faults: Fault[] = []
  const fault = (item: unknown, key: string, message: string) =>
    faults.push({ item, key, message: 'layout: ' + message })
  if (!!square === !!open) fault(drawing, 'open', 'give either square or open with the square first')
  if (square && !pointInPolygon([0, 0], square))
    fault(drawing, 'square', 'the square shorthand must contain [0, 0]; use open for a square elsewhere')
  if (open && open[0]?.is !== 'square') fault(drawing, 'open', 'the first open place must be a square')
  if (square && !simple(square)) fault(drawing, 'square', 'give the corners of a simple polygon once around its edge')
  const ids = new Set<string>()
  const take = (item: unknown, key: string, id: string) => {
    if (!id || ids.has(id)) fault(item, key, `give each way, canal, open place, site and plot its own id, got "${id}"`)
    ids.add(id)
  }
  if (square) ids.add('square')
  for (const place of open ?? []) {
    take(place, 'id', place.id)
    if (!simple(place.outline)) fault(place, 'outline', 'give the corners once around a simple polygon')
  }
  const canals = drawing.canals ?? []
  if (canals.reduce((n, c) => n + c.line.length, 0) > 320)
    fault(drawing, 'canals', 'use at most 320 points along the canals')
  for (const canal of canals) {
    take(canal, 'id', canal.id)
    if (['sea', 'river', 'lake'].includes(canal.id)) fault(canal, 'id', 'give the canal a name of its own')
    if (canal.line.some((p, i) => i && lengthOf([p, canal.line[i - 1]!]) < 0.01) || !simple(banksOf(canal)))
      fault(canal, 'line', 'keep both banks apart, without repeated points or a bend that folds back on itself')
  }
  for (const one of [...sites, ...plots, ...things]) take(one, 'id', one.id)
  if (rails.reduce((n, r) => n + r.line.length, 0) > 1000 || rails.reduce((n, r) => n + lengthOf(r.line), 0) > 4000)
    fault(drawing, 'rails', 'use at most 1000 points and 4000 metres of rails')
  for (const rail of rails) {
    take(rail, 'id', rail.id)
    if (rail.levels && rail.levels.length !== rail.line.length)
      fault(rail, 'levels', 'give one height per point on the rail track')
    if (rail.line.some((p, i) => i && p.every((v, k) => mm(v) === mm(rail.line[i - 1]![k]!))))
      fault(rail, 'line', 'leave out repeated points')
  }
  const graded = ways.some((way) => way.levels || way.is === 'stairs')
  const wayRefs: { id: string }[] = []
  for (const way of ways) {
    if (way.is === 'footpath' || way.is === 'stairs') {
      for (const key of ['walk', 'kerb'] as const)
        if (way[key] !== undefined) fault(way, key, `leave out ${key} on ${way.is}`)
      if (way.is === 'stairs' && way.surface !== undefined) fault(way, 'surface', 'leave out surface on stairs')
    } else if (way.kerb !== undefined && way.walk === undefined)
      fault(way, 'kerb', 'give walk for the pavement or leave out kerb')
    if (graded && way.levels?.length !== way.line.length)
      fault(way, 'levels', 'with stairs or heights, give one height per point on every way')
    else if (way.levels) {
      for (const [i, p] of way.line.entries()) {
        if (!i) continue
        const rise = Math.abs(way.levels[i]! - way.levels[i - 1]!)
        const length = lengthOf([way.line[i - 1]!, p])
        const run = way.is === 'stairs' ? flight(length, rise).run : length
        if (rise > run * (way.is === 'stairs' ? 0.65 : 0.12) + 0.001) {
          fault(
            way,
            'levels',
            way.is === 'stairs'
              ? 'allow more run for the steps, at most 65% rise between landings'
              : 'keep the slope under 12% or use stairs',
          )
          break
        }
      }
    }
    const id = wayId(way.name)
    wayRefs.push({ id })
    take(way, 'name', id)
    if (way.id !== undefined && way.id !== id) fault(way, 'id', `use "${id}" for "${way.name}" or leave id out`)
    if (isThingId(id, [], drawing.frontage === 'garden') || /^square(-\d+)?$/.test(id))
      fault(way, 'name', 'use a name of its own for the way')
    if (way.line.some((p, i) => i && p.every((v, k) => mm(v) === mm(way.line[i - 1]![k]!))))
      fault(way, 'line', 'leave out repeated points')
  }
  for (const plot of plots) {
    if (!plot.free && plot.half.some((v) => v > 100))
      fault(plot, 'half', 'use at most 100 metres for each half of an ordinary plot')
    if (!plot.free) continue
    if (plot.way !== undefined) fault(plot, 'way', 'leave way out on a free plot')
    if (isThingId(plot.id, wayRefs, drawing.frontage === 'garden'))
      fault(plot, 'id', `"${plot.id}" is reserved for outside objects, choose another id`)
  }
  for (const thing of things) {
    if (
      isThingId(thing.id, wayRefs, drawing.frontage === 'garden') ||
      /^square(-\d+)?$/.test(thing.id) ||
      /^block-\d+-\d+/.test(thing.id)
    )
      fault(thing, 'id', `the id "${thing.id}" is reserved for generated outside objects, choose another one`)
  }
  for (const rail of rails) {
    if (
      isThingId(rail.id, wayRefs, drawing.frontage === 'garden') ||
      /^square(-\d+)?$/.test(rail.id) ||
      /^block-\d+-\d+/.test(rail.id)
    )
      fault(rail, 'id', `the id "${rail.id}" is reserved for generated outside objects, choose another one`)
  }
  if (ways.reduce((n, w) => n + w.line.length, 0) > 1200 || ways.reduce((n, w) => n + lengthOf(w.line), 0) > 12000)
    fault(drawing, 'ways', 'use at most 1200 points and 12000 metres of ways')
  for (const way of ways)
    if (way.until && !ids.has(way.until) && !['river', 'lake', 'sea'].includes(way.until))
      fault(way, 'until', 'name the way or place it ends at, or leave until out')
  return faults
}

/** Checks which need the actual crossings and the water. */
export function placedFaults(
  drawing: Drawn,
  layout: Layout,
  { outside, changes }: Pick<Scenery, 'outside' | 'changes'>,
): Fault[] {
  const { streets, sites: all = [], ways, plots, used, size, water, paving, free } = layout
  const regions = free?.regions ?? []
  // Also the sites with a landmark: those have to lie as right as the others.
  const here = { ...streets!, sites: all, ways: ways as Streets['ways'] }
  const faults = freeFaults(drawing, layout)
  const fault = (
    code: string,
    item: unknown,
    key: string,
    message: string,
    details: Pick<Fault, 'id' | 'other' | 'severity'> = {},
  ) => {
    const way = drawing.ways.find((one) => one === item)
    faults.push({
      code,
      severity: 'error',
      item,
      key,
      message: 'layout: ' + message,
      ...(way && { id: wayId(way.name) }),
      ...details,
    })
  }
  const out = (p: P2) => Math.max(...p.map(Math.abs)) >= size / 2
  for (const place of drawing.open ?? []) {
    if (place.outline.some((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) > size / 2 + 1))
      fault('bounds', place, 'outline', `keep "${place.id}" within the ground`)
  }
  if (drawing.square && drawing.square.some((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) > size / 2 + 1))
    fault('bounds', drawing, 'square', 'keep the square within the ground')
  const { apart, nodes } = walksFrom(paving, ways, here.open)
  if (apart.length) {
    const anchored = new Set<NonNullable<ReturnType<typeof nodes.get>>>()
    const stack = ways
      .filter((way) => {
        const { through, line } = shoreToShore(way, streets!.ways) ?? way
        return through && entersGround(line, size / 2) && (out(line[0]!) || out(line.at(-1)!))
      })
      .map((way) => nodes.get(keyOf(way.line[0]!)))
      .filter((node): node is NonNullable<typeof node> => Boolean(node))
    for (const node of stack) anchored.add(node)
    while (stack.length) {
      const node = stack.pop()!
      for (const next of node.next) {
        if (!anchored.has(next)) {
          anchored.add(next)
          stack.push(next)
        }
      }
    }
    for (const way of apart) {
      const firstNode = nodes.get(keyOf(way.line[0]!))
      if (firstNode && anchored.has(firstNode)) continue
      fault(
        'way-disconnected',
        drawing.ways[ways.indexOf(way)],
        'line',
        `connect "${way.name}" to the square or a through way reaching the edge`,
      )
    }
  }
  for (const [id, other] of new Map(water?.badCrossings?.map(({ id, other }) => [id, other]))) {
    const i = ways.findIndex((way) => way.id === id)
    fault(
      'canal-crossing',
      drawing.ways[i],
      'line',
      'cross the canal in a straight line under 95 m long, with room to land on both banks clear of other bridges',
      { id, other },
    )
  }
  // Water lies below the plain, and so do the posts of what goes over it.
  const jetties = outside === 'none' ? [] : (water?.jetties ?? []).filter(({ id }) => changes?.[id] !== 'none')
  for (const deck of [...(water?.bridges ?? []), ...jetties]) {
    const i = ways.findIndex((way) => way.id === deck.way)
    const way = ways[i]!
    if (!way.levels) continue
    const [from, to] = [-1, 1].map((side) => onPlan(deck, [side * deck.half[0], 0]).map(cm) as P2) as [P2, P2]
    const under = [from, to, ...way.line.filter((p) => farFrom(deck, p) === 0)]
    if (Math.max(...under.map(gradeOf(way, true))) > STEP)
      fault(
        'crossing-height',
        drawing.ways[i],
        'levels',
        `water lies below the plain: bring "${way.name}" down to 0 where it goes over "${deck.water}", from [${from}] to [${to}]`,
        { id: way.id, other: deck.water },
      )
  }
  const channels = water?.waters.filter((w) => w.kind === 'canal') ?? []
  for (const [i, canal] of (drawing.canals ?? []).entries()) {
    const channel = channels[i]!
    if (
      canal.until &&
      !water?.waters.some((w) => w.id === canal.until && pointInPolygon(channel.line!.at(-1)!, w.outline))
    )
      fault(
        'canal-end',
        canal,
        'until',
        `point the last reach at the ${canal.until} and include it in water, or leave until out`,
      )
    if (here.open.some((place) => overlaps(place.outline, channel.outline)))
      fault('canal-open', canal, 'line', 'keep the water clear of the square and other open places')
  }
  const clear = clearOf(
    here,
    channels.map((c) => c.outline),
  )
  const clearFootprint = clearFootprintOf(
    here,
    channels.map((c) => c.outline),
  )
  const heights = new Map<string, number>()
  for (const [i, way] of streets!.ways.entries()) {
    for (const [j, z] of way.levels?.entries() ?? []) {
      const key = keyOf(way.line[j]!)
      if (Math.abs((heights.get(key) ?? z) - z) > 0.001)
        fault('junction-height', drawing.ways[i], 'levels', `give the same height to all ways at [${key}]`)
      heights.set(key, z)
    }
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
    if (way.through && !entersGround(way.line, size / 2))
      fault('way-outside', drawing.ways[i], 'line', `bring "${way.name}" inside the ground`)
    else if (way.through ? !out(first) : !touches(first))
      fault('way-start', drawing.ways[i], 'line', `start "${way.name}" at a way, the square or the edge`)
    if (
      way.until &&
      way.until !== way.id &&
      !touches(last, way.until) &&
      !water?.waters.some((w) => w.id === way.until && water.off(last) < 5)
    )
      fault('way-end', drawing.ways[i], 'until', `end "${way.name}" at "${way.until}" or leave until out`, {
        other: way.until,
      })
  }
  const inside = (box: (typeof plots)[number] | NonNullable<Streets['sites']>[number]) =>
    corners(box).every((p) => Math.max(...p.map(Math.abs)) < size / 2) && !water?.isNear(box, 1)
  const sites = here.sites ?? []
  const vacant = clearOf({ ...here, sites: [] })
  for (const [i, site] of sites.entries()) {
    const conflict = regions.find((r) => occupies(r, site))
    if (conflict) fault('site-space', site, 'at', `keep "${site.id}" clear of "${conflict.id}"`, { other: conflict.id })
    else if (!inside(site) || !vacant(site) || sites.slice(0, i).some((other) => meet(site, other)))
      fault('site-space', site, 'at', `put "${site.id}" on free land`)
  }
  for (const { id } of plots.filter(({ site }) => site))
    if (plots.some((plot) => plot.id === id && !plot.site))
      fault(
        'duplicate-id',
        sites.find((site) => site.id === id),
        'id',
        `a house has the id "${id}" already, choose another one for the site`,
      )
  const thingBoxes = (drawing.things ?? []).map((thing) => ({
    at: thing.at,
    rotation: thing.rotation,
    half: thingHalf(thing.from, thing.options),
  }))
  const activePlots = drawing.plots ? plots : used
  for (const [i, thing] of (drawing.things ?? []).entries()) {
    if (plots.some((plot) => plot.id === thing.id))
      fault('duplicate-id', thing, 'id', `a house has the id "${thing.id}" already, choose another one for the thing`)
    const box = thingBoxes[i]!
    const samplePts: P2[] = [
      box.at,
      ...corners(box),
      onPlan(box, [box.half[0], 0]),
      onPlan(box, [-box.half[0], 0]),
      onPlan(box, [0, box.half[1]]),
      onPlan(box, [0, -box.half[1]]),
    ]
    const inGround = corners(box).every((p) => Math.max(...p.map(Math.abs)) < size / 2)
    const dry = !water?.isNear(box, 0.2)
    const offRoad = !ways.some((way) => samplePts.some((p) => nearestOn(way.line, p).far < way.wide / 2 - 0.05))
    const clearOfBuilt =
      !activePlots.some((plot) => !plot.free && meet(box, plot)) &&
      !regions.some((r) => occupies(r, box)) &&
      !sites.some((site) => meet(box, site))
    const clearOfThings = !thingBoxes.slice(0, i).some((other) => meet(box, other))
    if (!inGround || !dry || !offRoad || !clearOfBuilt || !clearOfThings)
      fault('thing-space', thing, 'at', `put "${thing.id}" on free dry land inside the ground`)
  }
  const rails = streets!.rails ?? []
  const treePts: P2[] = []
  for (const [i, tree] of (drawing.trees ?? []).entries()) {
    const at = streets!.trees?.[i]?.at ?? (tree.at.map(mm) as P2)
    const inGround = Math.max(Math.abs(at[0]), Math.abs(at[1])) < size / 2
    const dry = !water || water.off(at) >= 0.3
    const offRoad = ways.every((w) => nearestOn(w.line, at).far >= w.wide / 2 + 0.35)
    const offRail = rails.every((r) => r.kind === 'tram' || nearestOn(r.line, at).far >= (r.gauge ?? 1.435) / 2 + 1.0)
    const clearOfBuilt =
      !used.some((plot) => !plot.free && farFrom(plot, at) < 0.4) &&
      !nearGround(regions, at, 0.4) &&
      !sites.some((site) => farFrom(site, at) < 0.4) &&
      !thingBoxes.some((box) => farFrom(box, at) < 0.3)
    const unique = treePts.every((prev) => lengthOf([prev, at]) >= 0.5)
    treePts.push(at)
    if (!inGround || !dry || !offRoad || !offRail || !clearOfBuilt || !unique)
      fault('tree-space', tree, 'at', 'put each tree on free dry land clear of roads, rails, buildings and other trees')
  }
  for (const [i, rail] of (drawing.rails ?? []).entries()) {
    if (plots.some((plot) => plot.id === rail.id))
      fault('duplicate-id', rail, 'id', `a house has the id "${rail.id}" already, choose another one for the rail`)
    const line = rails[i]?.line ?? rail.line
    if (line.some((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) > size / 2 + 1))
      fault('bounds', rail, 'line', `keep "${rail.id}" within the ground`)
  }
  if (!drawing.plots) return faults
  const graded = isGraded(ways)
  // A landmark is where its site is, which has been looked at.
  const ordinary = plots.filter((one) => !one.site && !one.free)
  for (const [i, plot] of ordinary.entries()) {
    const item = drawing.plots.find((p) => p.id === plot.id)!
    const way = ways.find((one) => one.id === plot.way)
    const openPlace =
      !way && plot.way ? here.open.find((o) => o.id === plot.way && (o.is === 'square' || o.is === 'yard')) : undefined
    const front = onPlan(plot, [0, -plot.half[1]])
    const line = way?.line ?? (openPlace ? [...openPlace.outline, openPlace.outline[0]!] : [...paving, paving[0]!])
    const near = nearestOn(line, front)
    if (way?.is === 'footpath' || way?.is === 'stairs')
      fault(
        'plot-path',
        item,
        'way',
        `${way.is === 'footpath' ? 'footpaths' : 'stairs'} have no fronts, choose a road for "${plot.id}"`,
      )
    else if (
      (plot.way && !way && !openPlace) ||
      (way ? offStreet(way, front) : near.far) > 4 ||
      nearestOn(line, plot.at).far <= near.far
    )
      fault('plot-front', item, 'way', `put the front of "${plot.id}" at its way or square`)
    const change = changes?.[plot.id]
    const house = typeof change === 'object' && change.inPlot && change.house ? change.house : undefined
    const { clear: isClear } = plotClearance(plot, house, {
      graded,
      isRectClear: clear,
      isFootprintClear: clearFootprint,
    })
    const conflict = regions.find((r) => occupies(r, plot))
    if (conflict)
      fault('plot-space', item, 'at', `keep "${plot.id}" and its garden clear of "${conflict.id}"`, {
        other: conflict.id,
      })
    else if (!inside(plot) || !isClear || ordinary.slice(0, i).some((other) => meet(plot, other)))
      fault('plot-space', item, 'at', `put "${plot.id}" on free land beside its way`)
  }
  return faults
}
