/** High-level wizard helpers: merging multi-source scenes, cropping large tiles, and extracting one house. */
import { pointInPolygon } from '../house/plan.js'
import type { P2, Rect } from '../house/schema.js'
import { buildGeoHouse } from './house.js'
import { cleanPolygon, dist, localToWgs84, pointsBounds, polygonArea, roundCm, wgs84ToLocal } from './project.js'
import type {
  GeoBuilding,
  GeoBuildingPart,
  GeoCanal,
  GeoOpen,
  GeoOrigin,
  GeoRoofSpec,
  GeoScene,
  GeoWay,
  ImportedHouse,
  ImportOptions,
} from './types.js'

function ringCentroid(ring: readonly P2[]): P2 {
  if (!ring.length) return [0, 0]
  let sx = 0
  let sy = 0
  for (const [x, y] of ring) {
    sx += x
    sy += y
  }
  return [sx / ring.length, sy / ring.length]
}

function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return a[0] - pad <= b[2] && a[2] + pad >= b[0] && a[1] - pad <= b[3] && a[3] + pad >= b[1]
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

  return {
    ...scene,
    origin: { ...targetOrigin },
    buildings,
    ways,
    open,
    ...(canals ? { canals } : {}),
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
  const ways = scene.ways.filter((w) => w.line.length >= 2 && rectsOverlap(pointsBounds(w.line), rect))
  const open = scene.open.filter((o) => o.outline.length >= 3 && rectsOverlap(pointsBounds(o.outline), rect))
  const canals = scene.canals?.filter((c) => c.line.length >= 2 && rectsOverlap(pointsBounds(c.line), rect))

  return {
    ...scene,
    buildings,
    ways,
    open,
    ...(canals ? { canals } : {}),
  }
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
}

function mergeRoof(primary?: GeoRoofSpec, secondary?: GeoRoofSpec): GeoRoofSpec | undefined {
  if (!primary && !secondary) return undefined
  if (!primary) return secondary
  if (!secondary) return primary
  return {
    ...secondary,
    ...primary,
    surface: primary.surface ?? secondary.surface,
  }
}

function mergeBuildingPair(primary: GeoBuilding, secondary: GeoBuilding): GeoBuilding {
  const roof = mergeRoof(primary.roof, secondary.roof)
  return {
    ...primary,
    name: primary.name ?? secondary.name,
    ground: primary.ground ?? secondary.ground,
    height: primary.height ?? secondary.height,
    eaves: primary.eaves ?? secondary.eaves,
    floors: primary.floors ?? secondary.floors,
    parts: primary.parts?.length ? primary.parts : secondary.parts,
    ...(roof ? { roof } : {}),
    wallSurface: primary.wallSurface ?? secondary.wallSurface,
    roofSurface: primary.roofSurface ?? secondary.roofSurface,
    use: primary.use ?? secondary.use,
    frontAngle: primary.frontAngle ?? secondary.frontAngle,
  }
}

/**
 * Combine two GeoScenes (for example an OSM Overpass scene for streets, colors, names and water
 * with a German Open LoD2 scene for measured 3D roof geometry and heights).
 *
 * Automatically reprojects `overlay` into `base.origin`, matches overlapping buildings to fuse
 * geometry + semantic metadata, and merges ways, open spaces, canals, water and tree counts.
 */
export function mergeGeoScenes(base: GeoScene, overlay: GeoScene, options: MergeGeoScenesOptions = {}): GeoScene {
  const prefer = options.preferGeometry ?? 'overlay'
  const keepUnmatchedBase = options.keepUnmatchedBase ?? true
  const maxMatchDist = options.matchDistance ?? 6

  // Adopt overlay's elevation reference when base has no elevation (e.g. OSM base with elevation 0 + LoD2 overlay at 350 m).
  const mergedOrigin: GeoOrigin = {
    lon: base.origin.lon,
    lat: base.origin.lat,
    elevation:
      base.origin.elevation === 0 && overlay.origin.elevation !== 0 ? overlay.origin.elevation : base.origin.elevation,
  }
  const aligned = reprojectGeoScene(overlay, mergedOrigin)

  const baseInfo = base.buildings.map((b) => ({
    b,
    bounds: b.footprint.length >= 3 ? pointsBounds(b.footprint) : ([0, 0, 0, 0] as Rect),
    center: ringCentroid(b.footprint),
    area: Math.abs(polygonArea(b.footprint)),
  }))

  const ovInfo = aligned.buildings.map((b) => ({
    b,
    valid: b.footprint.length >= 3,
    bounds: b.footprint.length >= 3 ? pointsBounds(b.footprint) : ([0, 0, 0, 0] as Rect),
    center: ringCentroid(b.footprint),
    area: Math.abs(polygonArea(b.footprint)),
  }))

  // Score all candidate pairs globally and match best-first so building order never steals an exact match.
  const pairs: { ovIdx: number; baseIdx: number; score: number }[] = []
  for (let ovIdx = 0; ovIdx < ovInfo.length; ovIdx++) {
    const ov = ovInfo[ovIdx]!
    if (!ov.valid) continue
    for (let baseIdx = 0; baseIdx < baseInfo.length; baseIdx++) {
      const cand = baseInfo[baseIdx]!
      if (cand.b.footprint.length < 3) continue
      if (!rectsOverlap(ov.bounds, cand.bounds, 1)) continue
      const d = dist(ov.center, cand.center)
      const contains = pointInPolygon(ov.center, cand.b.footprint) || pointInPolygon(cand.center, ov.b.footprint)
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

  const mergedBuildings: GeoBuilding[] = []
  for (let ovIdx = 0; ovIdx < ovInfo.length; ovIdx++) {
    const ov = ovInfo[ovIdx]!
    if (!ov.valid) continue
    const baseIdx = matchedOv.get(ovIdx)
    if (baseIdx !== undefined) {
      const baseB = baseInfo[baseIdx]!.b
      mergedBuildings.push(prefer === 'overlay' ? mergeBuildingPair(ov.b, baseB) : mergeBuildingPair(baseB, ov.b))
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
  const water = base.water ?? aligned.water
  const trees =
    base.trees !== undefined && aligned.trees !== undefined
      ? Math.max(base.trees, aligned.trees)
      : (base.trees ?? aligned.trees)
  const warnings = [...(base.warnings ?? []), ...(aligned.warnings ?? [])]

  return {
    origin: mergedOrigin,
    buildings: mergedBuildings,
    ways,
    open,
    ...(canals.length ? { canals } : {}),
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
  scene: GeoScene,
  buildingIdOrIndex: string | number,
  options: SingleHouseImportOptions = {},
): ImportedHouse | undefined {
  const idx =
    typeof buildingIdOrIndex === 'number'
      ? buildingIdOrIndex
      : scene.buildings.findIndex((b) => b.id === buildingIdOrIndex)
  if (idx < 0 || idx >= scene.buildings.length) return undefined

  const target = scene.buildings[idx]!
  const targetClean = cleanPolygon(target.footprint, 0.25, 0.04)
  if (targetClean.length < 3) return undefined

  const pad = options.neighborRadius ?? 40
  const targetBounds = pointsBounds(targetClean)
  const nearbyFootprints: P2[][] = [targetClean]
  for (let i = 0; i < scene.buildings.length; i++) {
    if (i === idx) continue
    const other = scene.buildings[i]!
    if (other.footprint.length < 3) continue
    if (!rectsOverlap(pointsBounds(other.footprint), targetBounds, pad)) continue
    const cleaned = cleanPolygon(other.footprint, 0.25, 0.04)
    if (cleaned.length >= 3) nearbyFootprints.push(cleaned)
  }

  return buildGeoHouse(target, {
    index: 0,
    allFootprints: nearbyFootprints,
    ways: scene.ways,
    options,
  })
}
