/** Assemble a validated formhouse Scenery from a normalized GeoScene. */
import { area, pointInPolygon } from '../house/plan.js'
import type { House, P2, Rect } from '../house/schema.js'
import { corners, farFrom, meet, onPlan } from '../scenery/box.js'
import { checkScenery } from '../scenery/check.js'
import { LARGEST_SIZE, MOST_CHANGES } from '../scenery/fields.js'
import { flight } from '../scenery/grades.js'
import { nearestOn } from '../scenery/ground.js'
import { isThingId, thingHalf } from '../scenery/outside/ids.js'
import { joinedWays, walksFrom } from '../scenery/layouts/network.js'
import { clearOf } from '../scenery/layouts/plots.js'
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
  pointsBounds,
  roundCm,
  roundMm,
  simplifyPolyline,
  slugId,
} from './project.js'
import type {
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
  // Allow merging at a square-touching join only if the resulting merged way still has at least one anchored endpoint.
  const safeJoin = (joinPt: P2, newStart: P2, newEnd: P2, wide: number) =>
    !touchesOpen(joinPt, wide) ||
    atEdge(newStart) ||
    atEdge(newEnd) ||
    touchesOpen(newStart, wide) ||
    touchesOpen(newEnd, wide)
  const canChain = (a: GeoWay, b: GeoWay): boolean => {
    if (a.name.trim().toLowerCase() !== b.name.trim().toLowerCase()) return false
    if ((a.is ?? 'lane') !== (b.is ?? 'lane')) return false
    // Preserve explicit elevation profiles: do not merge a graded segment with an ungraded one.
    if (Boolean(a.levels) !== Boolean(b.levels)) return false
    const wa = a.wide ?? defaultWide(a.is)
    const wb = b.wide ?? defaultWide(b.is)
    return Math.abs(wa - wb) <= 1
  }

  const used = new Array<boolean>(items.length).fill(false)
  const out: GeoWay[] = []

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
        if (dist(curEnd, othStart) <= CHAIN_SNAP_DIST && safeJoin(curEnd, curStart, othEnd, wide)) {
          cur.line.push(...other.line.slice(1))
          if (bothLevels) cur.levels!.push(...other.levels!.slice(1))
        } else if (dist(curEnd, othEnd) <= CHAIN_SNAP_DIST && safeJoin(curEnd, curStart, othStart, wide)) {
          cur.line.push(...[...other.line].reverse().slice(1))
          if (bothLevels) cur.levels!.push(...[...other.levels!].reverse().slice(1))
        } else if (dist(curStart, othEnd) <= CHAIN_SNAP_DIST && safeJoin(curStart, othStart, curEnd, wide)) {
          cur.line.unshift(...other.line.slice(0, -1))
          if (bothLevels) cur.levels!.unshift(...other.levels!.slice(0, -1))
        } else if (dist(curStart, othStart) <= CHAIN_SNAP_DIST && safeJoin(curStart, othEnd, curEnd, wide)) {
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

function isSimplePolygon(outline: readonly P2[]): boolean {
  if (outline.length < 3 || Math.abs(area(outline as P2[])) <= 0.1) return false
  const n = outline.length
  for (let i = 0; i < n; i++) {
    const a = outline[i]!
    const b = outline[(i + 1) % n]!
    if (dist(a, b) <= 0.01) return false
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const p = outline[j]!
      const q = outline[(j + 1) % n]!
      if (crossOf(a, b, p, q)) return false
    }
  }
  return true
}

function polygonsOverlap(a: readonly P2[], b: readonly P2[]): boolean {
  if (pointInPolygon(a[0]!, b as P2[]) || pointInPolygon(b[0]!, a as P2[])) return true
  for (let i = 0; i < a.length; i++) {
    const a0 = a[i]!
    const a1 = a[(i + 1) % a.length]!
    for (let j = 0; j < b.length; j++) {
      if (crossOf(a0, a1, b[j]!, b[(j + 1) % b.length]!)) return true
    }
  }
  return false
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
      if (levels) outZ.push(roundCm(clamp(levels[i]!, 0, 60)))
    }
  }
  return levels ? { line: out, levels: outZ } : { line: out }
}

/** Clamp step-to-step elevation deltas along a way so formhouse's slope check (12% roads, 65% stairs after landings) never fails. */
function clampWayLevels(line: P2[], levels: number[], isStairs: boolean): number[] {
  const maxSlope = isStairs ? 0.64 : 0.115
  const out = levels.map((z) => roundCm(clamp(z, 0, 60)))
  const limitFor = (a: P2, b: P2): number => {
    const segLen = dist(a, b)
    const run = isStairs ? Math.max(0, flight(segLen, 0).run) : segLen
    return run * maxSlope
  }
  // Multi-pass forward/backward relaxation guarantees every segment satisfies |dz| <= maxSlope * run.
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 1; i < out.length; i++) {
      const maxDz = limitFor(line[i - 1]!, line[i]!)
      if (out[i]! > out[i - 1]! + maxDz) out[i] = roundCm(out[i - 1]! + maxDz)
      else if (out[i]! < out[i - 1]! - maxDz) out[i] = roundCm(out[i - 1]! - maxDz)
    }
    for (let i = out.length - 2; i >= 0; i--) {
      const maxDz = limitFor(line[i]!, line[i + 1]!)
      if (out[i]! > out[i + 1]! + maxDz) out[i] = roundCm(out[i + 1]! + maxDz)
      else if (out[i]! < out[i + 1]! - maxDz) out[i] = roundCm(out[i + 1]! - maxDz)
    }
  }
  return out
}

/** Pick the open places list, guaranteeing open[0] is a valid simple 'square' containing [0, 0]. */
function prepareOpen(rawOpen: readonly GeoOpen[], clipRect: Rect, usedIds: Set<string>): Streets['open'] {
  const clipped: Streets['open'] = []
  for (const place of rawOpen) {
    if (clipped.length >= MAX_OPEN) break
    const ring = clipPolygon(place.outline, clipRect)
    if (ring.length < 3 || ring.length > 90 || !isSimplePolygon(ring)) continue
    clipped.push({
      id: makeUniqueId(place.id ?? place.name ?? place.is, usedIds, place.is),
      outline: ring,
      is: place.is,
    })
  }

  // Prefer an existing open space that already contains [0, 0].
  const originIdx = clipped.findIndex((p) => pointInPolygon([0, 0], p.outline))
  if (originIdx >= 0) {
    const [first] = clipped.splice(originIdx, 1)
    first!.is = 'square'
    clipped.unshift(first!)
    return clipped
  }

  // Otherwise create a compact central square around [0, 0] that doesn't collide with other open spaces.
  const square: Streets['open'][number] = {
    id: makeUniqueId('square', usedIds, 'square'),
    outline: [
      [-6, -6],
      [6, -6],
      [6, 6],
      [-6, 6],
    ],
    is: 'square',
  }
  const filtered = clipped.filter((p) => !polygonsOverlap(square.outline, p.outline))
  return [square, ...filtered.slice(0, MAX_OPEN - 1)]
}

/** Clip, deduplicate, connect to the square, and cap ways to stay within formhouse layout limits. */
function prepareWays(
  rawWays: readonly GeoWay[],
  open: Streets['open'],
  size: number,
  usedIds: Set<string>,
  garden: boolean,
  elevationAt: ((east: number, north: number) => number) | undefined,
  warnings: string[],
): Streets['ways'] {
  const half = size / 2
  // Extend slightly past size/2 (still within [-250, 250]) so through-ways cleanly cross the boundary.
  const reach = Math.min(248, half + 4)
  const clipRect: Rect = [-reach, -reach, reach, reach]

  // Chain consecutive split segments before applying the 80-way cap so real OSM streets stay intact.
  const chained = chainWays(rawWays, open, half)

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
      const simplified = simplifyPolyline(run.line, 0.35, run.levels)
      const cleaned = dedupLine(simplified.line, simplified.levels)
      if (cleaned.line.length < 2 || cleaned.line.length > 180) continue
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

  // Fallback: a valid formhouse drawing always needs at least one way touching the square.
  const square = open[0]!.outline
  if (!candidates.length) {
    const { name, id } = makeUniqueWayName('Main Street', usedIds, garden, 0)
    const fallbackLine: P2[] = [
      [roundMm(-half - 2), 0],
      [0, 0],
      [roundMm(half + 2), 0],
    ]
    const fallbackWay: Streets['ways'][number] = {
      id,
      name,
      line: fallbackLine,
      wide: 6,
      is: 'street',
      through: true,
    }
    if (wantLevels) fallbackWay.levels = [0, 0, 0]
    candidates.push(fallbackWay)
    warnings.push('No roads found in bounding box; synthesized a default street through the origin')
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
        line: [...square, square[0]!],
      },
    ]).slice(0, -1)

  const checkConnected = (ways: Streets['ways']) => walksFrom(square, joinWithSquare(ways))
  let { apart } = checkConnected(candidates)
  if (apart.length === candidates.length) {
    // Nothing touches the square yet; find the largest connected component (preferring drivable roads)
    // and connect [0, 0] to its closest point so we anchor to the main network rather than an isolated stub.
    const joined = joinWithSquare(candidates)
    const vertexWays = new Map<string, number[]>()
    for (let i = 0; i < joined.length; i++) {
      for (const p of joined[i]!.line) {
        const key = `${p[0]},${p[1]}`
        const list = vertexWays.get(key)
        if (list) list.push(i)
        else vertexWays.set(key, [i])
      }
    }
    const visited = new Array<boolean>(joined.length).fill(false)
    const components: Streets['ways'][] = []
    for (let i = 0; i < joined.length; i++) {
      if (visited[i]) continue
      const comp: Streets['ways'] = []
      const queue = [i]
      visited[i] = true
      while (queue.length) {
        const idx = queue.pop()!
        const way = joined[idx]!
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
      components.push(comp)
    }

    const drivableComps = components.filter((c) => c.some((w) => isDrivableKind(w.is)))
    const compPool = drivableComps.length ? drivableComps : components
    let bestComp = compPool[0]!
    let bestCompLen = bestComp.reduce((s, w) => s + lengthOf(w.line), 0)
    for (let i = 1; i < compPool.length; i++) {
      const comp = compPool[i]!
      const compLen = comp.reduce((s, w) => s + lengthOf(w.line), 0)
      if (comp.length > bestComp.length || (comp.length === bestComp.length && compLen > bestCompLen)) {
        bestComp = comp
        bestCompLen = compLen
      }
    }

    let bestPt: P2 = bestComp[0]!.line[0]!
    let bestD = Infinity
    for (const way of bestComp) {
      const near = nearestOn(way.line, [0, 0])
      if (near.far < bestD) {
        bestD = near.far
        bestPt = [roundMm(near.at[0]), roundMm(near.at[1])]
      }
    }
    if (bestD > 0.2 && candidates.length < MAX_WAYS) {
      const { name, id } = makeUniqueWayName('Square Link', usedIds, garden, candidates.length)
      const link: Streets['ways'][number] = {
        id,
        name,
        line: [[0, 0], bestPt],
        wide: 4,
        is: 'lane',
      }
      if (wantLevels) {
        const z = elevationAt ? clamp(elevationAt(bestPt[0], bestPt[1]), 0, 60) : 0
        link.levels = clampWayLevels(link.line, [0, z], false)
      }
      candidates.unshift(link)
      apart = checkConnected(candidates).apart
    }
  }

  // Drop remaining disconnected ways (formhouse requires every way to be reachable from the square).
  let joinedCandidates = joinWithSquare(candidates)
  const apartIds = new Set(apart.map((w) => w.id))
  const connected = joinedCandidates.filter((w) => !apartIds.has(w.id))
  if (apart.length > 0 && connected.length > 0) {
    warnings.push(`Dropped ${apart.length} disconnected road segment(s) not reachable from the center`)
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

  // Ensure every way starts at the boundary (`through`), the square, or another way.
  // Reversing a way that ends at a connected point fixes one-sided dead ends cleanly.
  const atEdge = (p: P2) => Math.max(Math.abs(p[0]), Math.abs(p[1])) >= half
  const touchesAny = (list: Streets['ways'], way: Streets['ways'][number], p: P2) =>
    list.some((other) => other !== way && nearestOn(other.line, p).far < 0.002) ||
    open.some(
      ({ outline }) => pointInPolygon(p, outline) || nearestOn([...outline, outline[0]!], p).far <= way.wide / 2,
    )

  for (const way of active) {
    const startOk = atEdge(way.line[0]!) || touchesAny(active, way, way.line[0]!)
    if (!startOk) {
      const endOk = atEdge(way.line.at(-1)!) || touchesAny(active, way, way.line.at(-1)!)
      if (endOk) {
        way.line.reverse()
        way.levels?.reverse()
      }
    }
    if (atEdge(way.line[0]!)) way.through = true
  }

  // Fixed-point prune: removing an unanchored way can unanchor OR disconnect surviving ways from the square.
  let validWays = [...active]
  let pruned = true
  while (pruned && validWays.length) {
    pruned = false
    const anchored = validWays.filter((way) =>
      way.through ? atEdge(way.line[0]!) : touchesAny(validWays, way, way.line[0]!),
    )
    if (anchored.length < validWays.length) {
      validWays = anchored
      pruned = true
      continue
    }
    const { apart: disconnected } = walksFrom(square, validWays)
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
      [roundMm(-half - 2), 0],
      [0, 0],
      [roundMm(half + 2), 0],
    ]
    const fallbackWay: Streets['ways'][number] = {
      id,
      name,
      line: fallbackLine,
      wide: 6,
      is: 'street',
      through: true,
    }
    if (wantLevels) fallbackWay.levels = [0, 0, 0]
    finalWays = [fallbackWay]
    warnings.push('No valid anchored roads remained; synthesized a default street through the origin')
  }

  // Harmonize shared junction levels when elevation profiles are active.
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
    let mismatch = false
    for (const way of finalWays) {
      for (let i = 0; i < way.line.length; i++) {
        const key = `${roundMm(way.line[i]![0])},${roundMm(way.line[i]![1])}`
        const prev = check.get(key)
        if (prev !== undefined && Math.abs(prev - way.levels![i]!) > 0.001) mismatch = true
        check.set(key, way.levels![i]!)
      }
    }
    if (mismatch) {
      const hasStairs = finalWays.some((way) => way.is === 'stairs')
      for (const way of finalWays) {
        if (hasStairs) way.levels = way.line.map(() => 0)
        else delete way.levels
      }
      warnings.push('Flattened street elevations where steep real-world grades conflicted at junctions')
    }
  }

  return finalWays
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
  }
}

/** Find a valid way (or square) anchor for a building box, optionally extending a front yard up to 14 m toward the street. */
function attachPlotToStreet(
  imported: ImportedHouse,
  ways: Streets['ways'],
  squareRim: P2[],
  halfSize: number,
  isClear: (box: { at: P2; rotation: number; half: P2 }) => boolean,
  existingPlots: Plot[],
):
  | {
      box: { at: P2; rotation: number; half: P2 }
      wayId?: string
      frontYard: number
    }
  | undefined {
  const candidates: { id?: string; line: P2[]; maxDist: number }[] = [
    ...ways
      .filter((w) => w.is !== 'footpath' && w.is !== 'stairs')
      .map((w) => ({ id: w.id, line: w.line, maxDist: w.wide / 2 + 3.8 })),
    { id: undefined, line: squareRim, maxDist: 3.8 },
  ]

  const baseBox = {
    at: imported.at,
    rotation: imported.rotation,
    half: imported.half,
  }
  const inBoundsAndClear = (box: { at: P2; rotation: number; half: P2 }) =>
    corners(box).every((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < halfSize - 1) && isClear(box)
  const fits = (box: { at: P2; rotation: number; half: P2 }) =>
    inBoundsAndClear(box) && !existingPlots.some((other) => meet(box, other))
  // When a wall-to-wall row house barely touches an adjacent placed plot, trim 0.12 m off its plot box
  // while `inPlot: true` still positions the house at its exact world centroid.
  const tryInset = (box: { at: P2; rotation: number; half: P2 }) => {
    if (fits(box)) return box
    if (!inBoundsAndClear(box) || box.half[0] <= 1.0 || box.half[1] <= 1.0) return undefined
    const inset = {
      at: box.at,
      rotation: box.rotation,
      half: [roundCm(box.half[0] - 0.12), roundCm(box.half[1] - 0.12)] as P2,
    }
    return fits(inset) ? inset : undefined
  }

  // First try placing the plot snugly around the building footprint.
  const snugBox = tryInset(baseBox)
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
    if (best) return { box: snugBox, wayId: best.id, frontYard: 0 }
  }

  // If set back from the nearest road (front garden), extend the plot forward while keeping the house in place via `inPlot`.
  const front0 = onPlan(baseBox, [0, -baseBox.half[1]])
  let bestTarget: { id?: string; line: P2[]; need: number } | undefined
  for (const cand of candidates) {
    const near = nearestOn(cand.line, front0).far
    const mid = nearestOn(cand.line, baseBox.at).far
    if (mid <= near + 0.05) continue
    const need = near - (cand.maxDist - 0.3)
    if (need > 0 && need <= 14 && (!bestTarget || need < bestTarget.need)) {
      bestTarget = { id: cand.id, line: cand.line, need }
    }
  }
  if (!bestTarget) return undefined

  const extra = Math.round(bestTarget.need * 50) / 50
  const extended = {
    at: onPlan(baseBox, [0, -extra / 2]).map(roundCm) as P2,
    rotation: baseBox.rotation,
    half: [baseBox.half[0], roundCm(baseBox.half[1] + extra / 2)] as P2,
  }
  const fitExtended = tryInset(extended)
  if (!fitExtended) return undefined
  const extFront = onPlan(fitExtended, [0, -fitExtended.half[1]])
  const near = nearestOn(bestTarget.line, extFront).far
  const mid = nearestOn(bestTarget.line, fitExtended.at).far
  const maxDist = (ways.find((w) => w.id === bestTarget.id)?.wide ?? 0) / 2 + 3.8
  if (near <= maxDist && mid > near + 0.05) {
    return { box: fitExtended, wayId: bestTarget.id, frontYard: extra }
  }
  return undefined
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

/** Compute a common vertical offset so relative road/rail levels and building grounds stay inside formhouse's [0, 60] / [-2, 60] limits. */
function verticalOffsetFor(
  scene: GeoScene,
  activeBuildings: readonly GeoScene['buildings'][number][],
  elevationAt: ((east: number, north: number) => number) | undefined,
): number {
  let minRoadZ = Infinity
  let maxRoadZ = -Infinity
  const wantLevels = scene.ways.some((w) => w.levels?.length || w.is === 'stairs') || Boolean(elevationAt)
  if (wantLevels) {
    for (const w of scene.ways) {
      const zs =
        w.levels && w.levels.length === w.line.length
          ? w.levels
          : elevationAt
            ? w.line.map(([x, y]) => elevationAt(x, y))
            : []
      for (const z of zs) {
        if (!Number.isFinite(z)) continue
        if (z < minRoadZ) minRoadZ = z
        if (z > maxRoadZ) maxRoadZ = z
      }
    }
  }
  for (const r of scene.railways ?? []) {
    if (!r.levels || r.levels.length !== r.line.length) continue
    for (const z of r.levels) {
      if (!Number.isFinite(z)) continue
      if (z < minRoadZ) minRoadZ = z
      if (z > maxRoadZ) maxRoadZ = z
    }
  }
  if (Number.isFinite(minRoadZ) && (minRoadZ < 0 || maxRoadZ > 60)) return roundCm(minRoadZ)

  let minBldgZ = Infinity
  let maxBldgZ = -Infinity
  for (const b of activeBuildings) {
    if (b.ground === undefined || !Number.isFinite(b.ground)) continue
    if (b.ground < minBldgZ) minBldgZ = b.ground
    if (b.ground > maxBldgZ) maxBldgZ = b.ground
  }
  if (Number.isFinite(minBldgZ) && (minBldgZ < -2 || maxBldgZ > 60)) return roundCm(minBldgZ)
  return 0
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
  const rawActiveBuildings = options.includeOutsideHouses
    ? scene.buildings
    : scene.buildings.filter((b) => {
        if (b.footprint.length < 3) return false
        const [w, s, e, n] = pointsBounds(b.footprint)
        return e >= -keepBound && w <= keepBound && n >= -keepBound && s <= keepBound
      })

  // Shift road levels and building grounds by a single common baseline offset when raw elevations fall outside [0, 60].
  const zOffset = verticalOffsetFor(scene, rawActiveBuildings, options.elevationAt)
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
  const activeBuildings =
    zOffset !== 0
      ? rawActiveBuildings.map((b) => (b.ground !== undefined ? { ...b, ground: roundCm(b.ground - zOffset) } : b))
      : rawActiveBuildings
  const resultOrigin =
    zOffset !== 0
      ? {
          ...scene.origin,
          elevation: roundCm(scene.origin.elevation + zOffset),
        }
      : { ...scene.origin }

  const usedIds = new Set<string>()
  const open = prepareOpen(scene.open, clipRect, usedIds)
  const ways = prepareWays(shiftedWays, open, size, usedIds, garden, shiftedElevationAt, warnings)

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

  const allFootprints = activeBuildings.map((b) => cleanPolygon(b.footprint, 0.25, 0.04))
  const drivableWays = ways.filter((w) => isDrivableKind(w.is))
  const orientWays: GeoWay[] = drivableWays.length ? drivableWays : ways
  const houses: ImportedHouse[] = []
  let skippedBuildings = scene.buildings.length - activeBuildings.length
  for (let i = 0; i < activeBuildings.length; i++) {
    const built = buildGeoHouse(activeBuildings[i]!, {
      index: i,
      allFootprints,
      ways: orientWays,
      options,
    })
    if (!built) {
      skippedBuildings++
      continue
    }
    houses.push(built)
  }

  const rails = prepareRails(shiftedRailways ?? [], clipRect, usedIds, ways, garden, warnings)

  // Place converted houses onto explicit non-overlapping scenery plots inside bounds.
  const maxHouses = clamp(options.maxHouses ?? MAX_SCENERY_HOUSES, 0, Math.min(MAX_SCENERY_HOUSES, MOST_CHANGES))
  const streetsForCheck: Streets = {
    open,
    ways,
    ...(canals.length ? { canals } : {}),
    ...(rails.length ? { rails } : {}),
    ...(options.frontage ? { frontage: options.frontage } : {}),
  }
  // Include buffered canal bank outlines so plots stay clear of canals by >= 1 m (matching `placedFaults`).
  const canalKeepouts = canals.map((c) => banksOf({ ...c, wide: c.wide + 2.4 }))
  const isClear = clearOf(streetsForCheck, canalKeepouts)
  const squareRim: P2[] = [...open[0]!.outline, open[0]!.outline[0]!]
  const plots: Plot[] = []
  const changes: Record<string, PlotChange> = {}

  for (const imported of houses) {
    if (plots.length >= maxHouses) break
    const attached = attachPlotToStreet(imported, ways, squareRim, half, isClear, plots)
    if (!attached) continue

    const plotId = makeUniqueId(`bldg-${imported.id}`, usedIds, 'bldg')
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

  const stationCandidates = stationSiteCandidates(scene.pois ?? [], ways, plots, half, isClear)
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
  const hasLevels = ways.some((w) => w.levels)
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
    // If procedural water overlapped specific plots, drop only those plots cleanly.
    const badPlots = new Set(
      problems
        .filter((p) => p.message.includes('free land beside its way'))
        .map((p) => p.message.match(/"([^"]+)"/)?.[1])
        .filter((id): id is string => Boolean(id)),
    )
    if (badPlots.size && layout.plots) {
      for (const h of houses) if (h.plot && badPlots.has(h.plot.id)) delete h.plot
      layout.plots = layout.plots.filter((p) => !badPlots.has(p.id))
      for (const id of badPlots) delete changes[id]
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

  // Recompute scenery.trees after cleanup so dropped explicit trees never trigger default procedural trees.
  if (scene.treePoints?.length) {
    scenery.trees = clamp(Math.round((layout.trees?.length ?? 0) + woodlandTrees), 0, 400)
  } else if (scene.trees !== undefined) {
    scenery.trees = clamp(Math.round(scene.trees), 0, 400)
  }

  return {
    scenery,
    houses,
    origin: resultOrigin,
    warnings,
    stats: {
      sourceBuildings: scene.buildings.length,
      importedHouses: houses.length,
      placedInScenery: layout.plots?.length ?? 0,
      skippedBuildings,
      sourceWays: scene.ways.length,
      importedWays: ways.length,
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
