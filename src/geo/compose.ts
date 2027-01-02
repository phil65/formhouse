/** High-level wizard helpers: merging multi-source scenes, cropping large tiles, and extracting one house. */
import { innerPoint, pointInPolygon } from '../house/plan.js'
import type { P2, Rect } from '../house/schema.js'
import { buildGeoHouse } from './house.js'
import { cleanPolygon, dist, localToWgs84, pointsBounds, polygonArea, roundCm, wgs84ToLocal } from './project.js'
import { isCanopy } from './canopy.js'
import { guessRoofs } from './roofs.js'
import { canGuessStoreys, guessStoreys } from './storeys.js'
import { buildGeoShell, mergeAbsorbedBuilding, shellAbsorptionPlan } from './shell.js'
import { mergedTenants, signNameOf } from './tenants.js'
import type {
  GeoBuilding,
  GeoBuildingPart,
  GeoCanal,
  GeoOpen,
  GeoOrigin,
  GeoPoi,
  GeoPoiKind,
  GeoRailway,
  GeoRoofSpec,
  GeoScene,
  GeoTree,
  GeoWay,
  ImportedHouse,
  ImportOptions,
} from './types.js'

/** Area-weighted centroid of a polygon ring, falling back to vertex mean when area is near zero. */
function ringCentroid(ring: readonly P2[]): P2 {
  if (!ring.length) return [0, 0]
  if (ring.length >= 3) {
    const [ox, oy] = ring[0]!
    let twiceArea = 0
    let cx = 0
    let cy = 0
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!
      const b = ring[(i + 1) % ring.length]!
      const ax = a[0] - ox
      const ay = a[1] - oy
      const bx = b[0] - ox
      const by = b[1] - oy
      const cross = ax * by - bx * ay
      twiceArea += cross
      cx += (ax + bx) * cross
      cy += (ay + by) * cross
    }
    if (Math.abs(twiceArea) > 1e-6) {
      return [ox + cx / (3 * twiceArea), oy + cy / (3 * twiceArea)]
    }
  }
  const n =
    ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1]
      ? ring.length - 1
      : ring.length
  let sx = 0
  let sy = 0
  for (let i = 0; i < n; i++) {
    sx += ring[i]![0]
    sy += ring[i]![1]
  }
  return [sx / n, sy / n]
}

function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return a[0] - pad <= b[2] && a[2] + pad >= b[0] && a[1] - pad <= b[3] && a[3] + pad >= b[1]
}

function pointInRect([x, y]: P2, [w, s, e, n]: Rect): boolean {
  return x >= w && x <= e && y >= s && y <= n
}

/** Liang-Barsky test for whether segment a-b intersects axis-aligned rectangle [w, s, e, n]. */
function segmentIntersectsRect(a: P2, b: P2, rect: Rect): boolean {
  if (pointInRect(a, rect) || pointInRect(b, rect)) return true
  const [w, s, e, n] = rect
  let t0 = 0
  let t1 = 1
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const checks: [number, number][] = [
    [-dx, a[0] - w],
    [dx, e - a[0]],
    [-dy, a[1] - s],
    [dy, n - a[1]],
  ]
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false
    } else {
      const r = q / p
      if (p < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
    }
  }
  return t0 <= t1
}

function polylineIntersectsRect(line: readonly P2[], rect: Rect): boolean {
  if (line.length < 2 || !rectsOverlap(pointsBounds(line), rect)) return false
  for (let i = 1; i < line.length; i++) {
    if (segmentIntersectsRect(line[i - 1]!, line[i]!, rect)) return true
  }
  return false
}

function polylineMidpoint(line: readonly P2[]): P2 {
  if (line.length === 0) return [0, 0]
  if (line.length === 1) return line[0]!
  let total = 0
  for (let i = 1; i < line.length; i++) total += dist(line[i - 1]!, line[i]!)
  if (total < 1e-6) return line[0]!
  const half = total / 2
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const seg = dist(a, b)
    if (walked + seg >= half && seg > 1e-9) {
      const t = (half - walked) / seg
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    }
    walked += seg
  }
  return line.at(-1)!
}

function reprojectPoint(p: P2, from: GeoOrigin, to: GeoOrigin): P2 {
  if (from.lon === to.lon && from.lat === to.lat) return p
  return wgs84ToLocal(localToWgs84(p, from), to)
}

/** Reproject a GeoScene's local coordinates and ground elevations onto a new GeoOrigin. */
export function reprojectGeoScene(scene: GeoScene, targetOrigin: GeoOrigin): GeoScene {
  const samePlan = scene.origin.lon === targetOrigin.lon && scene.origin.lat === targetOrigin.lat
  const dz = scene.origin.elevation - targetOrigin.elevation
  if (samePlan && Math.abs(dz) < 1e-6) return scene

  const move = (p: P2): P2 => reprojectPoint(p, scene.origin, targetOrigin)
  const shiftZ = (z?: number): number | undefined => (z === undefined ? undefined : roundCm(z + dz))

  const buildings: GeoBuilding[] = scene.buildings.map((b) => ({
    ...b,
    footprint: b.footprint.map(move),
    ...(b.tenants ? { tenants: b.tenants.map((tenant) => ({ ...tenant, at: move(tenant.at) })) } : {}),
    ...(b.holes ? { holes: b.holes.map((h) => h.map(move)) } : {}),
    ...(b.ground !== undefined || dz !== 0 ? { ground: roundCm((b.ground ?? 0) + dz) } : {}),
    ...(b.parts
      ? {
          parts: b.parts.map((part): GeoBuildingPart => ({
            ...part,
            footprint: part.footprint.map(move),
          })),
        }
      : {}),
  }))

  const ways: GeoWay[] = scene.ways.map((w) => ({
    ...w,
    line: w.line.map(move),
    ...(w.levels ? { levels: w.levels.map((z) => shiftZ(z)!) } : {}),
  }))

  const open: GeoOpen[] = scene.open.map((o) => ({
    ...o,
    outline: o.outline.map(move),
  }))

  const canals: GeoCanal[] | undefined = scene.canals?.map((c) => ({
    ...c,
    line: c.line.map(move),
  }))

  const pois: GeoPoi[] | undefined = scene.pois?.map((poi) => ({
    ...poi,
    at: move(poi.at),
  }))

  const railways: GeoRailway[] | undefined = scene.railways?.map((rail) => ({
    ...rail,
    line: rail.line.map(move),
    ...(rail.levels ? { levels: rail.levels.map((z) => shiftZ(z)!) } : {}),
  }))

  const treePoints: GeoTree[] | undefined = scene.treePoints?.map((tree) => ({
    ...tree,
    at: move(tree.at),
  }))

  return {
    ...scene,
    origin: { ...targetOrigin },
    buildings,
    ways,
    open,
    ...(canals ? { canals } : {}),
    ...(pois ? { pois } : {}),
    ...(railways ? { railways } : {}),
    ...(treePoints ? { treePoints } : {}),
  }
}

export interface CropGeoSceneOptions {
  /** Half-side square radius around [0, 0] in metres (default 200). Ignored if `rect` is given. */
  radius?: number
  /** Explicit local rectangle [west, south, east, north] in metres. */
  rect?: Rect
}

/**
 * Filter a GeoScene down to features intersecting a local bounding box (e.g. cropping a 1x1 km
 * German LoD2 tile around the user's chosen center before converting buildings).
 */
export function cropGeoScene(scene: GeoScene, options: CropGeoSceneOptions = {}): GeoScene {
  const r = options.radius ?? 200
  const rect: Rect = options.rect ?? [-r, -r, r, r]

  const buildings = scene.buildings.filter(
    (b) => b.footprint.length >= 3 && rectsOverlap(pointsBounds(b.footprint), rect),
  )
  const ways = scene.ways.filter((w) => polylineIntersectsRect(w.line, rect))
  const open = scene.open.filter((o) => o.outline.length >= 3 && rectsOverlap(pointsBounds(o.outline), rect))
  const canals = scene.canals?.filter((c) => polylineIntersectsRect(c.line, rect))
  const pois = scene.pois?.filter((p) => pointInRect(p.at, rect))
  const railways = scene.railways?.filter((rail) => polylineIntersectsRect(rail.line, rect))
  const treePoints = scene.treePoints?.filter((tree) => pointInRect(tree.at, rect))
  const trees =
    scene.trees !== undefined && scene.treePoints !== undefined && treePoints !== undefined
      ? Math.max(0, scene.trees - (scene.treePoints.length - treePoints.length))
      : scene.trees

  return {
    ...scene,
    buildings,
    ways,
    open,
    ...(canals ? { canals } : {}),
    ...(pois ? { pois } : {}),
    ...(railways ? { railways } : {}),
    ...(treePoints ? { treePoints } : {}),
    ...(trees !== undefined ? { trees } : {}),
  }
}

export type GeoMergeConflictKind = 'footprint-split' | 'footprint-area' | 'roof-type' | 'height'

/** A detected disagreement between two geo sources (e.g. OSM vs German LoD2) on the same building. */
export interface GeoMergeConflict {
  kind: GeoMergeConflictKind
  buildingId: string
  relatedIds: string[]
  message: string
}

export interface MergeGeoScenesOptions {
  /**
   * Which source provides building geometry (footprint, height, eaves, roof shape, parts) when two
   * buildings overlap: `'overlay'` (default — e.g. OSM base + LoD2 overlay) or `'base'`.
   * Missing metadata (name, wall/roof surfaces, use, floors) is filled from the other source.
   */
  preferGeometry?: 'overlay' | 'base'
  /** Keep unmatched buildings from `base` when `overlay` has buildings (default true). */
  keepUnmatchedBase?: boolean
  /** Maximum centroid distance in metres to treat two non-containing buildings as the same structure (default 6). */
  matchDistance?: number
  /** Emit building conflict/inconsistency warnings into `merged.warnings` (default true). */
  reportConflicts?: boolean
}

function mergeRoof(primary?: GeoRoofSpec, secondary?: GeoRoofSpec): GeoRoofSpec | undefined {
  if (!primary && !secondary) return undefined
  if (!primary) return secondary
  if (!secondary) return primary
  const surface = primary.surface ?? secondary.surface
  // What a source says comes before the guess of another, whichever has the better footprints.
  if (primary.guessed && !secondary.guessed)
    return { ...secondary, eaves: secondary.eaves ?? primary.eaves, top: secondary.top ?? primary.top, surface }
  const { guessed: _, ...rest } = secondary
  return { ...rest, ...primary, surface }
}

/** A part whose roof is a guess has the one of the building, once a source names that. */
function partUnder(part: GeoBuildingPart, roof: GeoRoofSpec | undefined): GeoBuildingPart {
  if (!part.roof?.guessed || !roof || roof.guessed) return part
  const { roof: guess, ...rest } = part
  return { ...rest, roofSurface: part.roofSurface ?? guess.surface }
}

function mergeBuildingPair(base: GeoBuilding, overlay: GeoBuilding, prefer: 'base' | 'overlay'): GeoBuilding {
  const [primary, secondary] = prefer === 'overlay' ? [overlay, base] : [base, overlay]
  const roof = mergeRoof(primary.roof, secondary.roof)
  const tenants = mergedTenants(base, overlay)
  const name = primary.name ?? secondary.name
  const signName = signNameOf(primary) ?? signNameOf(secondary)
  const { floorsGuessed, ...geometry } = primary
  const merged: GeoBuilding = {
    ...geometry,
    name,
    signName: signName === name ? undefined : (signName ?? false),
    ground: primary.ground ?? secondary.ground,
    height: primary.height ?? secondary.height,
    eaves: primary.eaves ?? secondary.eaves,
    floors: (floorsGuessed ? undefined : primary.floors) ?? (secondary.floorsGuessed ? undefined : secondary.floors),
    parts: primary.parts?.length ? primary.parts.map((p) => partUnder(p, roof)) : secondary.parts,
    ...(roof ? { roof } : {}),
    wallSurface: primary.wallSurface ?? secondary.wallSurface,
    roofSurface: primary.roofSurface ?? secondary.roofSurface,
    // That it has no walls is only known to the source that says so. Others call it a house.
    use: [primary, secondary].find(isCanopy)?.use ?? primary.use ?? secondary.use,
    shop: primary.shop ?? secondary.shop,
    ...(tenants.length ? { tenants } : {}),
    frontAngle: primary.frontAngle ?? secondary.frontAngle,
  }
  if ((floorsGuessed || secondary.floorsGuessed) && canGuessStoreys(merged)) {
    merged.floors = primary.floors ?? secondary.floors
    merged.floorsGuessed = true
  }
  return merged
}

function totalHeightOf(b: GeoBuilding): { value: number; measured: boolean } | undefined {
  const total = b.height ?? b.roof?.top
  if (total !== undefined) return { value: total, measured: true }
  if (!b.floorsGuessed && b.floors !== undefined && b.floors >= 1)
    return { value: roundCm(b.floors * 3.0), measured: false }
  return undefined
}

function poiMatchDistance(kind: GeoPoiKind): number {
  switch (kind) {
    case 'bus_stop':
    case 'tram_stop':
    case 'train_station':
    case 'subway_entrance':
    case 'ferry_terminal':
      return 12
    case 'bench':
    case 'mailbox':
    case 'hydrant':
    case 'traffic_light':
      return 2.5
    case 'fountain':
    case 'newsstand':
      return 4
    case 'cafe':
    case 'shop':
    case 'landmark':
      return 6
  }
}

function labelOf(b: GeoBuilding): string {
  return b.name ? `${b.name} (${b.id})` : b.id
}

function collectConflicts(
  baseInfo: readonly {
    b: GeoBuilding
    bounds: Rect
    center: P2
    sample: P2
    area: number
  }[],
  ovInfo: readonly {
    b: GeoBuilding
    valid: boolean
    bounds: Rect
    center: P2
    sample: P2
    area: number
  }[],
  matchedOv: ReadonlyMap<number, number>,
  ovContainsBase: ReadonlyMap<number, readonly number[]>,
  baseContainsOv: ReadonlyMap<number, readonly number[]>,
): GeoMergeConflict[] {
  const conflicts: GeoMergeConflict[] = []

  // 1. 1-to-many footprint splits/merges (e.g. ALKIS LoD2 block covering multiple OSM terrace parcels).
  for (const [ovIdx, baseIdxs] of ovContainsBase) {
    if (baseIdxs.length < 2) continue
    const ov = ovInfo[ovIdx]!
    const covered = baseIdxs.map((i) => baseInfo[i]!.b)
    conflicts.push({
      kind: 'footprint-split',
      buildingId: ov.b.id,
      relatedIds: covered.map((b) => b.id),
      message: `${labelOf(ov.b)} overlaps ${covered.length} base buildings (${covered.map(labelOf).join(', ')})`,
    })
  }
  for (const [baseIdx, ovIdxs] of baseContainsOv) {
    if (ovIdxs.length < 2) continue
    const base = baseInfo[baseIdx]!
    const covered = ovIdxs.map((i) => ovInfo[i]!.b)
    conflicts.push({
      kind: 'footprint-split',
      buildingId: base.b.id,
      relatedIds: covered.map((b) => b.id),
      message: `${labelOf(base.b)} overlaps ${covered.length} overlay buildings (${covered.map(labelOf).join(', ')})`,
    })
  }

  // 2. Per-matched-pair discrepancies: roof shape, comparable height, and large footprint area mismatch.
  for (const [ovIdx, baseIdx] of matchedOv) {
    const ov = ovInfo[ovIdx]!
    const base = baseInfo[baseIdx]!
    const ovRoof = ov.b.roof?.guessed ? undefined : ov.b.roof?.type
    const baseRoof = base.b.roof?.guessed ? undefined : base.b.roof?.type
    if (ovRoof && baseRoof && ovRoof !== baseRoof) {
      conflicts.push({
        kind: 'roof-type',
        buildingId: ov.b.id,
        relatedIds: [base.b.id],
        message: `${labelOf(ov.b)} roof mismatch: base=${baseRoof}, overlay=${ovRoof}`,
      })
    }
    const baseTotal = totalHeightOf(base.b)
    const ovTotal = totalHeightOf(ov.b)
    const baseEaves = base.b.eaves ?? base.b.roof?.eaves
    const ovEaves = ov.b.eaves ?? ov.b.roof?.eaves
    if (baseTotal?.measured && ovTotal?.measured) {
      const diff = Math.abs(ovTotal.value - baseTotal.value)
      if (diff > 2.5) {
        conflicts.push({
          kind: 'height',
          buildingId: ov.b.id,
          relatedIds: [base.b.id],
          message: `${labelOf(ov.b)} height differs by ${roundCm(diff)} m (base=${baseTotal.value} m, overlay=${ovTotal.value} m)`,
        })
      }
    } else if (baseEaves !== undefined && ovEaves !== undefined) {
      const diff = Math.abs(ovEaves - baseEaves)
      if (diff > 2.5) {
        conflicts.push({
          kind: 'height',
          buildingId: ov.b.id,
          relatedIds: [base.b.id],
          message: `${labelOf(ov.b)} eaves height differs by ${roundCm(diff)} m (base=${baseEaves} m, overlay=${ovEaves} m)`,
        })
      }
    } else if (baseTotal && ovTotal) {
      const diff = Math.abs(ovTotal.value - baseTotal.value)
      if (diff > 3.5) {
        const baseTag = baseTotal.measured ? `${baseTotal.value} m` : `${baseTotal.value} m (estimated)`
        const ovTag = ovTotal.measured ? `${ovTotal.value} m` : `${ovTotal.value} m (estimated)`
        conflicts.push({
          kind: 'height',
          buildingId: ov.b.id,
          relatedIds: [base.b.id],
          message: `${labelOf(ov.b)} height differs by ${roundCm(diff)} m (base=${baseTag}, overlay=${ovTag})`,
        })
      }
    }
    const maxArea = Math.max(ov.area, base.area)
    if (maxArea > 5 && Math.abs(ov.area - base.area) / maxArea > 0.35) {
      conflicts.push({
        kind: 'footprint-area',
        buildingId: ov.b.id,
        relatedIds: [base.b.id],
        message: `${labelOf(ov.b)} footprint area differs by ${Math.round((Math.abs(ov.area - base.area) / maxArea) * 100)}% (base=${Math.round(base.area)} m², overlay=${Math.round(ov.area)} m²)`,
      })
    }
  }
  return conflicts
}

function buildingMetrics(b: GeoBuilding) {
  const valid = b.footprint.length >= 3
  const bounds: Rect = valid ? pointsBounds(b.footprint) : [0, 0, 0, 0]
  const center = ringCentroid(b.footprint)
  const sample = valid && !pointInPolygon(center, b.footprint) ? innerPoint(b.footprint) : center
  const area = Math.abs(polygonArea(b.footprint))
  return { b, valid, bounds, center, sample, area }
}

function matchBuildingScenes(base: GeoScene, overlay: GeoScene, maxMatchDist: number) {
  const baseHasVertical =
    base.buildings.some((b) => b.ground !== undefined) ||
    base.ways.some((w) => Boolean(w.levels?.length)) ||
    (base.railways ?? []).some((r) => Boolean(r.levels?.length))
  const mergedOrigin: GeoOrigin = {
    lon: base.origin.lon,
    lat: base.origin.lat,
    elevation:
      base.origin.elevation === 0 && overlay.origin.elevation !== 0 && !baseHasVertical
        ? overlay.origin.elevation
        : base.origin.elevation,
  }
  const aligned = reprojectGeoScene(overlay, mergedOrigin)

  const baseInfo = base.buildings.map(buildingMetrics)
  const ovInfo = aligned.buildings.map(buildingMetrics)

  const pairs: { ovIdx: number; baseIdx: number; score: number }[] = []
  const ovContainsBase = new Map<number, number[]>()
  const baseContainsOv = new Map<number, number[]>()
  for (let ovIdx = 0; ovIdx < ovInfo.length; ovIdx++) {
    const ov = ovInfo[ovIdx]!
    if (!ov.valid) continue
    for (let baseIdx = 0; baseIdx < baseInfo.length; baseIdx++) {
      const cand = baseInfo[baseIdx]!
      if (!cand.valid) continue
      if (!rectsOverlap(ov.bounds, cand.bounds, 1)) continue
      const ovInBase = pointInPolygon(ov.sample, cand.b.footprint)
      const baseInOv = pointInPolygon(cand.sample, ov.b.footprint)
      if (rectsOverlap(ov.bounds, cand.bounds)) {
        if (baseInOv && cand.area > 4) {
          const list = ovContainsBase.get(ovIdx)
          if (list) list.push(baseIdx)
          else ovContainsBase.set(ovIdx, [baseIdx])
        }
        if (ovInBase && ov.area > 4) {
          const list = baseContainsOv.get(baseIdx)
          if (list) list.push(ovIdx)
          else baseContainsOv.set(baseIdx, [ovIdx])
        }
      }
      const d = dist(ov.center, cand.center)
      const contains = ovInBase || baseInOv
      if (!contains && d > maxMatchDist) continue
      const areaRatio = Math.abs(ov.area - cand.area) / Math.max(1, ov.area, cand.area)
      const score = (contains ? d * 0.5 : d + 2) + areaRatio * 0.5
      pairs.push({ ovIdx, baseIdx, score })
    }
  }
  pairs.sort((a, b) => a.score - b.score)

  const matchedOv = new Map<number, number>()
  const matchedBase = new Set<number>()
  for (const pair of pairs) {
    if (matchedOv.has(pair.ovIdx) || matchedBase.has(pair.baseIdx)) continue
    matchedOv.set(pair.ovIdx, pair.baseIdx)
    matchedBase.add(pair.baseIdx)
  }

  return {
    mergedOrigin,
    aligned,
    baseInfo,
    ovInfo,
    matchedOv,
    matchedBase,
    ovContainsBase,
    baseContainsOv,
  }
}

/**
 * Inspect two GeoScenes (e.g. OSM Overpass and German Open LoD2) and report structured building
 * inconsistencies (1-to-many footprint splits, area mismatches, roof type and height conflicts)
 * without modifying either scene.
 */
export function diffGeoScenes(
  base: GeoScene,
  overlay: GeoScene,
  options: Pick<MergeGeoScenesOptions, 'matchDistance'> = {},
): GeoMergeConflict[] {
  const { baseInfo, ovInfo, matchedOv, ovContainsBase, baseContainsOv } = matchBuildingScenes(
    base,
    overlay,
    options.matchDistance ?? 6,
  )
  return collectConflicts(baseInfo, ovInfo, matchedOv, ovContainsBase, baseContainsOv)
}

/**
 * Combine two GeoScenes (for example an OSM Overpass scene for streets, colors, names and water
 * with a German Open LoD2 scene for measured 3D roof geometry and heights).
 *
 * Automatically reprojects `overlay` into `base.origin`, matches overlapping buildings to fuse
 * geometry + semantic metadata, reports inconsistencies in `warnings`, and merges ways, open spaces,
 * canals, POIs, railways, water and tree counts.
 */
export function mergeGeoScenes(base: GeoScene, overlay: GeoScene, options: MergeGeoScenesOptions = {}): GeoScene {
  const prefer = options.preferGeometry ?? 'overlay'
  const keepUnmatchedBase = options.keepUnmatchedBase ?? true
  const maxMatchDist = options.matchDistance ?? 6
  const reportConflicts = options.reportConflicts !== false

  const { mergedOrigin, aligned, baseInfo, ovInfo, matchedOv, matchedBase, ovContainsBase, baseContainsOv } =
    matchBuildingScenes(base, overlay, maxMatchDist)
  const conflicts = reportConflicts ? collectConflicts(baseInfo, ovInfo, matchedOv, ovContainsBase, baseContainsOv) : []

  const mergedBuildings: GeoBuilding[] = []
  for (let ovIdx = 0; ovIdx < ovInfo.length; ovIdx++) {
    const ov = ovInfo[ovIdx]!
    if (!ov.valid) continue
    const baseIdx = matchedOv.get(ovIdx)
    if (baseIdx !== undefined) {
      const baseB = baseInfo[baseIdx]!.b
      mergedBuildings.push(mergeBuildingPair(baseB, ov.b, prefer))
    } else {
      mergedBuildings.push(ov.b)
    }
  }

  if (keepUnmatchedBase) {
    for (let i = 0; i < baseInfo.length; i++) {
      if (!matchedBase.has(i)) mergedBuildings.push(baseInfo[i]!.b)
    }
  }

  const ways = base.ways.length && !aligned.ways.length ? base.ways : [...base.ways, ...aligned.ways]
  const open = [...base.open, ...aligned.open]
  const canals = [...(base.canals ?? []), ...(aligned.canals ?? [])]

  // Deduplicate railways against original base railways by ID or coincident endpoints + midpoint (within 2 m).
  const baseRails: GeoRailway[] = (base.railways ?? []).map((r) => ({
    ...r,
    line: [...r.line],
    ...(r.levels ? { levels: [...r.levels] } : {}),
  }))
  const baseRailMids = baseRails.map((r) => polylineMidpoint(r.line))
  const ovRails = aligned.railways ?? []
  const railPairs: { ovIdx: number; baseIdx: number; score: number }[] = []
  for (let ovIdx = 0; ovIdx < ovRails.length; ovIdx++) {
    const ov = ovRails[ovIdx]!
    const ovMid = polylineMidpoint(ov.line)
    for (let baseIdx = 0; baseIdx < baseRails.length; baseIdx++) {
      const b = baseRails[baseIdx]!
      if (b.id === ov.id) {
        railPairs.push({ ovIdx, baseIdx, score: -1 })
        continue
      }
      if (b.kind !== ov.kind || b.line.length < 2 || ov.line.length < 2) continue
      const bStart = b.line[0]!
      const bEnd = b.line.at(-1)!
      const ovStart = ov.line[0]!
      const ovEnd = ov.line.at(-1)!
      const dMid = dist(baseRailMids[baseIdx]!, ovMid)
      if (dMid > 2.0) continue
      const fwd = Math.max(dist(bStart, ovStart), dist(bEnd, ovEnd))
      const rev = Math.max(dist(bStart, ovEnd), dist(bEnd, ovStart))
      const endDist = Math.min(fwd, rev)
      if (endDist <= 2.0) railPairs.push({ ovIdx, baseIdx, score: endDist + dMid })
    }
  }
  railPairs.sort((a, b) => a.score - b.score || a.ovIdx - b.ovIdx || a.baseIdx - b.baseIdx)
  const matchedBaseRail = new Set<number>()
  const matchedOvRail = new Set<number>()
  for (const { ovIdx, baseIdx } of railPairs) {
    if (matchedOvRail.has(ovIdx) || matchedBaseRail.has(baseIdx)) continue
    matchedOvRail.add(ovIdx)
    matchedBaseRail.add(baseIdx)
    const match = baseRails[baseIdx]!
    const ov = ovRails[ovIdx]!
    match.name ??= ov.name
    match.gauge ??= ov.gauge
    if (match.electrified === undefined) match.electrified = ov.electrified
    if (match.overhead === undefined) match.overhead = ov.overhead
  }
  const railways: GeoRailway[] = [...baseRails]
  for (let ovIdx = 0; ovIdx < ovRails.length; ovIdx++) {
    if (matchedOvRail.has(ovIdx)) continue
    const ov = ovRails[ovIdx]!
    railways.push({
      ...ov,
      line: [...ov.line],
      ...(ov.levels ? { levels: [...ov.levels] } : {}),
    })
  }

  // Merge POIs one-to-one against original base POIs using kind-specific tolerances and nearest matching.
  const basePois: GeoPoi[] = (base.pois ?? []).map((p) => ({
    ...p,
    ...(p.lines ? { lines: [...p.lines] } : {}),
  }))
  const ovPois = aligned.pois ?? []
  const poiPairs: { ovIdx: number; baseIdx: number; distance: number }[] = []
  for (let ovIdx = 0; ovIdx < ovPois.length; ovIdx++) {
    const ov = ovPois[ovIdx]!
    const maxDist = poiMatchDistance(ov.kind)
    const ovName = ov.name?.trim().toLowerCase()
    for (let baseIdx = 0; baseIdx < basePois.length; baseIdx++) {
      const b = basePois[baseIdx]!
      if (b.kind !== ov.kind) continue
      const bName = b.name?.trim().toLowerCase()
      if (bName && ovName && bName !== ovName) continue
      const distance = dist(b.at, ov.at)
      if (distance <= maxDist) poiPairs.push({ ovIdx, baseIdx, distance })
    }
  }
  poiPairs.sort((a, b) => a.distance - b.distance || a.ovIdx - b.ovIdx || a.baseIdx - b.baseIdx)

  const matchedBasePoi = new Set<number>()
  const matchedOvPoi = new Set<number>()
  for (const { ovIdx, baseIdx } of poiPairs) {
    if (matchedOvPoi.has(ovIdx) || matchedBasePoi.has(baseIdx)) continue
    matchedOvPoi.add(ovIdx)
    matchedBasePoi.add(baseIdx)
    const match = basePois[baseIdx]!
    const ov = ovPois[ovIdx]!
    match.name ??= ov.name
    match.operator ??= ov.operator
    if (match.shelter === undefined) match.shelter = ov.shelter
    match.rotation ??= ov.rotation
    if (ov.lines?.length) {
      match.lines = [...new Set([...(match.lines ?? []), ...ov.lines])]
    }
  }
  const pois: GeoPoi[] = [...basePois]
  for (let ovIdx = 0; ovIdx < ovPois.length; ovIdx++) {
    if (matchedOvPoi.has(ovIdx)) continue
    const ov = ovPois[ovIdx]!
    pois.push({ ...ov, ...(ov.lines ? { lines: [...ov.lines] } : {}) })
  }

  // Deduplicate co-located trees within 2.5 m against original base trees only.
  const baseTrees: GeoTree[] = (base.treePoints ?? []).map((t) => ({ ...t }))
  const ovTrees = aligned.treePoints ?? []
  const treePairs: { ovIdx: number; baseIdx: number; distance: number }[] = []
  for (let ovIdx = 0; ovIdx < ovTrees.length; ovIdx++) {
    const ov = ovTrees[ovIdx]!
    for (let baseIdx = 0; baseIdx < baseTrees.length; baseIdx++) {
      const distance = dist(baseTrees[baseIdx]!.at, ov.at)
      if (distance <= 2.5) treePairs.push({ ovIdx, baseIdx, distance })
    }
  }
  treePairs.sort((a, b) => a.distance - b.distance || a.ovIdx - b.ovIdx || a.baseIdx - b.baseIdx)
  const matchedBaseTree = new Set<number>()
  const matchedOvTree = new Set<number>()
  for (const { ovIdx, baseIdx } of treePairs) {
    if (matchedOvTree.has(ovIdx) || matchedBaseTree.has(baseIdx)) continue
    matchedOvTree.add(ovIdx)
    matchedBaseTree.add(baseIdx)
    const match = baseTrees[baseIdx]!
    const ov = ovTrees[ovIdx]!
    match.height ??= ov.height
    match.species ??= ov.species
  }
  const treePoints: GeoTree[] = [...baseTrees]
  for (let ovIdx = 0; ovIdx < ovTrees.length; ovIdx++) {
    if (!matchedOvTree.has(ovIdx)) treePoints.push({ ...ovTrees[ovIdx]! })
  }

  const water = base.water ?? aligned.water
  const trees =
    base.trees !== undefined && aligned.trees !== undefined
      ? Math.max(base.trees, aligned.trees)
      : (base.trees ?? aligned.trees)
  const warnings = [...(base.warnings ?? []), ...(aligned.warnings ?? []), ...conflicts.map((c) => c.message)]

  return {
    origin: mergedOrigin,
    buildings: mergedBuildings,
    ways,
    open,
    ...(canals.length ? { canals } : {}),
    ...(pois.length ? { pois } : {}),
    ...(railways.length ? { railways } : {}),
    ...(treePoints.length ? { treePoints } : {}),
    ...(water ? { water } : {}),
    ...(trees !== undefined ? { trees } : {}),
    ...(warnings.length ? { warnings } : {}),
  }
}

export interface SingleHouseImportOptions extends ImportOptions {
  /** Radius in metres around the selected building to check for neighboring party walls (default 40). */
  neighborRadius?: number
}

/**
 * Extract and convert one selected building from a GeoScene into a standalone formhouse House,
 * while still detecting shared party walls against its real neighbors and facing the nearest road.
 *
 * Accepts either a building `id` (string) or an index into `scene.buildings`.
 */
export function importSingleHouse(
  source: GeoScene,
  buildingIdOrIndex: string | number,
  options: SingleHouseImportOptions = {},
): ImportedHouse | undefined {
  const scene = guessRoofs(guessStoreys(source, options.usualStoreys), options.usualRoof)
  const idx =
    typeof buildingIdOrIndex === 'number'
      ? buildingIdOrIndex
      : scene.buildings.findIndex((b) => b.id === buildingIdOrIndex)
  if (idx < 0 || idx >= scene.buildings.length) return undefined

  const base = scene.buildings[idx]!
  if (base.footprint.length < 3) return undefined

  const candIdxs = shellAbsorptionPlan(scene.buildings, options).get(idx) ?? []
  if (candIdxs.length) {
    const merged = mergeAbsorbedBuilding(
      base,
      candIdxs.map((c) => scene.buildings[c]!),
    )
    const shell = buildGeoShell(merged, { index: 0, ways: scene.ways, options })
    if (shell) return shell
  }

  const targetClean = cleanPolygon(base.footprint, 0.25, 0.04)
  const targetRing = targetClean.length >= 3 ? targetClean : base.footprint
  const pad = options.neighborRadius ?? 40
  const targetBounds = pointsBounds(targetRing)
  const nearbyFootprints: P2[][] = [targetRing]
  for (let i = 0; i < scene.buildings.length; i++) {
    if (i === idx) continue
    const other = scene.buildings[i]!
    if (other.footprint.length < 3) continue
    if (!rectsOverlap(pointsBounds(other.footprint), targetBounds, pad)) continue
    const cleaned = cleanPolygon(other.footprint, 0.25, 0.04)
    if (cleaned.length >= 3) nearbyFootprints.push(cleaned)
  }

  return buildGeoHouse(base, {
    index: 0,
    allFootprints: nearbyFootprints,
    ways: scene.ways,
    options,
  })
}
