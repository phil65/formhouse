import { partBoxes, partsSize, turnedPart } from '../../house/catalog.js'
import { area, groundFloor, innerPoint, pointInPolygon } from '../../house/plan.js'
import { roofFootprint } from '../../house/roof.js'
import type { House, P2 } from '../../house/schema.js'
import { aheadOf, corners, meet, onPlan } from '../box.js'
import { angleOf, chance, mm, reach, smooth, towards } from '../dice.js'
import { gradeOf, hillOf, isGraded } from '../grades.js'
import { nearestOn } from '../ground.js'
import type { Lie } from '../layout.js'
import { isOnLand, plotFrom } from '../plots.js'
import type { Box, Plot } from '../schema.js'
import type { Room } from '../style.js'
import { along, crossOf, lengthOf } from '../ways.js'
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
  const edges: {
    a: P2
    step: P2
    r: number
    west: number
    east: number
    south: number
    north: number
    viaductZ?: number
  }[] = [...ways, ...outlines.map((outline) => ({ line: [...outline, outline[0]!], wide: 0 }))].flatMap(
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
  const railLand = isGraded(ways) ? hillOf(ways, () => 0) : undefined
  for (const rail of rails) {
    if (rail.kind === 'tram') continue
    const r = (rail.gauge ?? 1.435) / 2 + 1.2
    const margin = r * Math.SQRT2
    for (let i = 0; i < rail.line.length - 1; i++) {
      const a = rail.line[i]!
      const b = rail.line[i + 1]!
      let viaductZ: number | undefined
      if (rail.levels?.length === rail.line.length) {
        const zA = rail.levels[i]!
        const zB = rail.levels[i + 1]!
        const landA = railLand ? railLand(a) : 0
        const landB = railLand ? railLand(b) : 0
        if (zA - landA > 4 && zB - landB > 4) {
          if (!railLand) continue
          viaductZ = Math.min(zA, zB)
        }
      }
      edges.push({
        a,
        step: [b[0] - a[0], b[1] - a[1]] as P2,
        r,
        west: Math.min(a[0], b[0]) - margin,
        east: Math.max(a[0], b[0]) + margin,
        south: Math.min(a[1], b[1]) - margin,
        north: Math.max(a[1], b[1]) + margin,
        ...(viaductZ !== undefined ? { viaductZ } : {}),
      })
    }
  }
  return (box: Box & { height?: number }) => {
    const {
      at: [x, y],
      half: [w, d],
    } = box
    const radius = reach(w, d)
    for (const edge of edges) {
      if (edge.viaductZ !== undefined && edge.viaductZ - (box.height ?? 0) > 4) continue
      if (x + radius < edge.west || x - radius > edge.east || y + radius < edge.south || y - radius > edge.north)
        continue
      const { r, a, step } = edge
      const hit = aheadOf({ at: box.at, rotation: box.rotation, half: [w + r, d + r] }, a, step)
      if (hit !== undefined && hit <= 1) return false
    }
    return !outlines.some((outline) => pointInPolygon(box.at, outline)) && !sites.some((site) => meet(site, box, 0.5))
  }
}

const ENVELOPE_SLACK = 0.5

function pointToSegDist([x, y]: P2, [ax, ay]: P2, [bx, by]: P2): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-12) return reach(x - ax, y - ay)
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2))
  return reach(x - (ax + dx * t), y - (ay + dy * t))
}

function segToSegDist(a: P2, b: P2, p: P2, q: P2): number {
  if (crossOf(a, b, p, q)) return 0
  return Math.min(pointToSegDist(p, a, b), pointToSegDist(q, a, b), pointToSegDist(a, p, q), pointToSegDist(b, p, q))
}

function strictCross(a: P2, b: P2, p: P2, q: P2): boolean {
  const hit = crossOf(a, b, p, q)
  return Boolean(hit && hit[0] > 1e-6 && hit[0] < 1 - 1e-6 && hit[1] > 1e-6 && hit[1] < 1 - 1e-6)
}

function polyRimDist(p: P2, poly: readonly P2[]): number {
  let best = Infinity
  for (let i = 0; i < poly.length; i++) {
    const d = pointToSegDist(p, poly[i]!, poly[(i + 1) % poly.length]!)
    if (d < best) best = d
  }
  return best
}

function polyBounds(poly: readonly P2[]): [number, number, number, number] {
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity
  for (const [x, y] of poly) {
    if (x < w) w = x
    if (x > e) e = x
    if (y < s) s = y
    if (y > n) n = y
  }
  return [w, s, e, n]
}

function boundsDisjoint(a: [number, number, number, number], b: [number, number, number, number], margin = 0): boolean {
  return a[2] + margin < b[0] || a[0] - margin > b[2] || a[3] + margin < b[1] || a[1] - margin > b[3]
}

/** True when two simple polygons overlap (strict crossings, bidirectional containment, or interior point), with optional boundary grazing tolerance. */
function polysOverlap(
  a: P2[],
  b: P2[],
  aBounds: [number, number, number, number],
  bBounds: [number, number, number, number],
  aInner: P2,
  bInner: P2,
  grazeTol = 0,
): boolean {
  if (boundsDisjoint(aBounds, bBounds)) return false
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i]!
    const a1 = a[(i + 1) % a.length]!
    for (let j = 0; j < b.length; j++) {
      const b0 = b[j]!
      const b1 = b[(j + 1) % b.length]!
      if (grazeTol > 0 ? strictCross(a0, a1, b0, b1) : Boolean(crossOf(a0, a1, b0, b1))) return true
    }
  }
  const inside = (p: P2, poly: P2[]) => pointInPolygon(p, poly) && (grazeTol <= 0 || polyRimDist(p, poly) > grazeTol)
  if (a.some((p) => inside(p, b)) || b.some((p) => inside(p, a))) return true
  return inside(aInner, b) || inside(bInner, a)
}

/** True when two simple polygons intersect or come closer than `margin` metres. */
function polysWithinMargin(
  a: P2[],
  b: P2[],
  aBounds: [number, number, number, number],
  bBounds: [number, number, number, number],
  aInner: P2,
  bInner: P2,
  margin: number,
): boolean {
  if (boundsDisjoint(aBounds, bBounds, margin)) return false
  if (a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a))) return true
  if (pointInPolygon(aInner, b) || pointInPolygon(bInner, a)) return true
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i]!
    const a1 = a[(i + 1) % a.length]!
    for (let j = 0; j < b.length; j++) {
      if (segToSegDist(a0, a1, b[j]!, b[(j + 1) % b.length]!) < margin) return true
    }
  }
  return false
}

/** 2D counter-clockwise convex hull (Monotone Chain). */
function convexHull2D(points: readonly P2[]): P2[] {
  if (points.length < 3) return [...points]
  const cross = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const lower: P2[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 1e-6) lower.pop()
    lower.push(p)
  }
  const upper: P2[] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 1e-6) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return [...lower, ...upper]
}

/**
 * Plot-local 2D polygons of a shell house (one with no walls, rooms or roofs whose geometry lives in
 * outside custom objects). `groundOnly` keeps only parts touching ground level (falling back to the lowest parts).
 */
function shellLocalPolys(house: House, groundOnly: boolean): P2[][] {
  const items: { poly: P2[]; minZ: number }[] = []
  for (const object of house.objects) {
    if (object.floor !== undefined || object.type !== 'custom' || !object.parts?.length) continue
    const natural = partsSize(object.parts)
    const [sx, sy] = object.size ? [object.size[0] / natural[0], object.size[1] / natural[1]] : [1, 1]
    const [oc, os] = towards(object.rotation)
    const toPlot = ([x, y]: P2): P2 => [
      object.position[0] + x * sx * oc - y * sy * os,
      object.position[1] + x * sx * os + y * sy * oc,
    ]
    const lift = object.lift ?? 0
    for (const part of object.parts) {
      // Skip thin vertical facade panes (windows) so clearance and footprints track solid building masses.
      if (part.shape === 'outline' && !part.flat) continue
      if (
        part.shape === 'box' &&
        part.size &&
        Math.min(part.size[0], part.size[1]) < 0.25 &&
        (part.at?.[2] ?? 0) + lift > 0.2
      ) {
        continue
      }
      if (
        part.shape === 'outline' &&
        part.flat &&
        part.outline &&
        part.outline.length >= 3 &&
        !part.repeat &&
        !part.mirror &&
        (part.rotate === undefined || typeof part.rotate === 'number')
      ) {
        const [pc, ps] = towards(part.rotate ?? 0)
        const [ax, ay, az] = part.at ?? [0, 0, 0]
        const poly = part.outline.map(([x, y]): P2 => toPlot([ax + x * pc - y * ps, ay + x * ps + y * pc]))
        if (Math.abs(area(poly)) >= 0.2) items.push({ poly, minZ: az + lift })
        continue
      }
      if (part.shape === 'hull' && part.points && part.points.length >= 4 && !part.repeat && !part.mirror) {
        const pts = part.points.map((p) => turnedPart(part, p))
        const minZ = Math.min(...pts.map((p) => p[2])) + lift
        const hull = convexHull2D(pts.map(([x, y]): P2 => [x, y])).map(toPlot)
        if (hull.length >= 3 && Math.abs(area(hull)) >= 0.2) items.push({ poly: hull, minZ })
        continue
      }
      for (const { min, max } of partBoxes(part)) {
        const poly: P2[] = [
          [min[0], min[1]],
          [max[0], min[1]],
          [max[0], max[1]],
          [min[0], max[1]],
        ].map((p) => toPlot(p as P2))
        if (Math.abs(area(poly)) >= 0.2) items.push({ poly, minZ: min[2] + lift })
      }
    }
  }
  if (!items.length) return []
  if (!groundOnly) return items.map((item) => item.poly)
  const ground = items.filter((item) => item.minZ <= 1.0)
  if (ground.length) return ground.map((item) => item.poly)
  const lowest = Math.min(...items.map((item) => item.minZ))
  return items.filter((item) => item.minZ <= lowest + 1.0).map((item) => item.poly)
}

/**
 * Full world-space envelope of an `inPlot` house: every floor's exterior walls (expanded by `thickness / 2`),
 * every floor's rooms, and every roof rect (expanded by `overhang`), plus whether all geometry stays within the plot box.
 * For a roomless shell without walls or roofs, falls back to the outlines of its custom parts.
 */
export function houseWorldEnvelope(plot: Box, house: House): { polys: P2[][]; insidePlot: boolean } {
  const wide = plot.half[0] * 2
  const deep = plot.half[1] * 2
  const polys: P2[][] = []
  let insidePlot = true

  const addLocalPoly = (local: readonly P2[]) => {
    if (local.length < 3) return
    const world: P2[] = []
    for (const p of local) {
      if (
        p[0] < -ENVELOPE_SLACK ||
        p[0] > wide + ENVELOPE_SLACK ||
        p[1] < -ENVELOPE_SLACK ||
        p[1] > deep + ENVELOPE_SLACK
      ) {
        insidePlot = false
      }
      world.push(onPlan(plot, [p[0] - plot.half[0], p[1] - plot.half[1]]))
    }
    polys.push(world)
  }

  for (const floor of house.floors) {
    for (const wall of floor.walls) {
      if (!wall.exterior) continue
      const long = reach(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1])
      if (long < 1e-6) continue
      const halfT = wall.thickness / 2
      const dx = ((wall.to[0] - wall.from[0]) / long) * halfT
      const dy = ((wall.to[1] - wall.from[1]) / long) * halfT
      addLocalPoly([
        [wall.from[0] - dx + dy, wall.from[1] - dy - dx],
        [wall.to[0] + dx + dy, wall.to[1] + dy - dx],
        [wall.to[0] + dx - dy, wall.to[1] + dy + dx],
        [wall.from[0] - dx - dy, wall.from[1] - dy + dx],
      ])
    }
    for (const room of floor.rooms) {
      if (room.outline.length >= 3) addLocalPoly(room.outline)
    }
  }
  for (const roof of house.roofs) {
    const [w, s, e, n] = roofFootprint(roof)
    addLocalPoly([
      [w, s],
      [e, s],
      [e, n],
      [w, n],
    ])
  }

  if (!polys.length) {
    for (const poly of shellLocalPolys(house, false)) addLocalPoly(poly)
  }

  return { polys, insidePlot }
}

/** Ground-level counter-clockwise world polygons of an `inPlot` house: rooms and exterior walls of its ground floor, or ground parts of a shell. */
export function houseGroundFootprint(plot: Box, house: House): P2[][] {
  const ground = groundFloor(house)
  if (!ground) return []
  const toWorld = (p: P2): P2 => onPlan(plot, [p[0] - plot.half[0], p[1] - plot.half[1]])
  const ccw = (poly: P2[]): P2[] => (area(poly) < 0 ? poly.reverse() : poly)
  const polys: P2[][] = []
  for (const room of ground.rooms) {
    if (room.outline.length >= 3) polys.push(ccw(room.outline.map(toWorld)))
  }
  for (const wall of ground.walls) {
    if (!wall.exterior) continue
    const long = reach(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1])
    if (long < 1e-6) continue
    const halfT = wall.thickness / 2
    const dx = ((wall.to[0] - wall.from[0]) / long) * halfT
    const dy = ((wall.to[1] - wall.from[1]) / long) * halfT
    polys.push(
      ccw(
        [
          [wall.from[0] - dx + dy, wall.from[1] - dy - dx],
          [wall.to[0] + dx + dy, wall.to[1] + dy - dx],
          [wall.to[0] + dx - dy, wall.to[1] + dy + dx],
          [wall.from[0] - dx - dy, wall.from[1] - dy + dx],
        ].map((p) => toWorld(p as P2)),
      ),
    )
  }
  if (!polys.length && !house.roofs.length && house.floors.every((f) => !f.walls.length && !f.rooms.length)) {
    for (const poly of shellLocalPolys(house, true)) polys.push(ccw(poly.map(toWorld)))
  }
  return polys
}

/**
 * Single clearance decision shared by `placedFaults`, `buildGeoScenery` and `growScenery`.
 *
 * Footprints are used ONLY when ways are graded, the plot's rectangle is not clear, and the house has a usable
 * ground outline whose full envelope stays inside the plot and clear. Otherwise the rectangle has to be clear; on flat land the outline of the house is enough.
 */
export function plotClearance(
  plot: Box & { height: number },
  house: House | undefined,
  {
    graded,
    isRectClear,
    isFootprintClear,
  }: {
    graded: boolean
    isRectClear: (box: Box & { height?: number }) => boolean
    isFootprintClear: (box: Box & { height?: number }, worldPolys: readonly (readonly P2[])[]) => boolean
  },
): { clear: boolean; footprint?: P2[][] } {
  if (!graded) {
    if (Math.abs(plot.height) <= 0.05 && house) {
      const envelope = houseWorldEnvelope(plot, house)
      if (envelope.polys.length) return { clear: envelope.insidePlot && isFootprintClear(plot, envelope.polys) }
    }
    return { clear: isRectClear(plot) }
  }
  if (isRectClear(plot)) return { clear: true }
  if (!house) return { clear: false }
  const footprint = houseGroundFootprint(plot, house)
  if (!footprint.length) return { clear: false }
  const envelope = houseWorldEnvelope(plot, house)
  if (!envelope.polys.length || !envelope.insidePlot || !isFootprintClear(plot, envelope.polys)) {
    return { clear: false }
  }
  return { clear: true, footprint }
}

/**
 * Exact polygon-level clearance check for a flat `inPlot` house with an explicit envelope:
 * allows concave/cruciform footprints whose rectangular plot corners touch plazas or side walkways,
 * while rejecting any building whose actual walls, rooms, or roofs encroach on a road, rail, canal, site, or open plaza.
 */
export function clearFootprintOf({ ways, open, sites = [], rails = [] }: Streets, banks: P2[][] = []) {
  const waySegs = ways.flatMap(({ line, wide }) => {
    const clearance = wide / 2 + 0.12
    return line.slice(1).map((b, i) => {
      const a = line[i]!
      return {
        a,
        b,
        clearance,
        bounds: [
          Math.min(a[0], b[0]) - clearance,
          Math.min(a[1], b[1]) - clearance,
          Math.max(a[0], b[0]) + clearance,
          Math.max(a[1], b[1]) + clearance,
        ] as [number, number, number, number],
      }
    })
  })

  const railLand = isGraded(ways) ? hillOf(ways, () => 0) : undefined
  const railSegs: {
    a: P2
    b: P2
    clearance: number
    bounds: [number, number, number, number]
    viaductZ?: number
  }[] = []
  for (const rail of rails) {
    if (rail.kind === 'tram') continue
    const clearance = (rail.gauge ?? 1.435) / 2 + 1.2
    for (let i = 1; i < rail.line.length; i++) {
      const a = rail.line[i - 1]!
      const b = rail.line[i]!
      let viaductZ: number | undefined
      if (rail.levels?.length === rail.line.length) {
        const zA = rail.levels[i - 1]!
        const zB = rail.levels[i]!
        const landA = railLand ? railLand(a) : 0
        const landB = railLand ? railLand(b) : 0
        if (zA - landA > 4 && zB - landB > 4) {
          if (!railLand) continue
          viaductZ = Math.min(zA, zB)
        }
      }
      railSegs.push({
        a,
        b,
        clearance,
        bounds: [
          Math.min(a[0], b[0]) - clearance,
          Math.min(a[1], b[1]) - clearance,
          Math.max(a[0], b[0]) + clearance,
          Math.max(a[1], b[1]) + clearance,
        ],
        ...(viaductZ !== undefined ? { viaductZ } : {}),
      })
    }
  }

  const openPolys = open.map((place) => ({
    poly: place.outline,
    bounds: polyBounds(place.outline),
    inner: innerPoint(place.outline),
  }))

  const bankPolys = banks.map((bank) => ({
    poly: bank,
    bounds: polyBounds(bank),
    inner: innerPoint(bank),
  }))

  const sitePolys = sites.map((site) => {
    const poly = corners(site)
    return {
      site,
      poly,
      bounds: polyBounds(poly),
      inner: site.at,
    }
  })

  return (box: Box & { height?: number }, worldPolys: readonly (readonly P2[])[]) => {
    if (sites.some((site) => meet(site, box, 0.5))) return false
    if (!worldPolys.length) return false

    for (const rawPoly of worldPolys) {
      if (rawPoly.length < 3) continue
      const poly = rawPoly as P2[]
      const pBounds = polyBounds(poly)
      const pInner = innerPoint(poly)

      for (const s of sitePolys) {
        if (polysWithinMargin(poly, s.poly, pBounds, s.bounds, pInner, s.inner, 0.5)) return false
      }
      for (const bank of bankPolys) {
        if (polysWithinMargin(poly, bank.poly, pBounds, bank.bounds, pInner, bank.inner, 0.12)) return false
      }
      for (const place of openPolys) {
        if (polysOverlap(poly, place.poly, pBounds, place.bounds, pInner, place.inner, 0.05)) return false
      }
      for (const seg of waySegs) {
        if (boundsDisjoint(pBounds, seg.bounds)) continue
        if (pointInPolygon(seg.a, poly) || pointInPolygon(seg.b, poly)) return false
        for (let i = 0; i < poly.length; i++) {
          if (segToSegDist(seg.a, seg.b, poly[i]!, poly[(i + 1) % poly.length]!) < seg.clearance) return false
        }
      }
      for (const seg of railSegs) {
        if (seg.viaductZ !== undefined && seg.viaductZ - (box.height ?? 0) > 4) continue
        if (boundsDisjoint(pBounds, seg.bounds)) continue
        if (pointInPolygon(seg.a, poly) || pointInPolygon(seg.b, poly)) return false
        for (let i = 0; i < poly.length; i++) {
          if (segToSegDist(seg.a, seg.b, poly[i]!, poly[(i + 1) % poly.length]!) < seg.clearance) return false
        }
      }
    }
    return true
  }
}

export function inWalkingOrder({ open, ways, sites, canals }: Streets, plots: Plot[]) {
  const walks = walksFrom(open[0]!.outline, ways, open)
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
    .sort((a, b) => {
      if (Number.isFinite(a.far) && Number.isFinite(b.far)) return a.far - b.far
      if (a.far !== b.far) return a.far < b.far ? -1 : 1
      return reach(...a.plot.at) - reach(...b.plot.at)
    })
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
