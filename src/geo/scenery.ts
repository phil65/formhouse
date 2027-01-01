/** Assemble a validated formhouse Scenery from a normalized GeoScene. */
import { area, pointInPolygon } from '../house/plan.js'
import type { House, P2, Rect } from '../house/schema.js'
import { corners, farFrom, meet, onPlan } from '../scenery/box.js'
import { checkScenery } from '../scenery/check.js'
import { LARGEST_SIZE, MOST_CHANGES } from '../scenery/fields.js'
import { flight, hillOf, isGraded } from '../scenery/grades.js'
import { nearestOn } from '../scenery/ground.js'
import { isThingId, thingHalf } from '../scenery/outside/ids.js'
import { entersGround, joinedWays, keyOf, walksFrom } from '../scenery/layouts/network.js'
import { clearFootprintOf, clearOf, houseWorldEnvelope, plotClearance } from '../scenery/layouts/plots.js'
import type { Drawn, PlacedThing, PlacedTree, RailTrack, Streets } from '../scenery/layouts/types.js'
import type { Plot, PlotChange, Scenery } from '../scenery/schema.js'
import { HABITS, isSpecies, type Species } from '../scenery/species.js'
import { banksOf } from '../scenery/water/canals.js'
import { crossOf, lengthOf, wayId } from '../scenery/ways.js'
import { buildGeoHouse } from './house.js'
import {
  clamp,
  cleanPolygon,
  clipPolygon,
  clipPolyline,
  dist,
  isSimplePolygon,
  pointsBounds,
  roundCm,
  roundMm,
  simplifyPolyline,
  slugId,
} from './project.js'
import { buildGeoShell, mergeAbsorbedBuilding, shellAbsorptionPlan } from './shell.js'
import type {
  BuildingOutcome,
  DropReason,
  GeoImportResult,
  GeoOpen,
  GeoPoi,
  GeoRailway,
  GeoScene,
  GeoTree,
  GeoWay,
  ImportedHouse,
  ImportOptions,
} from './types.js'

const MAX_WAYS = 80
const MAX_WAY_POINTS = 1200
const MAX_WAY_LENGTH = 11_500
const MAX_CHAIN_POINTS = 150
const CHAIN_SNAP_DIST = 0.05
const MAX_CANALS = 32
const MAX_CANAL_POINTS = 320
const MAX_RAILS = 60
const MAX_RAIL_POINTS = 950
const MAX_RAIL_LENGTH = 3900
const MAX_TREES = 300
const MAX_OPEN = 40
const MAX_THINGS = 60
const MAX_SCENERY_HOUSES = 200
const RESERVED_WAY_IDS = new Set(['square', 'church', 'churchyard', 'sea', 'lake', 'river'])
const GENERIC_FOOTPATH_NAMES = new Set(['', 'footpath', 'path'])

const isDrivableKind = (kind?: GeoWay['is']): boolean => {
  const k = kind ?? 'lane'
  return k === 'street' || k === 'lane' || k === 'alley'
}

/**
 * Canonicalize nearby junction coordinates (within 5 cm) across distinct ways BEFORE chaining and simplification
 * so slightly offset T-junction branches and main roads share exact vertex coordinates and stay pinned.
 */
function canonicalizeWayJunctions(rawWays: readonly GeoWay[]): GeoWay[] {
  const ways: GeoWay[] = rawWays.map(({ levels, ...rest }) => ({
    ...rest,
    line: rest.line.map(([x, y]): P2 => [roundMm(x), roundMm(y)]),
    ...(levels && levels.length === rest.line.length ? { levels: [...levels] } : {}),
  }))

  // 1. Snap nearby vertices across distinct ways to a single canonical coordinate using a 0.1 m grid.
  const cellSize = 0.1
  const cellKey = (cx: number, cy: number) => `${cx},${cy}`
  const grid = new Map<string, { pt: P2; wayIdx: number }[]>()
  const findNearestCanonical = (p: P2, wayIdx: number): P2 | undefined => {
    const cx = Math.floor(p[0] / cellSize)
    const cy = Math.floor(p[1] / cellSize)
    let best: P2 | undefined
    let bestD = CHAIN_SNAP_DIST
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const entry of grid.get(cellKey(cx + dx, cy + dy)) ?? []) {
          if (entry.wayIdx === wayIdx) continue
          const d = dist(p, entry.pt)
          if (d <= bestD) {
            bestD = d
            best = entry.pt
          }
        }
      }
    }
    return best
  }
  const registerPoint = (pt: P2, wayIdx: number) => {
    const k = cellKey(Math.floor(pt[0] / cellSize), Math.floor(pt[1] / cellSize))
    const bucket = grid.get(k)
    if (bucket) bucket.push({ pt, wayIdx })
    else grid.set(k, [{ pt, wayIdx }])
  }

  for (let i = 0; i < ways.length; i++) {
    const way = ways[i]!
    for (let k = 0; k < way.line.length; k++) {
      const snapped = findNearestCanonical(way.line[k]!, i)
      if (snapped) way.line[k] = snapped
    }
    for (const p of way.line) registerPoint(p, i)
  }

  // 2. Snap unshared endpoints that land within 5 cm of an interior segment of another way, and split that segment.
  const vertexKey = (p: P2) => `${p[0]},${p[1]}`
  const sharedCount = new Map<string, number>()
  for (const w of ways) {
    const seen = new Set<string>()
    for (const p of w.line) {
      const k = vertexKey(p)
      if (!seen.has(k)) {
        seen.add(k)
        sharedCount.set(k, (sharedCount.get(k) ?? 0) + 1)
      }
    }
  }

  const segCuts = new Map<string, { pt: P2; t: number }[]>()
  for (let i = 0; i < ways.length; i++) {
    const way = ways[i]!
    if (way.line.length < 2) continue
    for (const endIdx of [0, way.line.length - 1]) {
      const end = way.line[endIdx]!
      if ((sharedCount.get(vertexKey(end)) ?? 0) >= 2) continue
      let bestWay = -1
      let bestSeg = -1
      let bestPt: P2 | undefined
      let bestD = CHAIN_SNAP_DIST
      let bestT = 0
      for (let j = 0; j < ways.length; j++) {
        if (j === i) continue
        const other = ways[j]!.line
        for (let s = 1; s < other.length; s++) {
          const a = other[s - 1]!
          const b = other[s]!
          if (
            end[0] < Math.min(a[0], b[0]) - CHAIN_SNAP_DIST ||
            end[0] > Math.max(a[0], b[0]) + CHAIN_SNAP_DIST ||
            end[1] < Math.min(a[1], b[1]) - CHAIN_SNAP_DIST ||
            end[1] > Math.max(a[1], b[1]) + CHAIN_SNAP_DIST
          )
            continue
          const abx = b[0] - a[0]
          const aby = b[1] - a[1]
          const len2 = abx * abx + aby * aby
          if (len2 < 1e-9) continue
          const t = clamp(((end[0] - a[0]) * abx + (end[1] - a[1]) * aby) / len2, 0, 1)
          const proj: P2 = [roundMm(a[0] + abx * t), roundMm(a[1] + aby * t)]
          const d = dist(end, proj)
          if (d <= bestD) {
            bestD = d
            bestWay = j
            bestSeg = s - 1
            bestPt = proj
            bestT = t
          }
        }
      }
      if (bestWay >= 0 && bestPt) {
        const otherLine = ways[bestWay]!.line
        const a = otherLine[bestSeg]!
        const b = otherLine[bestSeg + 1]!
        if (dist(bestPt, a) <= 0.002) {
          way.line[endIdx] = a
        } else if (dist(bestPt, b) <= 0.002) {
          way.line[endIdx] = b
        } else {
          way.line[endIdx] = bestPt
          const cutKey = `${bestWay}:${bestSeg}`
          const list = segCuts.get(cutKey)
          if (list) list.push({ pt: bestPt, t: bestT })
          else segCuts.set(cutKey, [{ pt: bestPt, t: bestT }])
        }
      }
    }
  }

  if (segCuts.size > 0) {
    for (let j = 0; j < ways.length; j++) {
      const way = ways[j]!
      let hasCut = false
      for (let s = 0; s < way.line.length - 1; s++) {
        if (segCuts.has(`${j}:${s}`)) {
          hasCut = true
          break
        }
      }
      if (!hasCut) continue
      const newLine: P2[] = [way.line[0]!]
      const newLevels: number[] | undefined = way.levels ? [way.levels[0]!] : undefined
      for (let s = 0; s < way.line.length - 1; s++) {
        const cuts = segCuts.get(`${j}:${s}`)
        if (cuts) {
          cuts.sort((a, b) => a.t - b.t)
          for (const cut of cuts) {
            if (dist(newLine.at(-1)!, cut.pt) > 0.0005) {
              newLine.push(cut.pt)
              if (newLevels && way.levels) {
                newLevels.push(roundMm(way.levels[s]! + cut.t * (way.levels[s + 1]! - way.levels[s]!)))
              }
            }
          }
        }
        const nextPt = way.line[s + 1]!
        if (dist(newLine.at(-1)!, nextPt) > 0.0005) {
          newLine.push(nextPt)
          if (newLevels && way.levels) newLevels.push(way.levels[s + 1]!)
        }
      }
      way.line = newLine
      if (newLevels) way.levels = newLevels
    }
  }

  return ways
}

/** Greedily merge consecutive same-name, same-kind road segments sharing endpoints within 5 cm, without unanchoring a square-anchored street or dropping elevation profiles. */
function chainWays(rawWays: readonly GeoWay[], open: Streets['open'], half: number): GeoWay[] {
  const wayNearOrigin = (w: GeoWay) => (w.line.length ? Math.min(...w.line.map((p) => dist([0, 0], p))) : Infinity)
  const items: GeoWay[] = [...rawWays]
    .sort((a, b) => wayNearOrigin(a) - wayNearOrigin(b))
    .map(({ levels, ...rest }) => ({
      ...rest,
      line: [...rest.line],
      ...(levels && levels.length === rest.line.length ? { levels: [...levels] } : {}),
    }))

  const defaultWide = (kind?: GeoWay['is']) => (kind === 'street' ? 6 : kind === 'footpath' ? 2 : 4)
  const atEdge = (p: P2) => Math.max(Math.abs(p[0]), Math.abs(p[1])) >= half
  const touchesOpen = (p: P2, wide: number) =>
    open.some(({ outline }) => pointInPolygon(p, outline) || nearestOn([...outline, outline[0]!], p).far <= wide / 2)
  // Allow merging at an anchored join (open space or 3-way junction with another way) only if the merged
  // way still has at least one anchored endpoint, so T-junctions never get buried inside doubly-dead-ended ways.
  const used = new Array<boolean>(items.length).fill(false)
  const out: GeoWay[] = []
  const touchesPool = (p: P2, w: GeoWay) =>
    w.line.length >= 2 &&
    (dist(p, w.line[0]!) <= CHAIN_SNAP_DIST ||
      dist(p, w.line.at(-1)!) <= CHAIN_SNAP_DIST ||
      nearestOn(w.line, p).far <= CHAIN_SNAP_DIST)
  const touchesOtherWay = (p: P2, skipIdx: number) =>
    out.some((w) => touchesPool(p, w)) || items.some((w, k) => !used[k] && k !== skipIdx && touchesPool(p, w))
  const safeJoin = (joinPt: P2, newStart: P2, newEnd: P2, wide: number, skipIdx: number) => {
    const joinAnchored = touchesOpen(joinPt, wide) || touchesOtherWay(joinPt, skipIdx)
    if (!joinAnchored) return true
    return (
      atEdge(newStart) ||
      atEdge(newEnd) ||
      touchesOpen(newStart, wide) ||
      touchesOpen(newEnd, wide) ||
      touchesOtherWay(newStart, skipIdx) ||
      touchesOtherWay(newEnd, skipIdx)
    )
  }
  const canChain = (a: GeoWay, b: GeoWay): boolean => {
    if (a.name.trim().toLowerCase() !== b.name.trim().toLowerCase()) return false
    if ((a.is ?? 'lane') !== (b.is ?? 'lane')) return false
    // Preserve explicit elevation profiles: do not merge a graded segment with an ungraded one.
    if (Boolean(a.levels) !== Boolean(b.levels)) return false
    const wa = a.wide ?? defaultWide(a.is)
    const wb = b.wide ?? defaultWide(b.is)
    return Math.abs(wa - wb) <= 1
  }

  for (let i = 0; i < items.length; i++) {
    if (used[i]) continue
    used[i] = true
    const cur = items[i]!
    if (cur.line.length < 2) {
      out.push(cur)
      continue
    }

    let extended = true
    while (extended) {
      extended = false
      for (let j = 0; j < items.length; j++) {
        if (used[j]) continue
        const other = items[j]!
        if (other.line.length < 2 || !canChain(cur, other)) continue
        if (cur.line.length + other.line.length - 1 > MAX_CHAIN_POINTS) continue

        const curStart = cur.line[0]!
        const curEnd = cur.line.at(-1)!
        const othStart = other.line[0]!
        const othEnd = other.line.at(-1)!

        // Skip degenerate 2-point duplicates that would fold back onto themselves.
        if (
          cur.line.length === 2 &&
          other.line.length === 2 &&
          ((dist(curStart, othStart) <= CHAIN_SNAP_DIST && dist(curEnd, othEnd) <= CHAIN_SNAP_DIST) ||
            (dist(curStart, othEnd) <= CHAIN_SNAP_DIST && dist(curEnd, othStart) <= CHAIN_SNAP_DIST))
        ) {
          continue
        }

        const wide = cur.wide ?? defaultWide(cur.is)
        const bothLevels = Boolean(cur.levels && other.levels)
        if (dist(curEnd, othStart) <= CHAIN_SNAP_DIST && safeJoin(curEnd, curStart, othEnd, wide, j)) {
          cur.line.push(...other.line.slice(1))
          if (bothLevels) cur.levels!.push(...other.levels!.slice(1))
        } else if (dist(curEnd, othEnd) <= CHAIN_SNAP_DIST && safeJoin(curEnd, curStart, othStart, wide, j)) {
          cur.line.push(...[...other.line].reverse().slice(1))
          if (bothLevels) cur.levels!.push(...[...other.levels!].reverse().slice(1))
        } else if (dist(curStart, othEnd) <= CHAIN_SNAP_DIST && safeJoin(curStart, othStart, curEnd, wide, j)) {
          cur.line.unshift(...other.line.slice(0, -1))
          if (bothLevels) cur.levels!.unshift(...other.levels!.slice(0, -1))
        } else if (dist(curStart, othStart) <= CHAIN_SNAP_DIST && safeJoin(curStart, othEnd, curEnd, wide, j)) {
          cur.line.unshift(...[...other.line].reverse().slice(0, -1))
          if (bothLevels) cur.levels!.unshift(...[...other.levels!].reverse().slice(0, -1))
        } else {
          continue
        }

        used[j] = true
        extended = true
      }
    }
    out.push(cur)
  }

  return out
}

function polygonsOverlap(a: readonly P2[], b: readonly P2[]): boolean {
  if (a.some((p) => pointInPolygon(p, b as P2[])) || b.some((p) => pointInPolygon(p, a as P2[]))) return true
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i]!
    const a1 = a[(i + 1) % a.length]!
    for (let j = 0; j < b.length; j++) {
      if (crossOf(a0, a1, b[j]!, b[(j + 1) % b.length]!)) return true
    }
  }
  return false
}

function pointToSegDist([x, y]: P2, [ax, ay]: P2, [bx, by]: P2): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-12) return dist([x, y], [ax, ay])
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / len2, 0, 1)
  return dist([x, y], [ax + dx * t, ay + dy * t])
}

function segToSegDist(a: P2, b: P2, p: P2, q: P2): number {
  if (crossOf(a, b, p, q)) return 0
  return Math.min(pointToSegDist(p, a, b), pointToSegDist(q, a, b), pointToSegDist(a, p, q), pointToSegDist(b, p, q))
}

function makeUniqueWayName(
  raw: string,
  usedIds: Set<string>,
  garden: boolean,
  index: number,
): { name: string; id: string } {
  const base = raw.trim().slice(0, 50) || `Way ${index + 1}`
  const isBlocked = (id: string) =>
    !id ||
    usedIds.has(id) ||
    RESERVED_WAY_IDS.has(id) ||
    /^square(-\d+)?$/.test(id) ||
    /-[lr]\d+$/.test(id) ||
    isThingId(id, [], garden)

  let candidate = base
  let id = wayId(candidate)
  if (!isBlocked(id)) {
    usedIds.add(id)
    return { name: candidate, id }
  }
  for (let n = 1; n < 500; n++) {
    const suffix = ` ${n}`
    candidate = `${base.slice(0, 56 - suffix.length)}${suffix}`
    id = wayId(candidate)
    if (!isBlocked(id)) {
      usedIds.add(id)
      return { name: candidate, id }
    }
  }
  const fallback = `Route ${index + 1}`
  const fallbackId = wayId(fallback)
  usedIds.add(fallbackId)
  return { name: fallback, id: fallbackId }
}

function makeUniqueId(raw: string, usedIds: Set<string>, fallback: string): string {
  const base = slugId(raw, fallback)
  if (!usedIds.has(base)) {
    usedIds.add(base)
    return base
  }
  for (let n = 2; n < 2000; n++) {
    const next = `${base.slice(0, 52)}-${n}`
    if (!usedIds.has(next)) {
      usedIds.add(next)
      return next
    }
  }
  const last = `${fallback}-${usedIds.size + 1}`
  usedIds.add(last)
  return last
}

/** Remove consecutive points that coincide to the millimetre. */
function dedupLine(line: P2[], levels?: number[]): { line: P2[]; levels?: number[] } {
  const out: P2[] = []
  const outZ: number[] = []
  for (let i = 0; i < line.length; i++) {
    const p: P2 = [roundMm(line[i]![0]), roundMm(line[i]![1])]
    if (!out.length || roundMm(out.at(-1)![0]) !== p[0] || roundMm(out.at(-1)![1]) !== p[1]) {
      out.push(p)
      if (levels) outZ.push(roundMm(clamp(levels[i]!, 0, 60)))
    }
  }
  return levels ? { line: out, levels: outZ } : { line: out }
}

/** Clamp step-to-step elevation deltas along a way at conservative mm precision so formhouse's slope check (12% roads, 65% stairs after landings) never fails. */
function clampWayLevels(line: P2[], levels: number[], isStairs: boolean): number[] {
  const maxSlope = isStairs ? 0.64 : 0.115
  const out = levels.map((z) => roundMm(clamp(z, 0, 60)))
  const limitFor = (a: P2, b: P2): number => {
    const segLen = dist(a, b)
    const run = isStairs ? Math.max(0, flight(segLen, 0).run) : segLen
    return Math.floor(run * maxSlope * 1000) / 1000
  }
  // Multi-pass forward/backward relaxation guarantees every segment satisfies |dz| <= maxSlope * run.
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 1; i < out.length; i++) {
      const maxDz = limitFor(line[i - 1]!, line[i]!)
      if (out[i]! > out[i - 1]! + maxDz) out[i] = roundMm(out[i - 1]! + maxDz)
      else if (out[i]! < out[i - 1]! - maxDz) out[i] = roundMm(out[i - 1]! - maxDz)
    }
    for (let i = out.length - 2; i >= 0; i--) {
      const maxDz = limitFor(line[i]!, line[i + 1]!)
      if (out[i]! > out[i + 1]! + maxDz) out[i] = roundMm(out[i + 1]! + maxDz)
      else if (out[i]! < out[i + 1]! - maxDz) out[i] = roundMm(out[i + 1]! - maxDz)
    }
  }
  return out
}

function polygonCentroid(ring: readonly P2[]): P2 {
  let cx = 0
  let cy = 0
  for (const p of ring) {
    cx += p[0]
    cy += p[1]
  }
  const n = ring.length || 1
  return [cx / n, cy / n]
}

interface RailCorridor {
  a: P2
  b: P2
  clearance: number
  bounds: Rect
}

/** Pick the open places list, guaranteeing open[0] is a valid simple 'square' on free land (never inside a building, canal, or rail corridor). */
function prepareOpen(
  rawOpen: readonly GeoOpen[],
  clipRect: Rect,
  usedIds: Set<string>,
  footprints: readonly (readonly P2[])[],
  canalKeepouts: readonly P2[][],
  railCorridors: readonly RailCorridor[],
  half: number,
  warnings: string[],
): Streets['open'] {
  const buildings = footprints
    .filter((fp) => fp.length >= 3)
    .map((ring) => ({
      ring,
      bounds: pointsBounds(ring),
      centroid: polygonCentroid(ring),
      area: Math.abs(area(ring as P2[])),
    }))
  const canalBoxes = canalKeepouts
    .filter((bank) => bank.length >= 3)
    .map((bank) => ({ bank, bounds: pointsBounds(bank) }))

  const overlapsAnyBuilding = (outline: readonly P2[], ob = pointsBounds(outline)): boolean => {
    const [w, s, e, n] = ob
    for (const b of buildings) {
      const [bw, bs, be, bn] = b.bounds
      if (e < bw || w > be || n < bs || s > bn) continue
      if (polygonsOverlap(outline, b.ring)) return true
    }
    return false
  }
  const overlapsAnyCanal = (outline: readonly P2[], ob = pointsBounds(outline)): boolean => {
    const [w, s, e, n] = ob
    for (const c of canalBoxes) {
      const [cw, cs, ce, cn] = c.bounds
      if (e < cw || w > ce || n < cs || s > cn) continue
      if (polygonsOverlap(outline, c.bank)) return true
    }
    return false
  }
  const overlapsAnyRail = (outline: readonly P2[], ob = pointsBounds(outline)): boolean => {
    const [w, s, e, n] = ob
    for (const r of railCorridors) {
      const [rw, rs, re, rn] = r.bounds
      if (e < rw || w > re || n < rs || s > rn) continue
      if (pointInPolygon(r.a, outline as P2[]) || pointInPolygon(r.b, outline as P2[])) return true
      for (let i = 0; i < outline.length; i++) {
        if (segToSegDist(r.a, r.b, outline[i]!, outline[(i + 1) % outline.length]!) < r.clearance) return true
      }
    }
    return false
  }
  const hasConflict = (outline: readonly P2[]): boolean => {
    const ob = pointsBounds(outline)
    return overlapsAnyBuilding(outline, ob) || overlapsAnyCanal(outline, ob) || overlapsAnyRail(outline, ob)
  }

  const clipped: Streets['open'] = []
  for (const place of rawOpen) {
    if (clipped.length >= MAX_OPEN) break
    const ring = clipPolygon(place.outline, clipRect)
    if (ring.length < 3 || ring.length > 90 || !isSimplePolygon(ring)) continue
    // Drop mapped plazas/yards that swallow an actual building's centroid (parks may contain small structures).
    if (place.is !== 'green' && buildings.some((b) => b.area >= 25 && pointInPolygon(b.centroid, ring))) {
      continue
    }
    clipped.push({
      id: makeUniqueId(place.id ?? place.name ?? place.is, usedIds, place.is),
      outline: ring,
      is: place.is,
    })
  }

  // 1. Prefer a clipped real open space that already contains [0, 0] and does not conflict with buildings, canals, or rails.
  const originIdx = clipped.findIndex((p) => pointInPolygon([0, 0], p.outline) && !hasConflict(p.outline))
  if (originIdx >= 0) {
    const [first] = clipped.splice(originIdx, 1)
    first!.is = 'square'
    clipped.unshift(first!)
    return clipped
  }

  // 2. Otherwise promote the closest clipped real square to [0, 0] that is free of buildings, canals, and rails.
  let bestSquareIdx = -1
  let bestSquareDist = Infinity
  for (let i = 0; i < clipped.length; i++) {
    const p = clipped[i]!
    if (p.is !== 'square' || hasConflict(p.outline)) continue
    const d = nearestOn([...p.outline, p.outline[0]!], [0, 0]).far
    if (d < bestSquareDist) {
      bestSquareDist = d
      bestSquareIdx = i
    }
  }
  if (bestSquareIdx >= 0) {
    const [first] = clipped.splice(bestSquareIdx, 1)
    clipped.unshift(first!)
    return clipped
  }

  // 3. Otherwise search a deterministic grid over [-half + 8, half - 8] (including corners), sorted by distance to [0, 0].
  const makeBox = (cx: number, cy: number, r: number): P2[] => [
    [roundCm(cx - r), roundCm(cy - r)],
    [roundCm(cx + r), roundCm(cy - r)],
    [roundCm(cx + r), roundCm(cy + r)],
    [roundCm(cx - r), roundCm(cy + r)],
  ]
  const limit = Math.max(0, half - 8)
  const isFreeSpot = (cx: number, cy: number): boolean => {
    if (Math.abs(cx) > limit + 1e-6 || Math.abs(cy) > limit + 1e-6) return false
    const padded = makeBox(cx, cy, 3.5)
    if (hasConflict(padded)) return false
    const exact = makeBox(cx, cy, 3)
    return !clipped.some((p) => polygonsOverlap(exact, p.outline))
  }

  let syntheticOutline: P2[] | undefined
  const step = Math.max(4, Math.min(6, Math.floor(limit / 6) || 4))
  const coords = new Set<number>([0])
  for (let v = step; v < limit; v += step) {
    coords.add(roundCm(v))
    coords.add(roundCm(-v))
  }
  if (limit > 0) {
    coords.add(roundCm(limit))
    coords.add(roundCm(-limit))
  }
  const axis = [...coords].sort((a, b) => a - b)
  const spots: P2[] = []
  for (const cx of axis) {
    for (const cy of axis) {
      spots.push([cx, cy])
    }
  }
  spots.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]) || a[0] - b[0] || a[1] - b[1])
  for (const [cx, cy] of spots) {
    if (isFreeSpot(cx, cy)) {
      syntheticOutline = makeBox(cx, cy, 3)
      break
    }
  }

  if (syntheticOutline) {
    const square: Streets['open'][number] = {
      id: makeUniqueId('square', usedIds, 'square'),
      outline: syntheticOutline,
      is: 'square',
    }
    return [square, ...clipped.slice(0, MAX_OPEN - 1)]
  }

  // Last-resort fallback only if no free spot exists anywhere in the ground.
  warnings.push('Could not find free land for the synthetic square; fell back to origin')
  const fallbackSquare: Streets['open'][number] = {
    id: makeUniqueId('square', usedIds, 'square'),
    outline: [
      [-6, -6],
      [6, -6],
      [6, 6],
      [-6, 6],
    ],
    is: 'square',
  }
  const filtered = clipped.filter((p) => !polygonsOverlap(fallbackSquare.outline, p.outline))
  return [fallbackSquare, ...filtered.slice(0, MAX_OPEN - 1)]
}

/** Trim an unanchored dead-end tip of a polyline back from building envelopes it terminates inside or against (e.g. OSM entrance spurs). */
function trimDeadEndFromBuildings(
  line: P2[],
  levels: number[] | undefined,
  clearance: number,
  buildings: readonly { ring: readonly P2[]; bounds: Rect }[],
  stopAtIndex = 0,
): { line: P2[]; levels?: number[] } {
  const hitsBuilding = (p: P2): boolean => {
    for (const b of buildings) {
      const [bw, bs, be, bn] = b.bounds
      if (p[0] < bw - clearance || p[0] > be + clearance || p[1] < bs - clearance || p[1] > bn + clearance) continue
      if (pointInPolygon(p, b.ring as P2[])) return true
      for (let i = 0; i < b.ring.length; i++) {
        if (pointToSegDist(p, b.ring[i]!, b.ring[(i + 1) % b.ring.length]!) < clearance) return true
      }
    }
    return false
  }
  if (!hitsBuilding(line.at(-1)!)) return levels ? { line, levels } : { line }

  const out = [...line]
  const outZ = levels ? [...levels] : undefined
  while (out.length - 1 > stopAtIndex) {
    const prev = out[out.length - 2]!
    const tip = out[out.length - 1]!
    const segLen = dist(prev, tip)
    if (segLen < 0.05) {
      out.pop()
      outZ?.pop()
      continue
    }
    if (!hitsBuilding(prev)) {
      let lo = 0
      let hi = 1
      for (let iter = 0; iter < 10; iter++) {
        const mid = (lo + hi) / 2
        const cand: P2 = [prev[0] + (tip[0] - prev[0]) * mid, prev[1] + (tip[1] - prev[1]) * mid]
        if (hitsBuilding(cand)) hi = mid
        else lo = mid
      }
      const trimmed: P2 = [roundMm(prev[0] + (tip[0] - prev[0]) * lo), roundMm(prev[1] + (tip[1] - prev[1]) * lo)]
      if (dist(prev, trimmed) >= 0.3) {
        out[out.length - 1] = trimmed
        if (outZ) {
          outZ[outZ.length - 1] = roundMm(
            outZ[outZ.length - 2]! + (outZ[outZ.length - 1]! - outZ[outZ.length - 2]!) * lo,
          )
        }
      } else {
        out.pop()
        outZ?.pop()
      }
      break
    }
    out.pop()
    outZ?.pop()
  }
  return outZ ? { line: out, levels: outZ } : { line: out }
}

/** Clip, deduplicate, connect to the square, and cap ways to stay within formhouse layout limits. */
function prepareWays(
  rawWays: readonly GeoWay[],
  open: Streets['open'],
  size: number,
  usedIds: Set<string>,
  garden: boolean,
  elevationAt: ((east: number, north: number) => number) | undefined,
  footprints: readonly (readonly P2[])[],
  warnings: string[],
): { ways: Streets['ways']; flattened: boolean } {
  const half = size / 2
  // Extend slightly past size/2 (still within [-250, 250]) so through-ways cleanly cross the boundary.
  const reach = Math.min(248, half + 4)
  const clipRect: Rect = [-reach, -reach, reach, reach]

  // When real buildings are present without any elevation source, treat flat zero-rise OSM `steps` as `footpath`
  // so flat urban scenes do not switch into terraced hill-town mode with zero-height retaining walls.
  const hasRealElevation = Boolean(elevationAt) || rawWays.some((w) => w.levels?.some((z) => Math.abs(z) > 0.05))
  const normalizedWays =
    footprints.length > 0 && !hasRealElevation
      ? rawWays.map((w) => (w.is === 'stairs' ? { ...w, is: 'footpath' as const } : w))
      : rawWays

  // Canonicalize nearby junctions (within 5 cm) before chaining & simplification so T-junctions stay pinned.
  const canonicalized = canonicalizeWayJunctions(normalizedWays)
  // Chain consecutive split segments before applying the 80-way cap so real OSM streets stay intact.
  const chained = chainWays(canonicalized, open, half)

  // In car-free pedestrian towns (e.g. Venice), promote wide or named footpaths to alleys so houses can face them.
  const drivableCount = chained.filter((w) => isDrivableKind(w.is)).length
  const footpathCount = chained.filter((w) => w.is === 'footpath').length
  const preparedRaw =
    drivableCount < 3 && footpathCount >= 5
      ? chained.map((w) =>
          w.is === 'footpath' &&
          ((w.wide !== undefined && w.wide >= 2.2) || !GENERIC_FOOTPATH_NAMES.has(w.name.trim().toLowerCase()))
            ? {
                ...w,
                is: 'alley' as const,
                ...(w.wide === undefined ? { wide: 2.5 } : {}),
              }
            : w,
        )
      : chained

  // Prioritize drivable streets/lanes closest to the origin so dense OSM areas keep the main road
  // network rather than filling the 80-way cap with peripheral sidewalks. Reserve 1 slot for Square Link.
  const KIND_PRIORITY: Record<string, number> = {
    street: 0,
    lane: 1,
    alley: 2,
    footpath: 3,
    stairs: 4,
  }
  const wayNearOrigin = (w: GeoWay) => Math.min(...w.line.map((p) => dist([0, 0], p)))
  const prioritized = [...preparedRaw].sort((a, b) => {
    const pa = KIND_PRIORITY[a.is ?? 'lane'] ?? 2
    const pb = KIND_PRIORITY[b.is ?? 'lane'] ?? 2
    if (pa !== pb) return pa - pb
    return wayNearOrigin(a) - wayNearOrigin(b)
  })
  const maxRawWays = MAX_WAYS - 1

  // Pin vertices shared by >= 2 ways so polyline simplification never detaches T-junctions.
  const vertexKey = (p: P2) => `${roundMm(p[0])},${roundMm(p[1])}`
  const vertexCounts = new Map<string, number>()
  for (const w of prioritized) {
    const seenInWay = new Set<string>()
    for (const p of w.line) {
      const k = vertexKey(p)
      if (!seenInWay.has(k)) {
        seenInWay.add(k)
        vertexCounts.set(k, (vertexCounts.get(k) ?? 0) + 1)
      }
    }
  }
  const simplifyWithJunctions = (line: P2[], levels?: number[]): { line: P2[]; levels?: number[] } => {
    const pins: number[] = [0]
    for (let i = 1; i < line.length - 1; i++) {
      if ((vertexCounts.get(vertexKey(line[i]!)) ?? 0) >= 2) pins.push(i)
    }
    pins.push(line.length - 1)
    const zTol = levels ? 0.15 : undefined
    if (pins.length === 2) return simplifyPolyline(line, 0.35, levels, zTol)
    const outLine: P2[] = []
    const outLevels: number[] = []
    for (let s = 0; s < pins.length - 1; s++) {
      const lo = pins[s]!
      const hi = pins[s + 1]!
      const sub = simplifyPolyline(line.slice(lo, hi + 1), 0.35, levels ? levels.slice(lo, hi + 1) : undefined, zTol)
      const start = s === 0 ? 0 : 1
      outLine.push(...sub.line.slice(start))
      if (levels && sub.levels) outLevels.push(...sub.levels.slice(start))
    }
    return levels ? { line: outLine, levels: outLevels } : { line: outLine }
  }

  const wantLevels = prioritized.some((w) => w.levels?.length || w.is === 'stairs') || Boolean(elevationAt)
  const candidates: Streets['ways'] = []
  let totalPoints = 0
  let totalLength = 0

  for (const [idx, raw] of prioritized.entries()) {
    if (candidates.length >= maxRawWays) {
      warnings.push(`Dropped ${prioritized.length - idx} additional ways (limit ${MAX_WAYS})`)
      break
    }
    const rawLevels =
      raw.levels && raw.levels.length === raw.line.length
        ? raw.levels
        : wantLevels
          ? raw.line.map(([x, y]) => (elevationAt ? elevationAt(x, y) : 0))
          : undefined

    const runs = clipPolyline(raw.line, clipRect, rawLevels)
    for (const run of runs) {
      if (candidates.length >= maxRawWays) break
      const simplified = simplifyWithJunctions(run.line, run.levels)
      const cleaned = dedupLine(simplified.line, simplified.levels)
      if (cleaned.line.length < 2 || cleaned.line.length > 180) continue
      if (!entersGround(cleaned.line, half)) continue
      const len = lengthOf(cleaned.line)
      if (len < 3) continue
      if (totalPoints + cleaned.line.length > MAX_WAY_POINTS - 10 || totalLength + len > MAX_WAY_LENGTH) continue

      const kind = raw.is ?? 'lane'
      const wide = roundCm(clamp(raw.wide ?? (kind === 'street' ? 6 : kind === 'footpath' ? 2 : 4), 1.2, 18))
      const { name, id } = makeUniqueWayName(raw.name, usedIds, garden, candidates.length)
      const way: Streets['ways'][number] = {
        id,
        name,
        line: cleaned.line,
        wide,
        is: kind,
      }
      if (wantLevels && cleaned.levels) {
        way.levels = clampWayLevels(cleaned.line, cleaned.levels, kind === 'stairs')
      }
      candidates.push(way)
      totalPoints += cleaned.line.length
      totalLength += len
    }
  }

  // Fallback: a valid formhouse drawing always needs at least one anchored way.
  const square = open[0]!.outline
  const squareRim: P2[] = [...square, square[0]!]
  const squareCenter = pointInPolygon([0, 0], square) ? ([0, 0] as P2) : polygonCentroid(square)
  const fallbackY = pointInPolygon([0, 0], square) ? 0 : roundMm(square[0]![1])
  const atEdge = (p: P2) => Math.max(Math.abs(p[0]), Math.abs(p[1])) >= half

  if (!candidates.length) {
    const { name, id } = makeUniqueWayName('Main Street', usedIds, garden, 0)
    const fallbackLine: P2[] = [
      [roundMm(-half - 2), fallbackY],
      [roundMm(square[0]![0]), fallbackY],
      [roundMm(half + 2), fallbackY],
    ]
    const fallbackWay: Streets['ways'][number] = {
      id,
      name,
      line: fallbackLine,
      wide: 6,
      is: 'street',
      through: true,
    }
    if (wantLevels) {
      fallbackWay.levels = elevationAt
        ? clampWayLevels(
            fallbackLine,
            fallbackLine.map(([x, y]) => elevationAt(x, y)),
            false,
          )
        : [0, 0, 0]
    }
    candidates.push(fallbackWay)
    warnings.push('No roads found in bounding box; synthesized a default street')
  }

  // Mark every edge-reaching way as `through: true` (reversing if only its last endpoint reaches the edge).
  for (const way of candidates) {
    if (!atEdge(way.line[0]!) && atEdge(way.line.at(-1)!)) {
      way.line.reverse()
      way.levels?.reverse()
    }
    if (atEdge(way.line[0]!)) way.through = true
  }

  // Insert junctions (including against the square rim) before checking connectivity so simplified
  // roads and T-junctions share exact vertices just like `streetsOf` will see them.
  const joinWithSquare = (list: Streets['ways']): Streets['ways'] =>
    joinedWays([
      ...list,
      {
        id: 'square',
        name: '',
        is: 'lane' as const,
        wide: 0,
        line: squareRim,
      },
    ]).slice(0, -1)

  // Ways are valid when reachable from open[0] OR belonging to a component anchored to the edge via a `through` way.
  const findDisconnected = (list: Streets['ways']): Streets['ways'] => {
    const { apart, nodes } = walksFrom(square, list, open)
    if (!apart.length) return []
    const edgeAnchored = new Set<NonNullable<ReturnType<typeof nodes.get>>>()
    const stack = list
      .filter((w) => w.through && entersGround(w.line, half) && (atEdge(w.line[0]!) || atEdge(w.line.at(-1)!)))
      .map((w) => nodes.get(keyOf(w.line[0]!)))
      .filter((node): node is NonNullable<typeof node> => Boolean(node))
    for (const node of stack) edgeAnchored.add(node)
    while (stack.length) {
      const cur = stack.pop()!
      for (const next of cur.next) {
        if (!edgeAnchored.has(next)) {
          edgeAnchored.add(next)
          stack.push(next)
        }
      }
    }
    const apartIds = new Set(apart.map((w) => w.id))
    return list.filter((w) => {
      if (!apartIds.has(w.id)) return false
      const node = nodes.get(keyOf(w.line[0]!))
      return !node || !edgeAnchored.has(node)
    })
  }

  let joinedCandidates = joinWithSquare(candidates)
  let apart = findDisconnected(joinedCandidates)
  const squareHasWays = walksFrom(square, joinedCandidates, open).apart.length < joinedCandidates.length
  if (apart.length > 0 && (apart.length === joinedCandidates.length || !squareHasWays)) {
    // Group currently disconnected ways into connected components.
    const vertexWays = new Map<string, number[]>()
    for (let i = 0; i < apart.length; i++) {
      for (const p of apart[i]!.line) {
        const key = `${p[0]},${p[1]}`
        const list = vertexWays.get(key)
        if (list) list.push(i)
        else vertexWays.set(key, [i])
      }
    }
    const visited = new Array<boolean>(apart.length).fill(false)
    const components: { ways: Streets['ways']; totalLen: number }[] = []
    for (let i = 0; i < apart.length; i++) {
      if (visited[i]) continue
      const comp: Streets['ways'] = []
      const queue = [i]
      visited[i] = true
      while (queue.length) {
        const idx = queue.pop()!
        const way = apart[idx]!
        comp.push(way)
        for (const p of way.line) {
          for (const next of vertexWays.get(`${p[0]},${p[1]}`) ?? []) {
            if (!visited[next]) {
              visited[next] = true
              queue.push(next)
            }
          }
        }
      }
      components.push({ ways: comp, totalLen: comp.reduce((s, w) => s + lengthOf(w.line), 0) })
    }

    // Bridge when nothing is anchored at all, OR when open[0] has no connected ways and a meaningful interior
    // component (>= 2 ways or >= 25 m) would otherwise be dropped because of an unrelated tiny edge stub.
    const meaningful =
      apart.length === joinedCandidates.length
        ? components
        : components.filter((c) => c.ways.length >= 2 || c.totalLen >= 25)
    if (meaningful.length) {
      const drivableComps = meaningful.filter((c) => c.ways.some((w) => isDrivableKind(w.is)))
      const compPool = drivableComps.length ? drivableComps : meaningful
      let best = compPool[0]!
      for (let i = 1; i < compPool.length; i++) {
        const cand = compPool[i]!
        if (
          cand.ways.length > best.ways.length ||
          (cand.ways.length === best.ways.length && cand.totalLen > best.totalLen)
        ) {
          best = cand
        }
      }

      let bestPt: P2 = best.ways[0]!.line[0]!
      let bestD = Infinity
      for (const way of best.ways) {
        const near = nearestOn(way.line, squareCenter)
        if (near.far < bestD) {
          bestD = near.far
          bestPt = [roundMm(near.at[0]), roundMm(near.at[1])]
        }
      }
      const linkStart: P2 = pointInPolygon([0, 0], square)
        ? [0, 0]
        : (nearestOn(squareRim, bestPt).at.map(roundMm) as P2)
      if (dist(linkStart, bestPt) > 0.2 && candidates.length < MAX_WAYS) {
        const { name, id } = makeUniqueWayName('Square Link', usedIds, garden, candidates.length)
        const link: Streets['ways'][number] = {
          id,
          name,
          line: [linkStart, bestPt],
          wide: 4,
          is: 'lane',
        }
        if (wantLevels) {
          const z0 = elevationAt ? clamp(elevationAt(linkStart[0], linkStart[1]), 0, 60) : 0
          const z1 = elevationAt ? clamp(elevationAt(bestPt[0], bestPt[1]), 0, 60) : 0
          link.levels = clampWayLevels(link.line, [z0, z1], false)
        }
        candidates.unshift(link)
        joinedCandidates = joinWithSquare(candidates)
        apart = findDisconnected(joinedCandidates)
      }
    }
  }

  // Drop remaining disconnected interior stubs not reachable from open[0] or any edge-anchored `through` way.
  const apartIds = new Set(apart.map((w) => w.id))
  const connected = joinedCandidates.filter((w) => !apartIds.has(w.id))
  if (apart.length > 0 && connected.length > 0) {
    warnings.push(`Dropped ${apart.length} disconnected road segment(s) not reachable from the center or edge`)
  }
  let active = connected.length ? connected : joinedCandidates.slice(0, 1)

  // Enforce the post-join point budget (<= 1200 total points and <= 200 points per way) by pruning
  // outermost ways if dense crossings inflated vertex counts.
  const wayDistFromOrigin = (way: Streets['ways'][number]) => Math.min(...way.line.map((p) => dist([0, 0], p)))
  let droppedForBudget = 0
  while (
    active.length > 1 &&
    (active.reduce((n, w) => n + w.line.length, 0) > MAX_WAY_POINTS || active.some((w) => w.line.length > 200))
  ) {
    let worstIdx = active.length - 1
    let worstDist = -1
    for (let i = 0; i < active.length; i++) {
      const d = wayDistFromOrigin(active[i]!)
      if (d > worstDist) {
        worstDist = d
        worstIdx = i
      }
    }
    const reducedIds = new Set(active.filter((_, i) => i !== worstIdx).map((w) => w.id))
    joinedCandidates = joinWithSquare(candidates.filter((w) => reducedIds.has(w.id)))
    active = joinedCandidates
    droppedForBudget++
  }
  if (droppedForBudget > 0) {
    warnings.push(
      `Dropped ${droppedForBudget} outer road(s) to stay within the ${MAX_WAY_POINTS}-point crossing budget`,
    )
  }

  // Ensure every way starts at the boundary (`through`), an open place, or another way:
  // rotate closed loops to a connected junction, reverse one-sided dead ends, and split double-dead-end ways at an interior junction.
  const touchesAny = (list: Streets['ways'], way: Streets['ways'][number], p: P2) =>
    list.some((other) => other !== way && nearestOn(other.line, p).far < 0.002) ||
    open.some(
      ({ outline }) => pointInPolygon(p, outline) || nearestOn([...outline, outline[0]!], p).far <= way.wide / 2,
    )

  const findAnchorVertex = (list: Streets['ways'], way: Streets['ways'][number]): number => {
    let fallback = -1
    for (let k = 1; k < way.line.length - 1; k++) {
      const p = way.line[k]!
      if (atEdge(p)) return k
      if (fallback === -1 && touchesAny(list, way, p)) fallback = k
    }
    return fallback
  }

  const reanchorWays = (list: Streets['ways']): Streets['ways'] => {
    const out: Streets['ways'] = []
    for (const way of list) {
      const startOk = atEdge(way.line[0]!) || touchesAny(list, way, way.line[0]!)
      if (startOk) {
        if (atEdge(way.line[0]!) && entersGround(way.line, half)) way.through = true
        out.push(way)
        continue
      }
      const isClosedLoop = way.line.length >= 4 && dist(way.line[0]!, way.line.at(-1)!) < 0.002
      if (isClosedLoop) {
        const k = findAnchorVertex(list, way)
        if (k > 0) {
          const ring = way.line.slice(0, -1)
          way.line = [...ring.slice(k), ...ring.slice(0, k), ring[k]!]
          if (way.levels) {
            const zRing = way.levels.slice(0, -1)
            way.levels = [...zRing.slice(k), ...zRing.slice(0, k), zRing[k]!]
          }
          if (atEdge(way.line[0]!) && entersGround(way.line, half)) way.through = true
          else delete way.through
        }
        out.push(way)
        continue
      }
      const endOk = atEdge(way.line.at(-1)!) || touchesAny(list, way, way.line.at(-1)!)
      if (endOk) {
        way.line.reverse()
        way.levels?.reverse()
        if (atEdge(way.line[0]!) && entersGround(way.line, half)) way.through = true
        else delete way.through
        out.push(way)
        continue
      }
      const k = findAnchorVertex(list, way)
      if (k > 0) {
        const lineA = way.line.slice(0, k + 1).reverse()
        const levelsA = way.levels ? way.levels.slice(0, k + 1).reverse() : undefined
        const lineB = way.line.slice(k)
        const levelsB = way.levels ? way.levels.slice(k) : undefined
        const aOk = lineA.length >= 2 && lengthOf(lineA) >= 1 && entersGround(lineA, half)
        const bOk = lineB.length >= 2 && lengthOf(lineB) >= 1 && entersGround(lineB, half)
        if (aOk && bOk && out.length + (list.length - out.length) < MAX_WAYS) {
          way.line = lineA
          if (levelsA) way.levels = levelsA
          if (atEdge(lineA[0]!)) way.through = true
          else delete way.through
          out.push(way)
          const { name, id } = makeUniqueWayName(way.name, usedIds, garden, out.length)
          const second: Streets['ways'][number] = {
            ...way,
            id,
            name,
            line: lineB,
            ...(levelsB ? { levels: levelsB } : {}),
          }
          if (atEdge(lineB[0]!)) second.through = true
          else delete second.through
          out.push(second)
          continue
        }
        const pickA = aOk && (!bOk || lengthOf(lineA) >= lengthOf(lineB))
        if (pickA || bOk) {
          way.line = pickA ? lineA : lineB
          if (way.levels) way.levels = pickA ? levelsA! : levelsB!
          if (atEdge(way.line[0]!)) way.through = true
          else delete way.through
        }
      }
      out.push(way)
    }
    return out
  }

  active = reanchorWays(active)

  // Fixed-point prune: removing an unanchored way can unanchor or disconnect surviving ways.
  let validWays = [...active]
  let pruned = true
  while (pruned && validWays.length) {
    pruned = false
    validWays = reanchorWays(validWays)
    const anchored = validWays.filter((way) =>
      way.through ? atEdge(way.line[0]!) && entersGround(way.line, half) : touchesAny(validWays, way, way.line[0]!),
    )
    if (anchored.length < validWays.length) {
      validWays = anchored
      pruned = true
      continue
    }
    const disconnected = findDisconnected(validWays)
    if (disconnected.length > 0) {
      const drop = new Set(disconnected.map((w) => w.id))
      validWays = validWays.filter((w) => !drop.has(w.id))
      pruned = true
    }
  }
  if (validWays.length < active.length) {
    warnings.push(`Dropped ${active.length - validWays.length} road segment(s) with unanchored or disconnected routes`)
  }

  // Never reinstate an invalid way: synthesize a valid through-street if all ways were unanchored.
  let finalWays: Streets['ways']
  if (validWays.length) {
    finalWays = validWays
  } else {
    const { name, id } = makeUniqueWayName('Main Street', usedIds, garden, candidates.length)
    const fallbackLine: P2[] = [
      [roundMm(-half - 2), fallbackY],
      [roundMm(square[0]![0]), fallbackY],
      [roundMm(half + 2), fallbackY],
    ]
    const fallbackWay: Streets['ways'][number] = {
      id,
      name,
      line: fallbackLine,
      wide: 6,
      is: 'street',
      through: true,
    }
    if (wantLevels) {
      fallbackWay.levels = elevationAt
        ? clampWayLevels(
            fallbackLine,
            fallbackLine.map(([x, y]) => elevationAt(x, y)),
            false,
          )
        : [0, 0, 0]
    }
    finalWays = [fallbackWay]
    warnings.push('No valid anchored roads remained; synthesized a default street')
  }

  // Harmonize shared junction levels when elevation profiles are active.
  let flattened = false
  if (wantLevels) {
    const junctionZ = new Map<string, number>()
    for (const way of finalWays) {
      if (!way.levels) way.levels = way.line.map(() => 0)
      for (let i = 0; i < way.line.length; i++) {
        const key = `${roundMm(way.line[i]![0])},${roundMm(way.line[i]![1])}`
        const existing = junctionZ.get(key)
        if (existing === undefined) junctionZ.set(key, way.levels[i]!)
        else way.levels[i] = existing
      }
      way.levels = clampWayLevels(way.line, way.levels, way.is === 'stairs')
    }
    const check = new Map<string, number>()
    let invalidGrades = false
    for (const way of finalWays) {
      for (let i = 0; i < way.line.length; i++) {
        const key = `${roundMm(way.line[i]![0])},${roundMm(way.line[i]![1])}`
        const prev = check.get(key)
        if (prev !== undefined && Math.abs(prev - way.levels![i]!) > 0.001) invalidGrades = true
        check.set(key, way.levels![i]!)
        if (i > 0) {
          const rise = Math.abs(way.levels![i]! - way.levels![i - 1]!)
          const segLen = dist(way.line[i - 1]!, way.line[i]!)
          const run = way.is === 'stairs' ? flight(segLen, rise).run : segLen
          if (rise > run * (way.is === 'stairs' ? 0.65 : 0.12) + 0.001) invalidGrades = true
        }
      }
    }
    if (invalidGrades) {
      const hasStairs = finalWays.some((way) => way.is === 'stairs')
      for (const way of finalWays) {
        if (hasStairs) way.levels = way.line.map(() => 0)
        else delete way.levels
      }
      flattened = true
      warnings.push('Flattened street elevations where steep real-world grades conflicted at junctions')
    }
  }

  return { ways: finalWays, flattened }
}

/** Shift a house's local coordinates into plot-space (x from 0..2*hw, y from 0 at front) when a front yard extends the plot. */
function houseInPlot(house: House, shiftX: number, shiftY: number): House {
  const move = ([x, y]: P2): P2 => [roundCm(x + shiftX), roundCm(y + shiftY)]
  return {
    ...house,
    scene: {
      ...house.scene,
      plot: [
        roundCm(house.scene.plot[0] + shiftX),
        roundCm(house.scene.plot[1] + shiftY),
        roundCm(house.scene.plot[2] + shiftX),
        roundCm(house.scene.plot[3] + shiftY),
      ],
      zones: house.scene.zones.map((z) => ({
        ...z,
        outline: z.outline.map(move),
      })),
    },
    floors: house.floors.map((f) => ({
      ...f,
      walls: f.walls.map((w) => ({ ...w, from: move(w.from), to: move(w.to) })),
      rooms: f.rooms.map((r) => ({ ...r, outline: r.outline.map(move) })),
    })),
    roofs: house.roofs.map((r) => ({
      ...r,
      rect: [
        roundCm(r.rect[0] + shiftX),
        roundCm(r.rect[1] + shiftY),
        roundCm(r.rect[2] + shiftX),
        roundCm(r.rect[3] + shiftY),
      ],
      items: r.items.map((item) => ({
        ...item,
        position: move(item.position),
      })),
    })),
    objects: house.objects.map((o) => ({
      ...o,
      position: move(o.position),
    })),
  }
}

interface UnplacedBuilding {
  name?: string
  area: number
  reason: DropReason
}

const REASON_ORDER: readonly DropReason[] = [
  'on a street or square',
  'on a railway',
  'beyond the edge',
  'no street beside it',
  'overlaps another',
  'could not be built',
  'house limit',
]

function formatUnplacedWarning(unplaced: readonly UnplacedBuilding[]): string {
  const n = unplaced.length
  const word = n === 1 ? 'building' : 'buildings'
  const counts = new Map<DropReason, number>()
  for (const item of unplaced) counts.set(item.reason, (counts.get(item.reason) ?? 0) + 1)
  const summary = REASON_ORDER.filter((r) => counts.has(r))
    .sort((a, b) => counts.get(b)! - counts.get(a)!)
    .map((r) => (counts.size === 1 ? r : `${counts.get(r)} ${r}`))
    .join(', ')
  const named = unplaced
    .filter((u): u is UnplacedBuilding & { name: string } => Boolean(u.name))
    .sort((a, b) => b.area - a.area || a.name.localeCompare(b.name))
  const maxShown = 5
  if (!named.length) return `Did not place ${n} ${word} (${summary})`
  const shown = named.slice(0, maxShown)
  const list = shown.map((u) => `${u.name} (${u.reason})`).join(', ')
  if (shown.length === n) return `Did not place ${n} ${word}: ${list}`
  return `Did not place ${n} ${word} (${summary}), including ${list}`
}

/** Find a valid way or open square/yard anchor for a building box, optionally extending a front yard toward it. */
function attachPlotToStreet(
  imported: ImportedHouse,
  ways: Streets['ways'],
  open: Streets['open'],
  halfSize: number,
  graded: boolean,
  isFootprintClear: (
    box: { at: P2; rotation: number; half: P2; height?: number },
    worldPolys: readonly (readonly P2[])[],
  ) => boolean,
  isRectClear: (box: { at: P2; rotation: number; half: P2; height?: number }) => boolean,
  isFootprintClearNoRails: (
    box: { at: P2; rotation: number; half: P2; height?: number },
    worldPolys: readonly (readonly P2[])[],
  ) => boolean,
  isRectClearNoRails: (box: { at: P2; rotation: number; half: P2; height?: number }) => boolean,
  existingPlots: Plot[],
):
  | {
      ok: true
      box: { at: P2; rotation: number; half: P2 }
      wayId?: string
      frontYard: number
    }
  | { ok: false; reason: DropReason } {
  const openCandidates: { id?: string; line: P2[]; maxDist: number; isOpen: boolean }[] = open.flatMap((o, idx) =>
    o.is === 'square' || o.is === 'yard'
      ? [{ id: idx === 0 ? undefined : o.id, line: [...o.outline, o.outline[0]!], maxDist: 3.8, isOpen: true }]
      : [],
  )

  const candidates: { id?: string; line: P2[]; maxDist: number; isOpen: boolean }[] = [
    ...ways
      .filter((w) => w.is !== 'footpath' && w.is !== 'stairs')
      .map((w) => ({ id: w.id, line: w.line, maxDist: w.wide / 2 + 3.8, isOpen: false })),
    ...openCandidates,
  ]

  const baseBox = {
    at: imported.at,
    rotation: imported.rotation,
    half: imported.half,
  }
  const inBounds = (box: { at: P2; rotation: number; half: P2 }) =>
    corners(box).every((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < halfSize - 1)
  const isEnvelopeClear = (box: { at: P2; rotation: number; half: P2 }, frontYard: number) => {
    const placed = houseInPlot(imported.house, box.half[0], box.half[1] + frontYard / 2)
    return plotClearance({ ...box, height: imported.height }, placed, {
      graded,
      isRectClear,
      isFootprintClear,
    }).clear
  }
  const inBoundsAndClear = (box: { at: P2; rotation: number; half: P2 }, frontYard: number) =>
    inBounds(box) && isEnvelopeClear(box, frontYard)
  const fits = (box: { at: P2; rotation: number; half: P2 }, frontYard: number) =>
    inBoundsAndClear(box, frontYard) && !existingPlots.some((other) => meet(box, other))
  // When a wall-to-wall row house barely touches an adjacent placed plot, trim 0.12 m off its plot box
  // while `inPlot: true` still positions the house at its exact world centroid.
  const tryInset = (box: { at: P2; rotation: number; half: P2 }, frontYard: number) => {
    if (fits(box, frontYard)) return box
    if (!inBoundsAndClear(box, frontYard) || box.half[0] <= 1.0 || box.half[1] <= 1.0) return undefined
    const inset = {
      at: box.at,
      rotation: box.rotation,
      half: [roundCm(box.half[0] - 0.12), roundCm(box.half[1] - 0.12)] as P2,
    }
    return fits(inset, frontYard) ? inset : undefined
  }

  // First try placing the plot snugly around the building footprint.
  const snugBox = tryInset(baseBox, 0)
  if (snugBox) {
    const front = onPlan(snugBox, [0, -snugBox.half[1]])
    let best: { id?: string; dist: number } | undefined
    for (const cand of candidates) {
      const near = nearestOn(cand.line, front).far
      const mid = nearestOn(cand.line, snugBox.at).far
      if (near <= cand.maxDist && mid > near + 0.05 && (!best || near < best.dist)) {
        best = { id: cand.id, dist: near }
      }
    }
    if (best) return { ok: true, box: snugBox, wayId: best.id, frontYard: 0 }
  }

  // If set back from the nearest road or plaza, extend the plot forward while keeping the house in place via `inPlot`.
  const front0 = onPlan(baseBox, [0, -baseBox.half[1]])
  const isLargeLandmark = Math.max(baseBox.half[0], baseBox.half[1]) >= 15
  const targets: { id?: string; line: P2[]; need: number; maxDist: number }[] = []
  for (const cand of candidates) {
    const near = nearestOn(cand.line, front0).far
    const mid = nearestOn(cand.line, baseBox.at).far
    if (mid <= near + 0.05) continue
    const need = near - (cand.maxDist - 0.3)
    const maxYard = cand.isOpen || isLargeLandmark ? 22 : 14
    if (need > 0 && need <= maxYard) {
      targets.push({ id: cand.id, line: cand.line, need, maxDist: cand.maxDist })
    }
  }
  targets.sort((a, b) => a.need - b.need)

  for (const target of targets) {
    const extra = Math.round(target.need * 50) / 50
    const extended = {
      at: onPlan(baseBox, [0, -extra / 2]).map(roundCm) as P2,
      rotation: baseBox.rotation,
      half: [baseBox.half[0], roundCm(baseBox.half[1] + extra / 2)] as P2,
    }
    const fitExtended = tryInset(extended, extra)
    if (!fitExtended) continue
    const extFront = onPlan(fitExtended, [0, -fitExtended.half[1]])
    const near = nearestOn(target.line, extFront).far
    const mid = nearestOn(target.line, fitExtended.at).far
    if (near <= target.maxDist && mid > near + 0.05) {
      return { ok: true, box: fitExtended, wayId: target.id, frontYard: extra }
    }
  }
  if (!inBounds(baseBox)) return { ok: false, reason: 'beyond the edge' }
  if (!isEnvelopeClear(baseBox, 0)) {
    const placed0 = houseInPlot(imported.house, baseBox.half[0], baseBox.half[1])
    const clearNoRails = plotClearance({ ...baseBox, height: imported.height }, placed0, {
      graded,
      isRectClear: isRectClearNoRails,
      isFootprintClear: isFootprintClearNoRails,
    }).clear
    return { ok: false, reason: clearNoRails ? 'on a railway' : 'on a street or square' }
  }
  if (!snugBox) return { ok: false, reason: 'overlaps another' }
  return { ok: false, reason: 'no street beside it' }
}

/** Perimeter-length-weighted mean elevation under a building outline, invariant to uneven vertex density. */
function sampleFootprintElevation(
  footprint: readonly P2[],
  elevationAt: (east: number, north: number) => number,
): number | undefined {
  if (!footprint.length) return undefined
  let sum = 0
  let totalWeight = 0
  for (let i = 0; i < footprint.length; i++) {
    const a = footprint[i]!
    const b = footprint[(i + 1) % footprint.length]!
    const len = dist(a, b)
    if (len < 1e-4) continue
    const steps = Math.max(1, Math.ceil(len / 10))
    const stepW = len / steps
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps
      const z = elevationAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
      if (Number.isFinite(z)) {
        sum += z * stepW
        totalWeight += stepW
      }
    }
  }
  if (totalWeight > 0) return roundCm(sum / totalWeight)
  let vSum = 0
  let vCount = 0
  for (const [x, y] of footprint) {
    const z = elevationAt(x, y)
    if (Number.isFinite(z)) {
      vSum += z
      vCount++
    }
  }
  return vCount > 0 ? roundCm(vSum / vCount) : undefined
}

/** Check whether a polyline enters or intersects a polygon (used to detect elevated roads crossing a canal). */
function polylineMeetsPolygon(line: readonly P2[], poly: readonly P2[]): boolean {
  for (const p of line) if (pointInPolygon(p, poly as P2[])) return true
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    for (let j = 0; j < poly.length; j++) {
      if (crossOf(a, b, poly[j]!, poly[(j + 1) % poly.length]!)) return true
    }
  }
  return false
}

/** Compute a common vertical offset so relative road/rail levels and building grounds stay inside formhouse's [0, 60] / [-2, 60] limits whenever one exists. */
function verticalOffsetFor(
  scene: GeoScene,
  buildingGrounds: readonly (number | undefined)[],
  elevationAt: ((east: number, north: number) => number) | undefined,
  wayClipRect: Rect,
  half: number,
  fallbackLine: readonly P2[],
): number {
  let minRoadZ = Infinity
  let maxRoadZ = -Infinity
  const wantLevels = scene.ways.some((w) => w.levels?.length || w.is === 'stairs') || Boolean(elevationAt)
  let hasWayInGround = false
  if (wantLevels) {
    for (const w of scene.ways) {
      const rawLevels =
        w.levels && w.levels.length === w.line.length
          ? w.levels
          : elevationAt
            ? w.line.map(([x, y]) => elevationAt(x, y))
            : undefined
      for (const run of clipPolyline(w.line, wayClipRect, rawLevels)) {
        if (run.line.length < 2 || !entersGround(run.line, half)) continue
        hasWayInGround = true
        for (const z of run.levels ?? []) {
          if (!Number.isFinite(z)) continue
          if (z < minRoadZ) minRoadZ = z
          if (z > maxRoadZ) maxRoadZ = z
        }
      }
    }
    if (!hasWayInGround && elevationAt) {
      for (const [x, y] of fallbackLine) {
        const z = elevationAt(x, y)
        if (!Number.isFinite(z)) continue
        if (z < minRoadZ) minRoadZ = z
        if (z > maxRoadZ) maxRoadZ = z
      }
    }
  }
  for (const r of scene.railways ?? []) {
    if (!r.levels || r.levels.length !== r.line.length) continue
    for (const run of clipPolyline(r.line, wayClipRect, r.levels)) {
      for (const z of run.levels ?? []) {
        if (!Number.isFinite(z)) continue
        if (z < minRoadZ) minRoadZ = z
        if (z > maxRoadZ) maxRoadZ = z
      }
    }
  }

  let minBldgZ = Infinity
  let maxBldgZ = -Infinity
  for (const z of buildingGrounds) {
    if (z === undefined || !Number.isFinite(z)) continue
    if (z < minBldgZ) minBldgZ = z
    if (z > maxBldgZ) maxBldgZ = z
  }

  const hasRoad = Number.isFinite(minRoadZ)
  const hasBldg = Number.isFinite(minBldgZ)
  if (!hasRoad && !hasBldg) return 0

  // Solve 0 <= roadZ - off <= 60 and -2 <= bldgZ - off <= 60 simultaneously: off in [lo, hi].
  const lo = Math.max(hasRoad ? maxRoadZ - 60 : -Infinity, hasBldg ? maxBldgZ - 60 : -Infinity)
  const hi = Math.min(hasRoad ? minRoadZ : Infinity, hasBldg ? minBldgZ + 2 : Infinity)
  if (lo <= 0 && 0 <= hi) return 0
  const minAll = Math.min(minRoadZ, minBldgZ)
  if (lo <= hi) return roundCm(clamp(minAll, lo, hi))
  return roundCm(hi)
}

/** Normalize an angle in degrees to [0, 360) rounded to 0.01 deg. */
function normalizeDegrees(deg: number): number {
  const norm = roundCm(((deg % 360) + 360) % 360)
  return norm >= 360 ? 0 : norm + 0
}

/** Rotation in degrees so a piece's front (-y at rotation 0, pointing in (sin R, -cos R)) faces along (dx, dy). */
function facingAngle(dx: number, dy: number): number {
  return normalizeDegrees((Math.atan2(dx, -dy) * 180) / Math.PI)
}

/** Unit perpendicular side normal of the polyline segment closest to `pt`. */
function segmentNormal(line: readonly P2[], pt: P2): P2 {
  let bestD = Infinity
  let bestNormal: P2 = [0, 1]
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const segD = nearestOn([a, b], pt).far
    if (segD < bestD) {
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const len = Math.sqrt(dx * dx + dy * dy)
      if (len > 1e-6) {
        bestD = segD
        bestNormal = [-dy / len, dx / len]
      }
    }
  }
  return bestNormal
}

interface PoiPieceSpec {
  from: 'busstop' | 'fountain' | 'bench' | 'mailbox' | 'hydrant' | 'newsstand'
  setback?: number
  half: P2
  priority: number
  options?: Record<string, number | string | boolean>
}

function poiPieceSpec(poi: GeoPoi): PoiPieceSpec | undefined {
  switch (poi.kind) {
    case 'bus_stop': {
      const unsheltered = poi.shelter === false
      const options = unsheltered ? { shelter: 'none' } : undefined
      return {
        from: 'busstop',
        setback: unsheltered ? 0.75 : 1.15,
        half: thingHalf('busstop', options),
        priority: 0,
        ...(options ? { options } : {}),
      }
    }
    case 'tram_stop': {
      const unsheltered = poi.shelter === false
      const options: Record<string, number | string | boolean> = {
        accent: '#2f6f8f',
        mode: 'tram',
        ...(unsheltered ? { shelter: 'none' } : {}),
      }
      return {
        from: 'busstop',
        setback: unsheltered ? 0.75 : 1.15,
        half: thingHalf('busstop', options),
        priority: 0,
        options,
      }
    }
    case 'fountain':
      return { from: 'fountain', half: thingHalf('fountain'), priority: 1 }
    case 'newsstand':
      return {
        from: 'newsstand',
        setback: 1.45,
        half: thingHalf('newsstand'),
        priority: 2,
      }
    case 'mailbox':
      return {
        from: 'mailbox',
        setback: 0.78,
        half: thingHalf('mailbox'),
        priority: 3,
      }
    case 'hydrant':
      return {
        from: 'hydrant',
        setback: 0.7,
        half: thingHalf('hydrant'),
        priority: 3,
      }
    case 'bench':
      return { from: 'bench', half: thingHalf('bench'), priority: 4 }
    default:
      return undefined
  }
}

/** Collect candidate `green` landmark sites near `train_station` POIs so `landmark: 'station'` builds a 3D railway station when space allows. */
function stationSiteCandidates(
  pois: readonly GeoPoi[],
  ways: Streets['ways'],
  plots: readonly Plot[],
  half: number,
  isClear: (box: { at: P2; rotation: number; half: P2 }) => boolean,
): { at: P2; rotation: number; half: P2 }[] {
  const stationPois = pois
    .filter((p) => p.kind === 'train_station' && Number.isFinite(p.at[0]) && Number.isFinite(p.at[1]))
    .sort((a, b) => dist([0, 0], a.at) - dist([0, 0], b.at))
  if (!stationPois.length) return []

  const drivable = ways.filter((w) => isDrivableKind(w.is))
  const roadPool = drivable.length ? drivable : ways.filter((w) => w.is !== 'stairs')
  if (!roadPool.length) return []

  const siteHalf: P2 = [9, 6]
  const fits = (box: { at: P2; rotation: number; half: P2 }): boolean =>
    corners(box).every((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < half - 1) &&
    isClear(box) &&
    !plots.some((p) => meet(box, p, 0.55))

  const out: { at: P2; rotation: number; half: P2 }[] = []
  for (const poi of stationPois) {
    let bestWay: Streets['ways'][number] | undefined
    let bestNear: { at: P2; far: number } | undefined
    for (const way of roadPool) {
      const near = nearestOn(way.line, poi.at)
      if (!bestNear || near.far < bestNear.far) {
        bestNear = near
        bestWay = way
      }
    }
    if (!bestWay || !bestNear) continue

    const vx = poi.at[0] - bestNear.at[0]
    const vy = poi.at[1] - bestNear.at[1]
    const d = Math.sqrt(vx * vx + vy * vy)
    const [nx, ny] = d > 1e-3 ? [vx / d, vy / d] : segmentNormal(bestWay.line, bestNear.at)
    const rot = poi.rotation !== undefined ? normalizeDegrees(poi.rotation) : facingAngle(-nx, -ny)

    const candidates: { at: P2; rotation: number }[] = [{ at: [roundCm(poi.at[0]), roundCm(poi.at[1])], rotation: rot }]
    const minCenterOff = bestWay.wide / 2 + siteHalf[1] + 1.2
    if (d < minCenterOff) {
      candidates.push({
        at: [roundCm(bestNear.at[0] + nx * minCenterOff), roundCm(bestNear.at[1] + ny * minCenterOff)],
        rotation: rot,
      })
      if (d <= 1e-3) {
        candidates.push({
          at: [roundCm(bestNear.at[0] - nx * minCenterOff), roundCm(bestNear.at[1] - ny * minCenterOff)],
          rotation: poi.rotation !== undefined ? normalizeDegrees(poi.rotation) : facingAngle(nx, ny),
        })
      }
    }

    for (const cand of candidates) {
      const box = { at: cand.at, rotation: cand.rotation, half: siteHalf }
      if (fits(box)) out.push(box)
    }
  }
  return out
}

/** Allocate a unique ID for an explicit thing that cannot collide with reserved procedural outside IDs. */
function makeUniqueThingId(
  raw: string,
  usedIds: Set<string>,
  fallback: string,
  ways: Streets['ways'],
  garden: boolean,
): string {
  const base = slugId(raw, fallback).slice(0, 52)
  const safeBase =
    isThingId(base, ways, garden) || /^square(-\d+)?$/.test(base) || /^block-\d+-\d+/.test(base)
      ? `poi-${base}`.slice(0, 52)
      : base
  let id = safeBase
  for (let n = 2; usedIds.has(id) || isThingId(id, ways, garden); n++) {
    id = `${safeBase}-${n}`
  }
  usedIds.add(id)
  return id
}

/** Translate real-world POIs (transit stops, fountains, street furniture) into explicit coordinate-placed `PlacedThing`s. */
function placePoiThings(
  pois: readonly GeoPoi[],
  ways: Streets['ways'],
  open: Streets['open'],
  plots: readonly Plot[],
  canals: NonNullable<Streets['canals']>,
  half: number,
  usedIds: Set<string>,
  garden: boolean,
  sites: NonNullable<Streets['sites']> = [],
): PlacedThing[] {
  if (!pois.length) return []

  const drivable = ways.filter((w) => isDrivableKind(w.is))
  const roadPool = drivable.length ? drivable : ways
  const canalBanks = canals.map((c) => {
    const poly = banksOf(c)
    return { poly, ring: [...poly, poly[0]!] as P2[] }
  })
  const openCentroids = open.map((o) => {
    const n = o.outline.length || 1
    const cx = o.outline.reduce((s, p) => s + p[0], 0) / n
    const cy = o.outline.reduce((s, p) => s + p[1], 0) / n
    return { outline: o.outline, center: [cx, cy] as P2 }
  })

  const ranked = pois
    .map((poi) => ({ poi, spec: poiPieceSpec(poi) }))
    .filter(
      (entry): entry is { poi: GeoPoi; spec: PoiPieceSpec } =>
        Boolean(entry.spec) && Number.isFinite(entry.poi.at[0]) && Number.isFinite(entry.poi.at[1]),
    )
    .sort((a, b) => a.spec.priority - b.spec.priority || dist([0, 0], a.poi.at) - dist([0, 0], b.poi.at))

  const placed: {
    thing: PlacedThing
    box: { at: P2; rotation: number; half: P2 }
  }[] = []

  const isSpotClear = (at: P2, rotation: number, spec: PoiPieceSpec): boolean => {
    const thingBox = { at, rotation, half: spec.half }
    const boxCorners = corners(thingBox)
    if (!boxCorners.every((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < half - 0.5)) return false
    const samplePts: P2[] = [
      at,
      ...boxCorners,
      onPlan(thingBox, [spec.half[0], 0]),
      onPlan(thingBox, [-spec.half[0], 0]),
      onPlan(thingBox, [0, spec.half[1]]),
      onPlan(thingBox, [0, -spec.half[1]]),
    ]
    for (const w of ways) {
      if (samplePts.some((p) => nearestOn(w.line, p).far < w.wide / 2 + 0.05)) return false
    }
    if (plots.some((plot) => meet(thingBox, plot, 0.1))) return false
    if (sites.some((site) => meet(thingBox, site, 0.1))) return false
    for (const bank of canalBanks) {
      if (samplePts.some((p) => pointInPolygon(p, bank.poly) || nearestOn(bank.ring, p).far < 0.25)) {
        return false
      }
    }
    for (const prev of placed) {
      if (meet(thingBox, prev.box, 0.35)) return false
    }
    return true
  }

  for (const { poi, spec } of ranked) {
    if (placed.length >= MAX_THINGS) break

    let bestWay: Streets['ways'][number] | undefined
    let bestNear: { at: P2; far: number } | undefined
    for (const way of roadPool) {
      const near = nearestOn(way.line, poi.at)
      if (near.far <= 18 && (!bestNear || near.far < bestNear.far)) {
        bestNear = near
        bestWay = way
      }
    }

    const candidates: { at: P2; rotation: number }[] = []
    if (spec.setback !== undefined && bestWay && bestNear) {
      const vx = poi.at[0] - bestNear.at[0]
      const vy = poi.at[1] - bestNear.at[1]
      const d = Math.sqrt(vx * vx + vy * vy)
      const onCenterline = d < 1e-3
      const [nx, ny] = onCenterline ? segmentNormal(bestWay.line, bestNear.at) : [vx / d, vy / d]
      const computeOff = (rot: number): number => {
        if (poi.rotation === undefined) return bestWay!.wide / 2 + spec.setback!
        // When an explicit rotation turns the piece relative to the road normal, push it back enough to clear the curb.
        const probe = { at: [0, 0] as P2, rotation: rot, half: spec.half }
        const maxProj = Math.max(...corners(probe).map((c) => Math.abs(c[0] * nx + c[1] * ny)))
        return bestWay!.wide / 2 + Math.max(spec.setback!, maxProj + 0.35)
      }
      const rot = poi.rotation !== undefined ? normalizeDegrees(poi.rotation) : facingAngle(-nx, -ny)
      const off = computeOff(rot)
      const snapped: P2 = [roundCm(bestNear.at[0] + nx * off), roundCm(bestNear.at[1] + ny * off)]
      candidates.push({ at: snapped, rotation: rot })
      if (onCenterline) {
        const oppRot = poi.rotation !== undefined ? normalizeDegrees(poi.rotation) : facingAngle(nx, ny)
        const oppOff = computeOff(oppRot)
        const opp: P2 = [roundCm(bestNear.at[0] - nx * oppOff), roundCm(bestNear.at[1] - ny * oppOff)]
        candidates.push({ at: opp, rotation: oppRot })
      }
    } else {
      const at: P2 = [roundCm(poi.at[0]), roundCm(poi.at[1])]
      let rot = 0
      if (poi.rotation !== undefined) {
        rot = normalizeDegrees(poi.rotation)
      } else if (spec.from === 'bench' && bestNear && dist(at, bestNear.at) > 1e-3) {
        rot = facingAngle(bestNear.at[0] - at[0], bestNear.at[1] - at[1])
      } else if (spec.from === 'bench') {
        const hostOpen = openCentroids.find((o) => pointInPolygon(at, o.outline))
        if (hostOpen && dist(at, hostOpen.center) > 0.5) {
          rot = facingAngle(hostOpen.center[0] - at[0], hostOpen.center[1] - at[1])
        }
      }
      candidates.push({ at, rotation: rot })
    }

    const chosen = candidates.find((c) => isSpotClear(c.at, c.rotation, spec))
    if (!chosen) continue

    const id = makeUniqueThingId(poi.id || poi.name || spec.from, usedIds, `poi-${spec.from}`, ways, garden)
    const label = poi.name?.trim().slice(0, 60).trim()
    const thing: PlacedThing = {
      id,
      from: spec.from,
      at: chosen.at,
      rotation: chosen.rotation,
      ...(label ? { name: label } : {}),
      ...(spec.options && Object.keys(spec.options).length ? { options: spec.options } : {}),
    }
    placed.push({
      thing,
      box: { at: chosen.at, rotation: chosen.rotation, half: spec.half },
    })
  }

  return placed.map((entry) => entry.thing)
}

const SPECIES_PATTERNS: readonly [RegExp, Species][] = [
  [/\b(acer|maple|ahorn|érable|liquidambar)\b/, 'maple'],
  [/\b(betula|birch|birke|bouleau)\b/, 'birch'],
  [/\b(populus|poplar|pappel|aspen|peuplier)\b/, 'poplar'],
  [/\b(salix|willow|weide|saule)\b/, 'willow'],
  [/\b(prunus|cherry|kirsche|malus|apple|pyrus|pear|magnolia|blossom|sakura|crataegus)\b/, 'cherry'],
  [/\b(olea|olive|olivenbaum)\b/, 'olive'],
  [/\b(pinus|pine|kiefer|pinie|stone-pine)\b/, 'stone-pine'],
  [/\b(cupressus|cypress|zypresse|thuja|chamaecyparis|taxus|yew|juniperus)\b/, 'cypress'],
  [/\b(larix|larch|lärche)\b/, 'larch'],
  [/\b(picea|spruce|fichte|abies|fir|tanne|pseudotsuga|douglas|cedrus|cedar|needleleaved|conifer)\b/, 'spruce'],
  [/\b(phoenix|washingtonia|trachycarpus|cocos|arecaceae|palm|palme)\b/, 'palm'],
  [/\b(acacia|robinia|gleditsia|mimosa|akazie)\b/, 'acacia'],
  [/\b(adansonia|baobab)\b/, 'baobab'],
  [/\b(bambusa|phyllostachys|bamboo|bambus)\b/, 'bamboo'],
  [/\b(carnegiea|saguaro|cactus)\b/, 'saguaro'],
  [
    /\b(quercus|oak|eiche|chêne|fagus|beech|buche|tilia|linden|lime|linde|platanus|plane|platane|aesculus|chestnut|kastanie|ulmus|elm|ulme|fraxinus|ash|esche|carpinus|hornbeam|hainbuche|alnus|alder|erle|juglans|walnut|broadleaved)\b/,
    'oak',
  ],
]

/** Map an OSM species, genus, or leaf_type tag to a valid formhouse tree species. */
function mapOsmTreeSpecies(raw?: string): Species | undefined {
  if (!raw) return undefined
  const s = raw.trim().toLowerCase()
  if (!s) return undefined
  if (isSpecies(s)) return s
  for (const [pattern, species] of SPECIES_PATTERNS) {
    if (pattern.test(s)) return species
  }
  return undefined
}

/** Allocate a unique ID for a rail track that cannot collide with reserved outside or plot IDs. */
function makeUniqueRailId(raw: string, usedIds: Set<string>, ways: Streets['ways'], garden: boolean): string {
  const base = slugId(raw, 'rail').slice(0, 52)
  const isReserved = (id: string) =>
    isThingId(id, ways, garden) ||
    /^square(-\d+)?$/.test(id) ||
    /^block-\d+-\d+/.test(id) ||
    ways.some((w) => id.startsWith(`${w.id}-`) && /^[lr]\d+$/.test(id.slice(w.id.length + 1)))
  const safeBase = isReserved(base) ? `rail-${base}`.slice(0, 52) : base
  let id = safeBase
  for (let n = 2; usedIds.has(id) || isReserved(id); n++) {
    id = `${safeBase}-${n}`
  }
  usedIds.add(id)
  return id
}

/** Clip, simplify, and validate real-world railways/trams into `layout.rails`. */
function prepareRails(
  rawRails: readonly GeoRailway[],
  clipRect: Rect,
  usedIds: Set<string>,
  ways: Streets['ways'],
  garden: boolean,
  warnings: string[],
): RailTrack[] {
  if (!rawRails.length) return []
  const rails: RailTrack[] = []
  let railPoints = 0
  let railLength = 0
  for (const raw of rawRails) {
    if (rails.length >= MAX_RAILS) break
    const rawLevels = raw.levels && raw.levels.length === raw.line.length ? raw.levels : undefined
    const runs = clipPolyline(raw.line, clipRect, rawLevels)
    for (const run of runs) {
      if (rails.length >= MAX_RAILS) break
      const simplified = simplifyPolyline(run.line, 0.4, run.levels, 0.15)
      const clampedAny = Boolean(simplified.levels?.some((z) => z < 0 || z > 60))
      const cleaned = dedupLine(simplified.line, simplified.levels)
      if (cleaned.line.length < 2 || cleaned.line.length > 120) continue
      const len = lengthOf(cleaned.line)
      if (len < 2) continue
      if (railPoints + cleaned.line.length > MAX_RAIL_POINTS || railLength + len > MAX_RAIL_LENGTH) continue
      const id = makeUniqueRailId(raw.id || raw.name || raw.kind || 'rail', usedIds, ways, garden)
      if (clampedAny) warnings.push(`Clamped out-of-range elevation levels on rail "${id}" to [0, 60] m`)
      const gauge =
        raw.gauge !== undefined && Number.isFinite(raw.gauge)
          ? roundMm(clamp(raw.gauge > 20 ? raw.gauge / 1000 : raw.gauge, 0.6, 2.0))
          : undefined
      rails.push({
        id,
        line: cleaned.line,
        kind: raw.kind,
        ...(gauge !== undefined ? { gauge } : {}),
        ...(raw.electrified !== undefined ? { electrified: raw.electrified } : {}),
        ...(raw.overhead !== undefined ? { overhead: raw.overhead } : {}),
        ...(cleaned.levels ? { levels: cleaned.levels } : {}),
      })
      railPoints += cleaned.line.length
      railLength += len
    }
  }
  return rails
}

/** Filter and convert real-world OSM tree nodes into explicit `layout.trees` clear of roads, plots, canals and things. */
function placeGeoTrees(
  rawTrees: readonly GeoTree[],
  ways: Streets['ways'],
  plots: readonly Plot[],
  sites: NonNullable<Streets['sites']>,
  canals: NonNullable<Streets['canals']>,
  things: readonly PlacedThing[],
  rails: readonly RailTrack[],
  half: number,
): PlacedTree[] {
  if (!rawTrees.length) return []
  const limit = half - 1.5
  const canalBanks = canals.map((c) => {
    const poly = banksOf(c)
    return { poly, ring: [...poly, poly[0]!] as P2[] }
  })
  const thingBoxes = things.map((t) => ({
    at: t.at,
    rotation: t.rotation,
    half: thingHalf(t.from, t.options),
  }))

  const ranked = rawTrees
    .filter(
      (t) =>
        Number.isFinite(t.at[0]) && Number.isFinite(t.at[1]) && Math.abs(t.at[0]) < limit && Math.abs(t.at[1]) < limit,
    )
    .sort((a, b) => dist([0, 0], a.at) - dist([0, 0], b.at))

  const placed: PlacedTree[] = []
  for (const tree of ranked) {
    if (placed.length >= MAX_TREES) break
    const at: P2 = [roundMm(tree.at[0]), roundMm(tree.at[1])]
    if (plots.some((p) => farFrom(p, at) < 0.8)) continue
    if (sites.some((s) => farFrom(s, at) < 0.8)) continue
    if (canalBanks.some((b) => pointInPolygon(at, b.poly) || nearestOn(b.ring, at).far < 0.5)) continue
    if (ways.some((w) => nearestOn(w.line, at).far < w.wide / 2 + 0.5)) continue
    if (thingBoxes.some((box) => farFrom(box, at) < 0.6)) continue
    if (rails.some((r) => nearestOn(r.line, at).far < (r.gauge ?? 1.435) / 2 + (r.kind === 'tram' ? 0.7 : 1.1)))
      continue
    if (placed.some((other) => dist(other.at, at) < 1.2)) continue

    const species = mapOsmTreeSpecies(tree.species)
    const naturalHeight = species ? HABITS[species].height : 9
    const size =
      tree.height !== undefined && Number.isFinite(tree.height) && tree.height > 0
        ? roundCm(clamp(tree.height / naturalHeight, 0.4, 2.0))
        : undefined
    placed.push({
      at,
      ...(size !== undefined ? { size } : {}),
      ...(species ? { species } : {}),
    })
  }
  return placed
}

/** Build a validated formhouse Scenery + ImportedHouse[] from any normalized GeoScene. */
export function buildGeoScenery(scene: GeoScene, options: ImportOptions = {}): GeoImportResult {
  const warnings = [...(scene.warnings ?? [])]
  const size = roundCm(clamp(options.size ?? 340, 100, LARGEST_SIZE))
  const half = size / 2
  const clipRect: Rect = [-half + 2, -half + 2, half - 2, half - 2]
  const garden = options.frontage === 'garden'

  // Pre-filter buildings lying well outside the scenery square so 1x1 km LoD2 tiles convert quickly.
  const keepBound = half + 15
  const inArea = (b: GeoScene['buildings'][number]) => {
    if (b.footprint.length < 3) return false
    const [w, s, e, n] = pointsBounds(b.footprint)
    return e >= -keepBound && w <= keepBound && n >= -keepBound && s <= keepBound
  }
  const touchesSquare = (b: GeoScene['buildings'][number]) => {
    if (b.footprint.length < 3) return false
    const [w, s, e, n] = pointsBounds(b.footprint)
    return e >= -half && w <= half && n >= -half && s <= half
  }
  const square: P2[] = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ]
  const active = scene.buildings.flatMap((b, i) => (options.includeOutsideHouses || inArea(b) ? [i] : []))
  const rawActiveBuildings = active.map((i) => scene.buildings[i]!)
  const allFootprints = rawActiveBuildings.map((b) => cleanPolygon(b.footprint, 0.25, 0.04))

  // Land elevation in the raw scene frame so rail viaduct checks (> 4 m above land) stay invariant to any vertical shift.
  const rawWayHill = scene.ways.some((w) => w.levels?.length === w.line.length)
    ? hillOf(
        scene.ways
          .filter((w) => w.levels?.length === w.line.length)
          .map((w, i) => ({
            id: w.id ?? `w-${i}`,
            name: w.name,
            line: w.line,
            wide: w.wide ?? 4,
            is: w.is ?? 'lane',
            levels: w.levels!,
          })),
        () => 0,
      )
    : undefined
  const rawLandAt = (p: P2): number => {
    if (options.elevationAt) {
      const z = options.elevationAt(p[0], p[1])
      if (Number.isFinite(z)) return z
    }
    return rawWayHill ? rawWayHill(p) : 0
  }

  // Precompute canal keepout banks and non-tram rail corridors so `prepareOpen` keeps `open[0]` off waterways and tracks.
  const preCanalKeepouts: P2[][] = []
  for (const raw of scene.canals ?? []) {
    for (const run of clipPolyline(raw.line, clipRect)) {
      const cleaned = dedupLine(simplifyPolyline(run.line, 0.5).line).line
      if (cleaned.length < 2 || cleaned.length > 70) continue
      const banks = banksOf({ id: '', line: cleaned, wide: roundCm(clamp(raw.wide, 2, 40) + 1.0) })
      if (isSimplePolygon(banks)) preCanalKeepouts.push(banks)
    }
  }
  const preRailCorridors: RailCorridor[] = []
  for (const raw of scene.railways ?? []) {
    if (raw.kind === 'tram') continue
    const rawLevels = raw.levels && raw.levels.length === raw.line.length ? raw.levels : undefined
    const gauge =
      raw.gauge !== undefined && Number.isFinite(raw.gauge)
        ? roundMm(clamp(raw.gauge > 20 ? raw.gauge / 1000 : raw.gauge, 0.6, 2.0))
        : 1.435
    const clearance = gauge / 2 + 1.2
    for (const run of clipPolyline(raw.line, clipRect, rawLevels)) {
      const simp = simplifyPolyline(run.line, 0.4, run.levels, 0.15)
      const cleaned = dedupLine(simp.line, simp.levels)
      for (let i = 1; i < cleaned.line.length; i++) {
        const a = cleaned.line[i - 1]!
        const b = cleaned.line[i]!
        if (cleaned.levels && cleaned.levels[i - 1]! - rawLandAt(a) > 4 && cleaned.levels[i]! - rawLandAt(b) > 4)
          continue
        preRailCorridors.push({
          a,
          b,
          clearance,
          bounds: [
            Math.min(a[0], b[0]) - clearance,
            Math.min(a[1], b[1]) - clearance,
            Math.max(a[0], b[0]) + clearance,
            Math.max(a[1], b[1]) + clearance,
          ],
        })
      }
    }
  }

  const usedIds = new Set<string>()
  const open = prepareOpen(
    scene.open,
    clipRect,
    usedIds,
    allFootprints,
    preCanalKeepouts,
    preRailCorridors,
    half,
    warnings,
  )

  // Sample ground elevations for buildings without explicit `ground` when `elevationAt` is provided,
  // and include buildings touching the square (plus any synthesized fallback street) in the common vertical shift.
  const rawBuildingGrounds = rawActiveBuildings.map((b) =>
    b.ground !== undefined && Number.isFinite(b.ground)
      ? b.ground
      : options.elevationAt
        ? sampleFootprintElevation(b.footprint, options.elevationAt)
        : undefined,
  )
  const squareBuildingGrounds = rawActiveBuildings.map((b, i) => (touchesSquare(b) ? rawBuildingGrounds[i] : undefined))
  const reach = Math.min(248, half + 4)
  const wayClipRect: Rect = [-reach, -reach, reach, reach]
  const squareOutline = open[0]!.outline
  const fallbackY = pointInPolygon([0, 0], squareOutline) ? 0 : roundMm(squareOutline[0]![1])
  const fallbackLine: P2[] = [
    [roundMm(-half - 2), fallbackY],
    [roundMm(squareOutline[0]![0]), fallbackY],
    [roundMm(half + 2), fallbackY],
  ]
  const zOffset = verticalOffsetFor(scene, squareBuildingGrounds, options.elevationAt, wayClipRect, half, fallbackLine)
  const shiftedWays =
    zOffset !== 0
      ? scene.ways.map((w) => (w.levels ? { ...w, levels: w.levels.map((z) => roundCm(z - zOffset)) } : w))
      : scene.ways
  const shiftedRailways =
    zOffset !== 0 && scene.railways
      ? scene.railways.map((r) => (r.levels ? { ...r, levels: r.levels.map((z) => roundCm(z - zOffset)) } : r))
      : scene.railways
  const shiftedElevationAt =
    options.elevationAt && zOffset !== 0
      ? (east: number, north: number) => roundCm(options.elevationAt!(east, north) - zOffset)
      : options.elevationAt

  const { ways, flattened: waysFlattened } = prepareWays(
    shiftedWays,
    open,
    size,
    usedIds,
    garden,
    shiftedElevationAt,
    allFootprints,
    warnings,
  )
  const activeBuildings = rawActiveBuildings.map((b, i) => {
    if (waysFlattened) return { ...b, ground: 0 }
    const rawZ = rawBuildingGrounds[i]
    return rawZ !== undefined ? { ...b, ground: roundCm(rawZ - zOffset) } : b
  })
  const resultOrigin =
    zOffset !== 0 && !waysFlattened
      ? {
          ...scene.origin,
          elevation: roundCm(scene.origin.elevation + zOffset),
        }
      : { ...scene.origin }

  // Filter canals cleanly so they stay simple, clear of open spaces, and never crossed by elevated roads (bridges must lie at z <= 0.1 m).
  const elevatedWays = ways.filter((w) => w.levels?.some((z) => z > 0.05))
  const canals: NonNullable<Streets['canals']> = []
  let canalPoints = 0
  for (const raw of scene.canals ?? []) {
    if (canals.length >= MAX_CANALS) break
    const runs = clipPolyline(raw.line, clipRect)
    for (const run of runs) {
      if (canals.length >= MAX_CANALS) break
      const simp = simplifyPolyline(run.line, 0.5).line
      const cleaned = dedupLine(simp).line
      if (cleaned.length < 2 || cleaned.length > 70 || canalPoints + cleaned.length > MAX_CANAL_POINTS) continue
      const id = makeUniqueId(raw.id ?? raw.name ?? 'canal', usedIds, 'canal')
      if (['sea', 'river', 'lake'].includes(id)) continue
      const candidate = {
        id,
        line: cleaned,
        wide: roundCm(clamp(raw.wide, 2, 40)),
      }
      const banks = banksOf(candidate)
      if (!isSimplePolygon(banks) || open.some((o) => polygonsOverlap(o.outline, banks))) continue
      if (elevatedWays.some((w) => polylineMeetsPolygon(w.line, banks))) {
        warnings.push(`Dropped canal "${id}" crossed by an elevated road (bridges require ground level <= 0.1 m)`)
        continue
      }
      canals.push(candidate)
      canalPoints += cleaned.length
    }
  }

  const drivableWays = ways.filter((w) => isDrivableKind(w.is))
  const openFronts: GeoWay[] = open
    .filter((o) => o.is === 'square' || o.is === 'yard')
    .map((o) => ({ name: o.id, line: [...o.outline, o.outline[0]!] }))
  const orientWays: GeoWay[] = [...(drivableWays.length ? drivableWays : ways), ...openFronts]

  // Only commit absorption once the merged shell actually succeeds; otherwise build host and candidates separately.
  const absorptionPlan = shellAbsorptionPlan(activeBuildings, options)
  const prebuiltShells = new Map<number, ImportedHouse>()
  const absorbed = new Map<number, number>()
  for (const [hostIdx, candIdxs] of absorptionPlan) {
    // Rebase absorbed parts only between source-provided grounds (e.g. LoD2), not relief grounds sampled above.
    const rawHost = waysFlattened ? { ...rawActiveBuildings[hostIdx]!, ground: 0 } : rawActiveBuildings[hostIdx]!
    const rawCands = candIdxs.map((c) =>
      waysFlattened ? { ...rawActiveBuildings[c]!, ground: 0 } : rawActiveBuildings[c]!,
    )
    const mergedRaw = mergeAbsorbedBuilding(rawHost, rawCands)
    const hostGround = activeBuildings[hostIdx]!.ground
    const mergedHost = hostGround !== undefined ? { ...mergedRaw, ground: hostGround } : mergedRaw
    const builtShell = buildGeoShell(mergedHost, { index: hostIdx, ways: orientWays, options })
    if (builtShell) {
      prebuiltShells.set(hostIdx, builtShell)
      for (const c of candIdxs) absorbed.set(c, hostIdx)
    }
  }
  const effectiveFootprints = allFootprints.map((fp, idx) => (absorbed.has(idx) ? [] : fp))

  const houses: ImportedHouse[] = []
  const converted = new Map<number, ImportedHouse>()
  const reasons = new Map<ImportedHouse, DropReason>()
  for (let i = 0; i < activeBuildings.length; i++) {
    if (absorbed.has(i)) continue
    const raw = activeBuildings[i]!
    const built =
      prebuiltShells.get(i) ??
      buildGeoHouse(raw, {
        index: i,
        allFootprints: effectiveFootprints,
        ways: orientWays,
        options,
      })
    if (!built) continue
    converted.set(i, built)
    houses.push(built)
  }

  // Pull back unanchored dead-end entrance spurs (e.g. OSM walkways/steps terminating at a building portal)
  // against actual built house footprints and roofs, without moving any connected junction or through road.
  if (houses.length > 0 && ways.length > 1) {
    const atEdge = (p: P2) => Math.max(Math.abs(p[0]), Math.abs(p[1])) >= half
    const touchesOther = (way: Streets['ways'][number], p: P2) =>
      ways.some((other) => other !== way && nearestOn(other.line, p).far < 0.002) ||
      open.some(
        ({ outline }) => pointInPolygon(p, outline) || nearestOn([...outline, outline[0]!], p).far <= way.wide / 2,
      )
    const housePolys: { ring: P2[]; bounds: Rect }[] = []
    for (const imported of houses) {
      const box = { at: imported.at, rotation: imported.rotation, half: imported.half }
      const placed = houseInPlot(imported.house, box.half[0], box.half[1])
      for (const poly of houseWorldEnvelope(box, placed).polys) {
        if (poly.length >= 3) housePolys.push({ ring: poly, bounds: pointsBounds(poly) })
      }
    }
    if (housePolys.length) {
      const keptWays: Streets['ways'] = []
      for (const way of ways) {
        const end = way.line.at(-1)!
        if (!atEdge(end) && !touchesOther(way, end) && way.line.length >= 2) {
          // Never trim past the last interior vertex that connects to another way or open space.
          let stopIdx = 0
          for (let k = way.line.length - 2; k >= 1; k--) {
            if (touchesOther(way, way.line[k]!)) {
              stopIdx = k
              break
            }
          }
          const res = trimDeadEndFromBuildings(way.line, way.levels, way.wide / 2 + 0.25, housePolys, stopIdx)
          if (res.line.length < 2 || lengthOf(res.line) < 1.5) continue
          way.line = res.line
          if (res.levels) way.levels = res.levels
        }
        keptWays.push(way)
      }
      if (keptWays.length) ways.splice(0, ways.length, ...keptWays)
    }
  }

  // When ways were flattened to 0, ground-level rails lose their levels too; elevated viaducts keep height above ground.
  const effectiveRailways = waysFlattened
    ? (scene.railways ?? []).map((r) => {
        if (!r.levels || r.levels.length !== r.line.length) return r
        const isViaduct = r.kind !== 'tram' && r.line.every((p, idx) => r.levels![idx]! - rawLandAt(p) > 4)
        if (!isViaduct) {
          const { levels: _, ...rest } = r
          return rest
        }
        return { ...r, levels: r.line.map((p, idx) => roundCm(r.levels![idx]! - rawLandAt(p))) }
      })
    : (shiftedRailways ?? [])
  const rails = prepareRails(effectiveRailways, clipRect, usedIds, ways, garden, warnings)

  // Place converted houses onto explicit non-overlapping scenery plots inside bounds.
  const maxHouses = clamp(options.maxHouses ?? MAX_SCENERY_HOUSES, 0, Math.min(MAX_SCENERY_HOUSES, MOST_CHANGES))
  const streetsForCheck: Streets = {
    open,
    ways,
    ...(canals.length ? { canals } : {}),
    ...(rails.length ? { rails } : {}),
    ...(options.frontage ? { frontage: options.frontage } : {}),
  }
  const streetsNoRails: Streets = { ...streetsForCheck, rails: [] }
  // Include buffered canal bank outlines so plots stay clear of canals by >= 1 m (matching `placedFaults`).
  const canalKeepouts = canals.map((c) => banksOf({ ...c, wide: c.wide + 2.4 }))
  const isClear = clearFootprintOf(streetsForCheck, canalKeepouts)
  const isSiteClear = clearOf(streetsForCheck, canalKeepouts)
  const isClearNoRails = clearFootprintOf(streetsNoRails, canalKeepouts)
  const isSiteClearNoRails = clearOf(streetsNoRails, canalKeepouts)
  const plots: Plot[] = []
  const changes: Record<string, PlotChange> = {}

  const graded = isGraded(ways)
  const hasLevels = ways.some((w) => w.levels)
  // Give even a skipped source its name, so a change in what fits cannot rename a neighbour.
  const ids = new Set(usedIds)
  const sources = scene.buildings.map(({ id, footprint }, i) => ({
    sourceId: id,
    id: makeUniqueId(`bldg-${slugId(id, `house-${i + 1}`)}`, ids, 'bldg'),
    touches: footprint.length >= 3 && polygonsOverlap(square, footprint),
  }))
  for (const [i, imported] of converted) {
    if (plots.length >= maxHouses) {
      reasons.set(imported, 'house limit')
      continue
    }
    const attached = attachPlotToStreet(
      imported,
      ways,
      open,
      half,
      graded,
      isClear,
      isSiteClear,
      isClearNoRails,
      isSiteClearNoRails,
      plots,
    )
    if (!attached.ok) {
      reasons.set(imported, attached.reason)
      continue
    }

    const plotId = sources[active[i]!]!.id
    usedIds.add(plotId)
    const plot: Plot = {
      id: plotId,
      at: attached.box.at,
      rotation: attached.box.rotation,
      half: attached.box.half,
      ...(attached.wayId ? { way: attached.wayId } : {}),
      height: imported.height,
    }
    imported.plot = plot
    plots.push(plot)
    // Always use `inPlot: true` so `asItLies` preserves the exact world centroid regardless of wall thickness, inset, or front yard.
    changes[plotId] = {
      name: imported.name,
      house: houseInPlot(imported.house, attached.box.half[0], attached.box.half[1] + attached.frontYard / 2),
      inPlot: true,
    }
  }

  const stationCandidates = stationSiteCandidates(scene.pois ?? [], ways, plots, half, isSiteClear)
  const stationSiteId = stationCandidates.length ? makeUniqueId('station', usedIds, 'station') : undefined
  let stationIdx = 0
  const stationAt = (idx: number): NonNullable<Streets['sites']> =>
    stationSiteId && stationCandidates[idx] ? [{ id: stationSiteId, is: 'green', ...stationCandidates[idx]! }] : []
  const baseUsedIds = new Set(usedIds)
  const rebuildThings = (currentSites: NonNullable<Streets['sites']>): PlacedThing[] =>
    placePoiThings(scene.pois ?? [], ways, open, plots, canals, half, new Set(baseUsedIds), garden, currentSites)
  const rebuildTrees = (currentSites: NonNullable<Streets['sites']>, currentThings: PlacedThing[]): PlacedTree[] =>
    placeGeoTrees(scene.treePoints ?? [], ways, plots, currentSites, canals, currentThings, rails, half)

  const sites = stationAt(0)
  const things = rebuildThings(sites)
  const placedTrees = rebuildTrees(sites, things)

  // If no ways have custom levels, compute gentle hill range from building ground heights.
  const groundHeights = houses.map((h) => h.height)
  const hillSpread =
    !hasLevels && groundHeights.length > 1
      ? roundCm(clamp(Math.max(...groundHeights) - Math.min(...groundHeights), 0, 30))
      : 0

  const layout: Drawn = {
    open,
    ways,
    ...(canals.length ? { canals } : {}),
    ...(options.frontage ? { frontage: options.frontage } : {}),
    ...(sites.length ? { sites } : {}),
    plots,
    ...(things.length ? { things } : {}),
    ...(placedTrees.length ? { trees: placedTrees } : {}),
    ...(rails.length ? { rails } : {}),
    houses: plots.length,
  }

  const woodlandTrees =
    scene.trees !== undefined ? Math.max(0, Math.round(scene.trees) - (scene.treePoints?.length ?? 0)) : 0

  const scenery: Scenery = {
    version: 0,
    seed: 1,
    style: options.style ?? 'fachwerk',
    ...(sites.length ? { landmark: 'station' } : {}),
    ...(options.climate ? { climate: options.climate } : {}),
    ground: {
      size,
      ...(options.ground ? { kind: options.ground } : {}),
      ...(hillSpread > 0.5 ? { hills: hillSpread } : {}),
    },
    ...(scene.water ? { water: scene.water } : {}),
    layout,
    ...(Object.keys(changes).length ? { changes } : {}),
  }

  // Final layout check: try relocating or dropping an optional station landmark BEFORE dropping procedural water,
  // drop procedural water only if streets alone leave no room, surgically drop canals with bad crossings,
  // and drop individual plots or explicit POIs that collide with procedural water or boundaries.
  for (let pass = 0; pass < 12; pass++) {
    const allProblems = checkScenery(scenery)
    const problems = allProblems.filter((p) => p.severity === 'error')
    const landmarkProblems = allProblems.filter((p) => p.message.startsWith('landmark:'))
    if (!problems.length && !landmarkProblems.length) break
    let fixed = false
    const hasWaterFault = problems.some((p) => p.message.startsWith('water:'))
    const hasStationFault =
      Boolean(layout.sites?.length || scenery.landmark) &&
      (landmarkProblems.length > 0 ||
        hasWaterFault ||
        problems.some((p) => layout.sites?.some((s) => p.message.includes(`"${s.id}"`))))
    if (hasStationFault) {
      if (stationIdx + 1 < stationCandidates.length) {
        stationIdx++
        const nextSites = stationAt(stationIdx)
        layout.sites = nextSites
        const nextThings = rebuildThings(nextSites)
        if (nextThings.length) layout.things = nextThings
        else delete layout.things
        const nextTrees = rebuildTrees(nextSites, nextThings)
        if (nextTrees.length) layout.trees = nextTrees
        else delete layout.trees
      } else {
        delete layout.sites
        delete scenery.landmark
        const nextThings = rebuildThings([])
        if (nextThings.length) layout.things = nextThings
        else delete layout.things
        const nextTrees = rebuildTrees([], nextThings)
        if (nextTrees.length) layout.trees = nextTrees
        else delete layout.trees
      }
      continue
    }
    if (scenery.water && hasWaterFault) {
      delete scenery.water
      warnings.push('Dropped procedural water because dense real-world streets left no room for it')
      fixed = true
    }
    const canalProblems = problems.filter(
      (p) => p.message.includes('cross the canal') || p.message.includes('water lies below'),
    )
    if (canals.length && canalProblems.length) {
      const badCanalIds = new Set<string>()
      const badWayIds = new Set<string>()
      for (const p of canalProblems) {
        if (p.id) badWayIds.add(p.id)
        const overId = p.message.match(/over "([^"]+)"/)?.[1]
        if (overId && canals.some((c) => c.id === overId)) badCanalIds.add(overId)
        const quoted = p.message.match(/"([^"]+)"/)?.[1]
        if (quoted) {
          badWayIds.add(quoted)
          badWayIds.add(wayId(quoted))
        }
      }
      const offendingWays = ways.filter((w) => badWayIds.has(w.id) || badWayIds.has(w.name))
      // Prefer dropping explicitly named canals first; otherwise remove ONE worst-offending canal per pass
      // (favoring canals containing a road endpoint) so clean canals crossed by the same road survive.
      if (!badCanalIds.size && offendingWays.length) {
        const intersecting = canals.filter((canal) => {
          const banks = banksOf(canal)
          return offendingWays.some((w) => polylineMeetsPolygon(w.line, banks))
        })
        const pool = intersecting.length
          ? intersecting
          : canals.filter((canal) =>
              offendingWays.some((w) =>
                polylineMeetsPolygon(w.line, banksOf({ ...canal, wide: canal.wide + w.wide + 0.2 })),
              ),
            )
        if (pool.length) {
          // Score candidate canals: ending inside a canal bank is the strongest signal of a bad crossing.
          let worst = pool[0]!
          let worstScore = -1
          for (const canal of pool) {
            const banks = banksOf(canal)
            let score = 0
            for (const w of offendingWays) {
              if (pointInPolygon(w.line[0]!, banks) || pointInPolygon(w.line.at(-1)!, banks)) score += 10
              if (polylineMeetsPolygon(w.line, banks)) score += 1
            }
            if (score > worstScore) {
              worstScore = score
              worst = canal
            }
          }
          badCanalIds.add(worst.id)
        }
      }
      const kept = badCanalIds.size ? canals.filter((c) => !badCanalIds.has(c.id)) : []
      const droppedCount = canals.length - kept.length
      if (droppedCount > 0) {
        canals.splice(0, canals.length, ...kept)
        if (canals.length) layout.canals = canals
        else delete layout.canals
        warnings.push(
          `Dropped ${droppedCount} canal(s) whose real-world road crossings did not meet bridge geometry limits`,
        )
        fixed = true
      }
    }
    // Handle way connectivity / anchor / ground-entry faults (e.g. procedural sea truncating an edge-anchored through road).
    const badWayIndices = new Set<number>()
    for (const p of problems) {
      if (
        p.path[0] === 'layout' &&
        p.path[1] === 'ways' &&
        typeof p.path[2] === 'number' &&
        (p.message.includes('connect "') || p.message.includes('start "') || p.message.includes('inside the ground'))
      ) {
        badWayIndices.add(p.path[2])
      }
    }
    if (badWayIndices.size) {
      const remaining = layout.ways.filter((_, idx) => !badWayIndices.has(idx))
      if (remaining.length === 0 && scenery.water) {
        delete scenery.water
        warnings.push('Dropped procedural water because it severed the real-world street network')
        fixed = true
      } else if (remaining.length > 0) {
        const droppedIds = new Set(layout.ways.filter((_, idx) => badWayIndices.has(idx)).map((w) => w.id))
        layout.ways = remaining
        if (layout.plots) {
          const orphaned = new Set(
            layout.plots.filter((plot) => plot.way && droppedIds.has(plot.way)).map((plot) => plot.id),
          )
          if (orphaned.size) {
            for (const h of houses) {
              if (h.plot && orphaned.has(h.plot.id)) {
                delete h.plot
                reasons.set(h, 'no street beside it')
              }
            }
            layout.plots = layout.plots.filter((plot) => !orphaned.has(plot.id))
            for (const id of orphaned) delete changes[id]
            layout.houses = layout.plots.length
            if (!Object.keys(changes).length) delete scenery.changes
          }
        }
        warnings.push(`Dropped ${badWayIndices.size} road segment(s) disconnected by water or ground bounds`)
        fixed = true
      } else {
        const square = layout.open[0]!.outline
        const fallbackY = pointInPolygon([0, 0], square) ? 0 : roundMm(square[0]![1])
        const { name, id } = makeUniqueWayName('Main Street', usedIds, garden, layout.ways.length)
        layout.ways = [
          {
            id,
            name,
            line: [
              [roundMm(-half - 2), fallbackY],
              [roundMm(square[0]![0]), fallbackY],
              [roundMm(half + 2), fallbackY],
            ],
            wide: 6,
            is: 'street',
            through: true,
            ...(hasLevels ? { levels: [0, 0, 0] } : {}),
          },
        ]
        warnings.push('Replaced severed street network with a default through-street')
        fixed = true
      }
    }
    // If procedural water or dropped ways invalidated specific plots, drop only those plots cleanly.
    const badPlotReasons = new Map<string, DropReason>()
    for (const p of problems) {
      if (!p.message.includes('free land beside its way') && !p.message.includes('at its way or square')) continue
      const id = p.message.match(/"([^"]+)"/)?.[1]
      if (!id) continue
      badPlotReasons.set(
        id,
        p.message.includes('at its way or square') ? 'no street beside it' : 'on a street or square',
      )
    }
    if (badPlotReasons.size && layout.plots) {
      for (const h of houses) {
        if (h.plot && badPlotReasons.has(h.plot.id)) {
          const reason = badPlotReasons.get(h.plot.id)!
          delete h.plot
          reasons.set(h, reason)
        }
      }
      layout.plots = layout.plots.filter((p) => !badPlotReasons.has(p.id))
      for (const id of badPlotReasons.keys()) delete changes[id]
      layout.houses = layout.plots.length
      if (!Object.keys(changes).length) delete scenery.changes
      fixed = true
    }
    // If procedural water or layout bounds overlapped specific POIs, drop only those POIs cleanly.
    const badThings = new Set(
      problems
        .filter((p) => layout.things?.some((t) => p.message.includes(`"${t.id}"`)))
        .map((p) => p.message.match(/"([^"]+)"/)?.[1])
        .filter((id): id is string => Boolean(id)),
    )
    if (badThings.size && layout.things) {
      layout.things = layout.things.filter((t) => !badThings.has(t.id))
      if (!layout.things.length) delete layout.things
      fixed = true
    }
    // If procedural water or layout bounds overlapped specific explicit trees, drop only those trees cleanly.
    const badTreeIndices = new Set<number>()
    for (const p of problems) {
      if (p.path[0] === 'layout' && p.path[1] === 'trees' && typeof p.path[2] === 'number') {
        badTreeIndices.add(p.path[2])
      }
    }
    if (badTreeIndices.size && layout.trees) {
      layout.trees = layout.trees.filter((_, idx) => !badTreeIndices.has(idx))
      if (!layout.trees.length) delete layout.trees
      fixed = true
    }
    if (!fixed) break
  }

  const buildings: BuildingOutcome[] = sources.map((source) => ({
    ...source,
    status: 'unplaced',
    reason: 'beyond the edge',
    converted: false,
  }))
  for (const [i, index] of active.entries()) {
    const source = sources[index]!
    const host = absorbed.get(i)
    const house = converted.get(i)
    if (host !== undefined) buildings[index] = { ...source, status: 'absorbed', hostId: sources[active[host]!]!.id }
    else if (house?.plot) buildings[index] = { ...source, status: 'placed' }
    else
      buildings[index] = {
        ...source,
        status: 'unplaced',
        converted: !!house,
        reason: house ? reasons.get(house)! : 'could not be built',
      }
  }
  const unplaced = buildings.flatMap((one, i) => {
    if (!one.touches || one.status !== 'unplaced') return []
    const { name, footprint } = scene.buildings[i]!
    return [{ name: name?.trim(), area: Math.abs(area(footprint)), reason: one.reason }]
  })
  if (unplaced.length) warnings.push(formatUnplacedWarning(unplaced))

  // Avoid sprouting procedural farm fields around urban buildings or dense street networks.
  if (scenery.outside === undefined && ((layout.plots?.length ?? 0) > 0 || layout.ways.length >= 4)) {
    scenery.outside = { fields: false }
  }

  // Recompute scenery.trees after cleanup so dropped explicit trees never trigger default procedural trees.
  if (scene.treePoints?.length) {
    scenery.trees = clamp(Math.round((layout.trees?.length ?? 0) + woodlandTrees), 0, 400)
  } else if (scene.trees !== undefined) {
    scenery.trees = clamp(Math.round(scene.trees), 0, 400)
  }

  return {
    scenery,
    houses,
    buildings,
    origin: resultOrigin,
    warnings,
    stats: {
      sourceBuildings: buildings.length,
      importedHouses: houses.length,
      placedInScenery: buildings.filter((b) => b.status === 'placed').length,
      skippedBuildings: buildings.filter((b) => b.status === 'unplaced' && !b.converted).length,
      absorbedBuildings: buildings.filter((b) => b.status === 'absorbed').length,
      sourceWays: scene.ways.length,
      importedWays: layout.ways.length,
      openSpaces: open.length,
      canals: canals.length,
      pois: scene.pois?.length ?? 0,
      placedThings: layout.things?.length ?? 0,
      railways: scene.railways?.length ?? 0,
      placedRails: layout.rails?.length ?? 0,
      placedTrees: layout.trees?.length ?? 0,
    },
  }
}
