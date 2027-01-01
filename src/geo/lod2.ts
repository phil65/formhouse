/**
 * German Open LoD2 importer (CityGML 1.0/2.0 XML + CityJSON 1.x/2.0) with 3D roof plane analysis
 * and pure German state open-data tile helpers. Zero network, zero filesystem, zero external dependencies.
 */
import type { P2, Roof, Surface } from '../house/schema.js'
import {
  clamp,
  cleanPolygon,
  dist,
  mapRoofType,
  normalizeAngle,
  polygonArea,
  roundCm,
  roundMm,
  utmToWgs84,
  wgs84ToLocal,
  wgs84ToUtm,
} from './project.js'
import { buildGeoScenery } from './scenery.js'
import type {
  GeoBuilding,
  GeoBuildingPart,
  GeoImportResult,
  GeoLonLat,
  GeoOpen,
  GeoOrigin,
  GeoRoofSpec,
  GeoScene,
  GeoWay,
  ImportOptions,
  RequestSpec,
} from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

/** A 3D point [x, y, z] in metres (or [lon, lat, z] before projection). */
export type P3 = [number, number, number]

/** AdV / ALKIS LoD2 roofType code mapping to formhouse roof types. */
export const ADV_ROOF_TYPES: Readonly<Record<string, Roof['type']>> = {
  '1000': 'flat',
  '2100': 'shed',
  '2200': 'shed',
  '3100': 'gable',
  '3200': 'hip',
  '3300': 'hip',
  '3350': 'mansard',
  '3400': 'hip',
  '3500': 'gable',
  '3600': 'gable',
  '3700': 'gable',
  '3800': 'gable',
  '3900': 'gable',
  '4000': 'mansard',
  '5000': 'barrel',
}

/** Common AdV / ALKIS bldg:function codes mapped to readable building uses. */
export const ADV_BUILDING_FUNCTIONS: Readonly<Record<string, string>> = {
  '31001_1000': 'residential',
  '31001_1010': 'residential',
  '31001_1020': 'residential',
  '31001_1100': 'residential',
  '31001_1120': 'residential',
  '31001_1121': 'residential',
  '31001_1122': 'residential',
  '31001_1123': 'residential',
  '31001_1130': 'residential',
  '31001_1131': 'residential',
  '31001_2000': 'commercial',
  '31001_2010': 'commercial',
  '31001_2020': 'commercial',
  '31001_2050': 'commercial',
  '31001_2054': 'commercial',
  '31001_2055': 'commercial',
  '31001_2071': 'commercial',
  '31001_2081': 'commercial',
  '31001_2100': 'industrial',
  '31001_2110': 'industrial',
  '31001_2120': 'industrial',
  '31001_2140': 'industrial',
  '31001_2461': 'garage',
  '31001_2462': 'garage',
  '31001_2463': 'garage',
  '31001_2465': 'garage',
  '31001_2700': 'agricultural',
  '31001_2720': 'agricultural',
  '31001_2721': 'agricultural',
  '31001_2723': 'agricultural',
  '31001_2724': 'agricultural',
  '31001_3000': 'public',
  '31001_3010': 'public',
  '31001_3020': 'public',
  '31001_3021': 'school',
  '31001_3031': 'public',
  '31001_3040': 'church',
  '31001_3041': 'church',
  '31001_3042': 'church',
  '31001_3043': 'church',
  '31001_3044': 'church',
  '31001_3065': 'public',
}

/** Map an AdV / ALKIS building function code (or plain word) to a readable building use. */
export function mapAdvFunction(raw?: string): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  if (ADV_BUILDING_FUNCTIONS[trimmed]) return ADV_BUILDING_FUNCTIONS[trimmed]

  const match = /^(?:31001_)?(\d{4})$/.exec(trimmed)
  if (match) {
    const code = Number(match[1])
    if (code >= 1000 && code < 2000) return 'residential'
    if (code >= 2000 && code < 2100) return 'commercial'
    if (code >= 2100 && code < 2400) return 'industrial'
    if (code >= 2460 && code < 2470) return 'garage'
    if (code >= 2400 && code < 2700) return 'commercial'
    if (code >= 2700 && code < 3000) return 'agricultural'
    if (code >= 3040 && code < 3050) return 'church'
    if (code === 3021) return 'school'
    if (code >= 3000 && code < 4000) return 'public'
    return undefined
  }
  return trimmed.toLowerCase()
}

// ---------------------------------------------------------------------------
// German Open Data LoD2 Sources & Tile Helpers
// ---------------------------------------------------------------------------

export type Lod2State =
  | 'nrw'
  | 'berlin'
  | 'bayern'
  | 'niedersachsen'
  | 'bw'
  | 'sachsen'
  | 'hamburg'
  | 'hessen'
  | 'brandenburg'
  | 'thueringen'

export interface Lod2SourceInfo {
  state: Lod2State
  name: string
  /** Official state code used in AdV LoD2 tile filenames (e.g. "nw", "be", "by"). */
  stateCode: string
  epsg: number
  utmZone: 32 | 33
  format: 'citygml' | 'cityjson' | 'citygml+cityjson'
  tileKm: 1 | 2
  license: string
  portalUrl: string
  /** Optional direct open-data download URL template with {zone}, {eastingKm}, {northingKm}, {tileKm}, {stateCode}. */
  tileUrlPattern?: string
}

export interface Lod2TileIndex {
  eastingKm: number
  northingKm: number
}

export interface Lod2TileInfo {
  state: Lod2State
  source: Lod2SourceInfo
  epsg: number
  utmZone: 32 | 33
  easting: number
  northing: number
  tile1km: Lod2TileIndex
  tile2km: Lod2TileIndex
  tileName: string
  request?: RequestSpec
}

/** Catalog of German federal state Open Data LoD2 building model sources. */
export const LOD2_SOURCES: Readonly<Record<Lod2State, Lod2SourceInfo>> = {
  nrw: {
    state: 'nrw',
    name: 'North Rhine-Westphalia (NRW)',
    stateCode: 'nw',
    epsg: 25832,
    utmZone: 32,
    format: 'citygml',
    tileKm: 1,
    license: 'dl-de/zero-2-0',
    portalUrl: 'https://www.opengeodata.nrw.de/produkte/geobasis/3dg/lod2_gml/',
    tileUrlPattern:
      'https://www.opengeodata.nrw.de/produkte/geobasis/3dg/lod2_gml/lod2_gml/LoD2_{zone}_{eastingKm}_{northingKm}_{tileKm}_{STATE}.gml',
  },
  berlin: {
    state: 'berlin',
    name: 'Berlin',
    stateCode: 'be',
    epsg: 25833,
    utmZone: 33,
    format: 'citygml',
    tileKm: 1,
    license: 'dl-de/zero-2-0',
    portalUrl: 'https://fbinter.stadt-berlin.de/fb/index.jsp',
  },
  bayern: {
    state: 'bayern',
    name: 'Bavaria (Bayern)',
    stateCode: 'by',
    epsg: 25832,
    utmZone: 32,
    format: 'citygml',
    tileKm: 2,
    license: 'CC BY 4.0',
    portalUrl: 'https://geodaten.bayern.de/opengeodata/OpenDataDetail.html?pn=lod2',
    tileUrlPattern: 'https://download1.bayernwolke.de/a/lod2/citygml/{eastingKm}_{northingKm}.gml',
  },
  niedersachsen: {
    state: 'niedersachsen',
    name: 'Lower Saxony (Niedersachsen)',
    stateCode: 'ni',
    epsg: 25832,
    utmZone: 32,
    format: 'citygml',
    tileKm: 1,
    license: 'CC BY 4.0',
    portalUrl: 'https://opengeodata.lgln.niedersachsen.de/#lod2',
  },
  bw: {
    state: 'bw',
    name: 'Baden-Württemberg',
    stateCode: 'bw',
    epsg: 25832,
    utmZone: 32,
    format: 'citygml',
    tileKm: 2,
    license: 'dl-de/by-2-0',
    portalUrl: 'https://www.lgl-bw.de/Produkte/3D-Produkte/3D-Gebaeudemodelle/',
  },
  sachsen: {
    state: 'sachsen',
    name: 'Saxony (Sachsen)',
    stateCode: 'sn',
    epsg: 25833,
    utmZone: 33,
    format: 'citygml',
    tileKm: 2,
    license: 'dl-de/by-2-0',
    portalUrl: 'https://www.geodaten.sachsen.de/batch-download-4719.html',
  },
  hamburg: {
    state: 'hamburg',
    name: 'Hamburg',
    stateCode: 'hh',
    epsg: 25832,
    utmZone: 32,
    format: 'citygml',
    tileKm: 1,
    license: 'dl-de/by-2-0',
    portalUrl: 'https://suche.transparenz.hamburg.de/',
  },
  hessen: {
    state: 'hessen',
    name: 'Hesse (Hessen)',
    stateCode: 'he',
    epsg: 25832,
    utmZone: 32,
    format: 'citygml',
    tileKm: 1,
    license: 'dl-de/zero-2-0',
    portalUrl: 'https://gds.hessen.de/INTERSHOP/web/WFS/HLBG-Geodaten-Site/de_DE/-/EUR/Default-Start',
  },
  brandenburg: {
    state: 'brandenburg',
    name: 'Brandenburg',
    stateCode: 'bb',
    epsg: 25833,
    utmZone: 33,
    format: 'citygml',
    tileKm: 1,
    license: 'dl-de/by-2-0',
    portalUrl: 'https://data.geobasis-bb.de/geobasis/daten/3d_gebaeude/lod2_gml/',
    tileUrlPattern:
      'https://data.geobasis-bb.de/geobasis/daten/3d_gebaeude/lod2_gml/lod2_{zone}{eastingKm}_{northingKm}_{tileKm}_{stateCode}.zip',
  },
  thueringen: {
    state: 'thueringen',
    name: 'Thuringia (Thüringen)',
    stateCode: 'th',
    epsg: 25832,
    utmZone: 32,
    format: 'citygml',
    tileKm: 2,
    license: 'dl-de/by-2-0',
    portalUrl: 'https://geoportal.thueringen.de/gdi-th/download-offene-geodaten/download-3d-gebaeudedaten',
  },
}

/** Approximate [west, south, east, north] bounds for inferring a German state from WGS84 [lon, lat]. */
const STATE_BOUNDS: readonly { state: Lod2State; box: [number, number, number, number]; center: GeoLonLat }[] = [
  { state: 'berlin', box: [13.08, 52.33, 13.77, 52.68], center: [13.4, 52.52] },
  { state: 'hamburg', box: [9.73, 53.39, 10.33, 53.74], center: [10.0, 53.55] },
  { state: 'nrw', box: [5.86, 50.32, 9.46, 52.53], center: [7.5, 51.45] },
  { state: 'hessen', box: [7.77, 49.39, 10.24, 51.66], center: [9.0, 50.6] },
  { state: 'thueringen', box: [9.87, 50.2, 12.66, 51.65], center: [11.03, 50.9] },
  { state: 'sachsen', box: [11.87, 50.17, 15.05, 51.69], center: [13.4, 51.05] },
  { state: 'bw', box: [7.51, 47.53, 10.5, 49.79], center: [9.0, 48.66] },
  { state: 'bayern', box: [8.97, 47.27, 13.84, 50.56], center: [11.4, 48.8] },
  { state: 'brandenburg', box: [11.26, 51.35, 14.77, 53.56], center: [13.3, 52.4] },
  { state: 'niedersachsen', box: [6.65, 51.29, 11.6, 53.89], center: [9.5, 52.6] },
]

function inferGermanState(point: GeoLonLat): Lod2State {
  const [lon, lat] = point
  const matches = STATE_BOUNDS.filter(({ box }) => lon >= box[0] && lon <= box[2] && lat >= box[1] && lat <= box[3])
  const pool = matches.length ? matches : STATE_BOUNDS
  let best = pool[0]!
  let bestDist2 = Infinity
  for (const item of pool) {
    // Prefer compact city-states (Berlin/Hamburg) when inside their tight bounding box.
    if (matches.length && (item.state === 'berlin' || item.state === 'hamburg')) return item.state
    const dx = (lon - item.center[0]) * 0.65
    const dy = lat - item.center[1]
    const d2 = dx * dx + dy * dy
    if (d2 < bestDist2) {
      bestDist2 = d2
      best = item
    }
  }
  return best.state
}

/**
 * Compute German LoD2 UTM tile indices (1 km and 2 km), AdV tile filename, and optional direct
 * open-data `RequestSpec` for a WGS84 `[lon, lat]` coordinate. Pure function (zero network calls).
 */
export function lod2TileFor(point: GeoLonLat, state?: Lod2State): Lod2TileInfo {
  const resolvedState = state ?? inferGermanState(point)
  const source = LOD2_SOURCES[resolvedState]
  const { easting, northing } = wgs84ToUtm(point, source.utmZone)
  const tile1km: Lod2TileIndex = {
    eastingKm: Math.floor(easting / 1000),
    northingKm: Math.floor(northing / 1000),
  }
  const tile2km: Lod2TileIndex = {
    eastingKm: Math.floor(easting / 2000) * 2,
    northingKm: Math.floor(northing / 2000) * 2,
  }
  const primary = source.tileKm === 2 ? tile2km : tile1km
  const eStr = String(primary.eastingKm).padStart(3, '0')
  const nStr = String(primary.northingKm).padStart(4, '0')
  const stateUpper = source.stateCode.toUpperCase()
  const tileName =
    resolvedState === 'nrw'
      ? `LoD2_${source.utmZone}_${eStr}_${nStr}_${source.tileKm}_${stateUpper}.gml`
      : `lod2_${source.utmZone}${eStr}_${nStr}_${source.tileKm}_${source.stateCode}.gml`

  let request: RequestSpec | undefined
  if (source.tileUrlPattern) {
    const url = source.tileUrlPattern
      .replace('{zone}', String(source.utmZone))
      .replace('{eastingKm}', eStr)
      .replace('{northingKm}', nStr)
      .replace('{tileKm}', String(source.tileKm))
      .replace('{stateCode}', source.stateCode)
      .replace('{STATE}', stateUpper)
    request = { url, method: 'GET' }
  }

  return {
    state: resolvedState,
    source,
    epsg: source.epsg,
    utmZone: source.utmZone,
    easting: roundMm(easting),
    northing: roundMm(northing),
    tile1km,
    tile2km,
    tileName,
    ...(request ? { request } : {}),
  }
}

// ---------------------------------------------------------------------------
// Public CityJSON & Importer Option Types
// ---------------------------------------------------------------------------

export interface CityJsonTransform {
  scale: [number, number, number]
  translate: [number, number, number]
}

export interface CityJsonSemanticSurface {
  type: string
  [key: string]: unknown
}

export interface CityJsonSemantics {
  surfaces: CityJsonSemanticSurface[]
  values?: unknown[]
}

export interface CityJsonGeometry {
  type: string
  lod?: string | number
  boundaries: unknown[]
  semantics?: CityJsonSemantics
}

export interface CityJsonObject {
  type: string
  attributes?: Record<string, unknown>
  geometry?: CityJsonGeometry[]
  children?: string[]
  parents?: string[]
}

export interface CityJsonDocument {
  type: 'CityJSON'
  version: string
  transform?: CityJsonTransform
  metadata?: {
    referenceSystem?: string
    geographicalExtent?: number[]
    [key: string]: unknown
  }
  vertices: [number, number, number][]
  CityObjects: Record<string, CityJsonObject>
}

export interface Lod2ImportOptions extends ImportOptions {
  /** Override CRS EPSG code (e.g. 25832, 25833, 4326). Auto-detected from file when omitted. */
  epsg?: number
  /** Override UTM zone (32 or 33 for Germany). */
  utmZone?: number
  /** Optional street/path network in local metres (e.g. from OSM/Overture) to combine with LoD2 buildings. */
  ways?: GeoWay[]
  /** Optional squares, parks or yards in local metres. */
  open?: GeoOpen[]
  /** Default roof surface when none is specified on a building. */
  defaultRoofSurface?: Surface
  /** Default wall surface when none is specified on a building. */
  defaultWallSurface?: Surface
}

// ---------------------------------------------------------------------------
// 3D Roof Plane Analyzer
// ---------------------------------------------------------------------------

export interface RoofPlaneInfo {
  area: number
  normal: P3
  /** Slope angle from horizontal in degrees [0, 90]. */
  slope: number
  /** Horizontal azimuth of the downward slope normal in degrees CCW from east (-180, 180]. */
  azimuth: number
  minZ: number
  maxZ: number
}

export interface RoofAnalysis {
  roof: GeoRoofSpec
  eavesZ: number
  topZ: number
  planes: RoofPlaneInfo[]
}

interface SlopeCluster {
  area: number
  sinSum: number
  cosSum: number
  slopeSum: number
  azimuth: number
  slope: number
}

/** Newell normal and area of a 3D polygon ring; returns raw signed normal (not flipped). */
function polygonNormal3d(ring: readonly P3[]): { nx: number; ny: number; nz: number; area: number } {
  let nx = 0
  let ny = 0
  let nz = 0
  const n = ring.length
  for (let i = 0; i < n; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % n]!
    nx += (a[1] - b[1]) * (a[2] + b[2])
    ny += (a[2] - b[2]) * (a[0] + b[0])
    nz += (a[0] - b[0]) * (a[1] + b[1])
  }
  const len = Math.sqrt(nx * nx + ny * ny + nz * nz)
  if (len < 1e-9) return { nx: 0, ny: 0, nz: 1, area: 0 }
  return { nx: nx / len, ny: ny / len, nz: nz / len, area: len / 2 }
}

/** Minimal angular difference between two azimuths in degrees [0, 180]. */
function circularDiff(a: number, b: number): number {
  const d = Math.abs(((((a - b) % 360) + 540) % 360) - 180)
  return d
}

/** Canonical ridge angle in (-90, 90] degrees CCW from east. */
function canonicalRidgeAngle(deg: number): number {
  let a = normalizeAngle(deg)
  if (a > 90) a -= 180
  if (a <= -90) a += 180
  return roundCm(a)
}

/** Convert slope downward azimuth (CCW from east) to GeoRoofSpec.fallAngle (0=south, 90=east, 180=north, 270=west). */
function azimuthToFallAngle(azDeg: number): number {
  return roundCm((((azDeg + 90) % 360) + 360) % 360)
}

function clusterAzimuths(planes: readonly RoofPlaneInfo[], tolDeg = 28): SlopeCluster[] {
  const sorted = [...planes].sort((a, b) => b.area - a.area)
  const clusters: SlopeCluster[] = []
  for (const p of sorted) {
    const rad = p.azimuth * DEG
    let matched: SlopeCluster | undefined
    let bestDiff = tolDeg + 1
    for (const c of clusters) {
      const diff = circularDiff(p.azimuth, c.azimuth)
      if (diff <= tolDeg && diff < bestDiff) {
        bestDiff = diff
        matched = c
      }
    }
    if (matched) {
      matched.area += p.area
      matched.sinSum += p.area * Math.sin(rad)
      matched.cosSum += p.area * Math.cos(rad)
      matched.slopeSum += p.area * p.slope
      matched.azimuth = Math.atan2(matched.sinSum, matched.cosSum) * RAD
      matched.slope = matched.slopeSum / matched.area
    } else {
      clusters.push({
        area: p.area,
        sinSum: p.area * Math.sin(rad),
        cosSum: p.area * Math.cos(rad),
        slopeSum: p.area * p.slope,
        azimuth: p.azimuth,
        slope: p.slope,
      })
    }
  }
  clusters.sort((a, b) => b.area - a.area)
  const total = clusters.reduce((s, c) => s + c.area, 0)
  if (total <= 0) return []
  return clusters.filter((c, idx) => idx === 0 || c.area / total >= 0.08)
}

/**
 * Choose the main roof eaves elevation from a set of 3D roof planes.
 * Coplanar polygons (a subdivided single roof slope) are merged first so subdivision never inflates eaves.
 * When unified planes still span > 2 m in eaves height (e.g. a main house with a lower 1-storey annex),
 * group planes into 1.5 m eaves-height clusters and pick the highest major cluster (>= 35% area).
 */
function pickMainEavesZ(planes: readonly (RoofPlaneInfo & { planeD?: number })[]): number {
  if (!planes.length) return 0
  const merged: { area: number; normal: P3; minZ: number; maxZ: number; planeD?: number }[] = []
  for (const p of planes) {
    let hit: (typeof merged)[number] | undefined
    if (p.planeD !== undefined) {
      for (const m of merged) {
        if (m.planeD === undefined) continue
        const dot = m.normal[0] * p.normal[0] + m.normal[1] * p.normal[1] + m.normal[2] * p.normal[2]
        if (dot >= 0.995 && Math.abs(m.planeD - p.planeD) <= 0.25) {
          hit = m
          break
        }
      }
    }
    if (hit) {
      hit.area += p.area
      if (p.minZ < hit.minZ) hit.minZ = p.minZ
      if (p.maxZ > hit.maxZ) hit.maxZ = p.maxZ
    } else {
      merged.push({ area: p.area, normal: p.normal, minZ: p.minZ, maxZ: p.maxZ, planeD: p.planeD })
    }
  }

  let minEaves = Infinity
  let maxEaves = -Infinity
  for (const p of merged) {
    if (p.minZ < minEaves) minEaves = p.minZ
    if (p.minZ > maxEaves) maxEaves = p.minZ
  }
  if (merged.length <= 1 || maxEaves - minEaves <= 2.0) return minEaves

  // Weight each unified roof face by its horizontal projected area so steep narrow strips cannot outweigh main roof planes.
  const weightOf = (p: (typeof merged)[number]) => p.area * Math.max(0.15, p.normal[2])
  const sorted = [...merged].sort((a, b) => weightOf(b) - weightOf(a))

  interface EavesCluster {
    weight: number
    zSum: number
    meanZ: number
  }
  const clusters: EavesCluster[] = []
  let totalWeight = 0
  for (const p of sorted) {
    const w = weightOf(p)
    totalWeight += w
    let matched: EavesCluster | undefined
    let bestDiff = 1.5 + 1e-6
    for (const c of clusters) {
      const diff = Math.abs(p.minZ - c.meanZ)
      if (diff <= bestDiff) {
        bestDiff = diff
        matched = c
      }
    }
    if (matched) {
      matched.weight += w
      matched.zSum += w * p.minZ
      matched.meanZ = matched.zSum / matched.weight
    } else {
      clusters.push({ weight: w, zSum: w * p.minZ, meanZ: p.minZ })
    }
  }

  const major = clusters.filter((c) => c.weight >= totalWeight * 0.35)
  if (major.length) {
    major.sort((a, b) => b.meanZ - a.meanZ)
    return major[0]!.meanZ
  }
  clusters.sort((a, b) =>
    Math.abs(b.weight - a.weight) > totalWeight * 0.02 ? b.weight - a.weight : b.meanZ - a.meanZ,
  )
  return clusters[0]!.meanZ
}

/**
 * Analyze 3D roof surface polygons (in local metres) to extract eaves/top heights, pitch,
 * orientation (`ridgeAngle` or `fallAngle`), mansard break parameters, and roof type.
 */
export function analyzeRoofSurfaces(
  polygons: readonly (readonly P3[])[],
  groundZ: number,
  hintType?: Roof['type'],
  roofSurface?: Surface,
): RoofAnalysis | undefined {
  const planes: (RoofPlaneInfo & { planeD: number })[] = []
  let topZ = -Infinity

  for (const ring of polygons) {
    if (ring.length < 3) continue
    let minZ = Infinity
    let maxZ = -Infinity
    let cx = 0
    let cy = 0
    let cz = 0
    for (const p of ring) {
      if (p[2] < minZ) minZ = p[2]
      if (p[2] > maxZ) maxZ = p[2]
      cx += p[0]
      cy += p[1]
      cz += p[2]
    }
    const raw = polygonNormal3d(ring)
    if (raw.area < 0.05) continue
    const sign = raw.nz < 0 ? -1 : 1
    const nx = raw.nx * sign
    const ny = raw.ny * sign
    const nz = raw.nz * sign
    const slope = Math.acos(clamp(nz, 0, 1)) * RAD
    if (slope > 86) continue

    const n = ring.length
    const planeD = (nx * cx + ny * cy + nz * cz) / n
    if (maxZ > topZ) topZ = maxZ
    planes.push({
      area: raw.area,
      normal: [nx, ny, nz],
      slope,
      azimuth: Math.atan2(ny, nx) * RAD,
      minZ,
      maxZ,
      planeD,
    })
  }

  if (!planes.length || !Number.isFinite(topZ)) return undefined

  const totalArea = planes.reduce((s, p) => s + p.area, 0)
  const avgSlope = planes.reduce((s, p) => s + p.area * p.slope, 0) / totalArea

  // Flat roof check: area-weighted slope < 4°
  const tilted = planes.filter((p) => p.slope >= 4)
  const tiltedArea = tilted.reduce((s, p) => s + p.area, 0)
  const isFlat = avgSlope < 4 || tiltedArea < totalArea * 0.12

  // Mansard check: 2 distinct slope bands (steep lower > 52° and flatter upper < 45° sitting above the steep skirt)
  const steepPlanes = planes.filter((p) => p.slope > 52)
  const steepArea = steepPlanes.reduce((s, p) => s + p.area, 0)
  const steepEavesZ = steepPlanes.length ? pickMainEavesZ(steepPlanes) : Infinity
  const upperPlanes = steepPlanes.length ? planes.filter((p) => p.slope < 45 && p.minZ >= steepEavesZ + 0.2) : []
  const upperArea = upperPlanes.reduce((s, p) => s + p.area, 0)
  const hasMansardBands = !isFlat && steepArea >= totalArea * 0.15 && upperArea >= totalArea * 0.15

  const eavesZ = hasMansardBands ? steepEavesZ : pickMainEavesZ(planes)
  const eaves = roundCm(Math.max(0, eavesZ - groundZ))
  const top = roundCm(Math.max(eaves, topZ - groundZ))
  const baseSpec = (type: Roof['type']): GeoRoofSpec => ({
    type,
    eaves,
    top,
    ...(roofSurface ? { surface: roofSurface } : {}),
  })

  if (isFlat) {
    return {
      roof: { ...baseSpec('flat'), pitch: 0 },
      eavesZ,
      topZ,
      planes,
    }
  }

  const clusters = clusterAzimuths(tilted)
  const tiltedMeanPitch = roundCm(clamp(tilted.reduce((s, p) => s + p.area * p.slope, 0) / tiltedArea, 4, 72))

  if (hasMansardBands) {
    const steepPitch = roundCm(clamp(steepPlanes.reduce((s, p) => s + p.area * p.slope, 0) / steepArea, 52, 82))
    const upperPitch = roundCm(
      clamp(upperPlanes.reduce((s, p) => s + p.area * p.slope, 0) / upperArea, 4, steepPitch - 6),
    )
    // Estimate kink height above eaves from the upper edges of the steep lower skirt.
    const kinkZ = steepPlanes.reduce((s, p) => s + p.area * p.maxZ, 0) / steepArea
    const rawKink = kinkZ - eavesZ
    const kink = roundCm(clamp(rawKink > 0.3 ? rawKink : (top - eaves) * 0.65, 0.4, Math.max(0.5, top - eaves - 0.1)))
    const isGambrel = hintType === 'gambrel'
    const spec: GeoRoofSpec = {
      ...baseSpec(isGambrel ? 'gambrel' : 'mansard'),
      pitch: upperPitch,
      steep: steepPitch,
      kink,
    }
    if (isGambrel && clusters.length >= 2) {
      spec.ridgeAngle = opposingRidgeAngle(clusters[0]!, clusters[1]!)
    }
    return { roof: spec, eavesZ, topZ, planes }
  }

  // Classify purely from azimuth clusters first.
  let detectedType: Roof['type']
  let ridgeAngle: number | undefined
  let fallAngle: number | undefined
  let pitch = tiltedMeanPitch

  if (clusters.length === 1) {
    detectedType = 'shed'
    fallAngle = azimuthToFallAngle(clusters[0]!.azimuth)
    pitch = roundCm(clamp(clusters[0]!.slope, 4, 70))
  } else if (clusters.length === 2) {
    const c0 = clusters[0]!
    const c1 = clusters[1]!
    const sep = circularDiff(c0.azimuth, c1.azimuth)
    if (sep >= 145) {
      detectedType = 'gable'
      ridgeAngle = opposingRidgeAngle(c0, c1)
      pitch = roundCm(clamp((c0.slope * c0.area + c1.slope * c1.area) / (c0.area + c1.area), 5, 72))
    } else {
      detectedType = hintType === 'hip' ? 'hip' : 'gable'
      ridgeAngle = canonicalRidgeAngle(c0.azimuth + 90)
    }
  } else {
    detectedType = 'hip'
    // Also compute dominant opposing pair ridgeAngle in case hintType says gable/barrel.
    const pair = findBestOpposingPair(clusters)
    if (pair) ridgeAngle = opposingRidgeAngle(pair[0], pair[1])
  }

  // Corroborate with AdV roofType / 3D BAG hint when it describes a pitched roof.
  let finalType: Roof['type'] = detectedType
  if (hintType && hintType !== 'flat') {
    finalType = hintType
  } else if (hintType === 'flat' && avgSlope < 8) {
    finalType = 'flat'
    pitch = 0
  }

  const spec: GeoRoofSpec = { ...baseSpec(finalType), pitch: finalType === 'flat' ? 0 : pitch }
  if (finalType === 'shed') {
    spec.fallAngle = fallAngle ?? (clusters[0] ? azimuthToFallAngle(clusters[0].azimuth) : 0)
  } else if (finalType === 'gable' || finalType === 'gambrel' || finalType === 'barrel') {
    if (ridgeAngle !== undefined) spec.ridgeAngle = ridgeAngle
    else if (clusters[0]) spec.ridgeAngle = canonicalRidgeAngle(clusters[0].azimuth + 90)
  }
  return { roof: spec, eavesZ, topZ, planes }
}

function opposingRidgeAngle(a: SlopeCluster, b: SlopeCluster): number {
  const sin2 = a.area * Math.sin(2 * a.azimuth * DEG) + b.area * Math.sin(2 * b.azimuth * DEG)
  const cos2 = a.area * Math.cos(2 * a.azimuth * DEG) + b.area * Math.cos(2 * b.azimuth * DEG)
  const slopeAxisDeg = (Math.atan2(sin2, cos2) * RAD) / 2
  return canonicalRidgeAngle(slopeAxisDeg + 90)
}

function findBestOpposingPair(clusters: readonly SlopeCluster[]): [SlopeCluster, SlopeCluster] | undefined {
  let best: [SlopeCluster, SlopeCluster] | undefined
  let bestWeight = -1
  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      const a = clusters[i]!
      const b = clusters[j]!
      if (circularDiff(a.azimuth, b.azimuth) >= 145) {
        const w = a.area + b.area
        if (w > bestWeight) {
          bestWeight = w
          best = [a, b]
        }
      }
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// 2D Footprint Union (for Multi-Part Buildings like L/T/U Shapes)
// ---------------------------------------------------------------------------

function pointInRingStrict(p: P2, ring: readonly P2[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!
    const b = ring[j]!
    if (pointOnSegment(p, a, b, 0.02)) return false
    const intersect = a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    if (intersect) inside = !inside
  }
  return inside
}

function pointOnSegment(p: P2, a: P2, b: P2, tol: number): boolean {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-10) return dist(p, a) <= tol
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2
  if (t < -1e-4 || t > 1 + 1e-4) return false
  const proj: P2 = [a[0] + clamp(t, 0, 1) * dx, a[1] + clamp(t, 0, 1) * dy]
  return dist(p, proj) <= tol
}

function segmentIntersectionT(a: P2, b: P2, c: P2, d: P2): number | undefined {
  const rX = b[0] - a[0]
  const rY = b[1] - a[1]
  const sX = d[0] - c[0]
  const sY = d[1] - c[1]
  const denom = rX * sY - rY * sX
  if (Math.abs(denom) < 1e-9) return undefined
  const qpx = c[0] - a[0]
  const qpy = c[1] - a[1]
  const t = (qpx * sY - qpy * sX) / denom
  const u = (qpx * rY - qpy * rX) / denom
  if (t > 1e-4 && t < 1 - 1e-4 && u > -1e-4 && u < 1 + 1e-4) return t
  return undefined
}

/** Merge multiple touching/overlapping 2D CCW footprints into a single outer ring (e.g. L-shaped BuildingParts). */
function mergeFootprints(rawRings: readonly (readonly P2[])[]): P2[] {
  const rings = rawRings.map((r) => cleanPolygon(r, 0.08, 0.01)).filter((r) => r.length >= 3)
  if (!rings.length) return []
  if (rings.length === 1) return rings[0]!

  // Collect all directed edges split at vertices and intersections of other rings.
  interface DirEdge {
    a: P2
    b: P2
    owner: number
  }
  const subEdges: DirEdge[] = []
  for (let ri = 0; ri < rings.length; ri++) {
    const ring = rings[ri]!
    for (let ei = 0; ei < ring.length; ei++) {
      const a = ring[ei]!
      const b = ring[(ei + 1) % ring.length]!
      const len = dist(a, b)
      if (len < 0.02) continue
      const cuts = [
        { t: 0, point: a },
        { t: 1, point: b },
      ]
      for (let oj = 0; oj < rings.length; oj++) {
        if (oj === ri) continue
        const other = rings[oj]!
        for (let k = 0; k < other.length; k++) {
          const p = other[k]!
          if (pointOnSegment(p, a, b, 0.03)) {
            const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len)
            if (t > 1e-4 && t < 1 - 1e-4) cuts.push({ t, point: p })
          }
          const q = other[(k + 1) % other.length]!
          const hit = segmentIntersectionT(a, b, p, q)
          if (hit === undefined) continue
          // At a junction use the other ring's vertex, even if rounding moved it slightly off the wall.
          const point: P2 = [roundMm(a[0] + hit * (b[0] - a[0])), roundMm(a[1] + hit * (b[1] - a[1]))]
          if (dist(point, p) >= 0.02 && dist(point, q) >= 0.02) cuts.push({ t: hit, point })
        }
      }
      cuts.sort((x, y) => x.t - y.t)
      for (let i = 1; i < cuts.length; i++) {
        const p0 = cuts[i - 1]!.point
        const p1 = cuts[i]!.point
        if (dist(p0, p1) >= 0.02) subEdges.push({ a: p0, b: p1, owner: ri })
      }
    }
  }

  // Drop interior edges and cancel opposing shared edges.
  // Nearby corners can straddle a grid cell boundary.
  const corners: P2[] = []
  const snapKey = (p: P2) => {
    const index = corners.findIndex((q) => dist(p, q) < 0.02)
    return String(index < 0 ? corners.push(p) - 1 : index)
  }
  const edgeMap = new Map<string, { a: P2; b: P2; count: number }>()
  for (const e of subEdges) {
    const mid: P2 = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]
    let insideOther = false
    for (let j = 0; j < rings.length; j++) {
      if (j !== e.owner && pointInRingStrict(mid, rings[j]!)) {
        insideOther = true
        break
      }
    }
    if (insideOther) continue

    const ka = snapKey(e.a)
    const kb = snapKey(e.b)
    if (ka === kb) continue
    const revKey = `${kb}->${ka}`
    const rev = edgeMap.get(revKey)
    if (rev && rev.count > 0) {
      rev.count -= 1
      if (rev.count === 0) edgeMap.delete(revKey)
    } else {
      const fwdKey = `${ka}->${kb}`
      const fwd = edgeMap.get(fwdKey)
      if (!fwd) edgeMap.set(fwdKey, { a: e.a, b: e.b, count: 1 })
    }
  }

  // Build adjacency and trace outer CCW boundary cycles.
  const outgoing = new Map<string, { toKey: string; a: P2; b: P2; used: boolean }[]>()
  for (const item of edgeMap.values()) {
    const ka = snapKey(item.a)
    const kb = snapKey(item.b)
    const list = outgoing.get(ka) ?? []
    list.push({ toKey: kb, a: item.a, b: item.b, used: false })
    outgoing.set(ka, list)
  }

  let bestLoop: P2[] = []
  let bestArea = 0
  for (const [startKey, edges] of outgoing.entries()) {
    for (const first of edges) {
      if (first.used) continue
      const loop: P2[] = []
      let curr = first
      let currKey = startKey
      let guard = 0
      while (!curr.used && guard++ < 500) {
        curr.used = true
        loop.push(curr.a)
        const prevAngle = Math.atan2(curr.b[1] - curr.a[1], curr.b[0] - curr.a[0])
        currKey = curr.toKey
        if (currKey === startKey) break
        const nexts = (outgoing.get(currKey) ?? []).filter((e) => !e.used)
        if (!nexts.length) break
        // Pick the sharpest right turn (minimum CCW turn from reverse direction) to hug the outer boundary.
        let bestNext = nexts[0]!
        let bestTurn = Infinity
        for (const cand of nexts) {
          const nextAngle = Math.atan2(cand.b[1] - cand.a[1], cand.b[0] - cand.a[0])
          let turn = nextAngle - prevAngle
          while (turn <= -Math.PI) turn += 2 * Math.PI
          while (turn > Math.PI) turn -= 2 * Math.PI
          if (turn < bestTurn) {
            bestTurn = turn
            bestNext = cand
          }
        }
        curr = bestNext
      }
      if (currKey === startKey && loop.length >= 3) {
        const cleaned = cleanPolygon(loop, 0.1, 0.02)
        const a = cleaned.length >= 3 ? polygonArea(cleaned) : 0
        if (a > bestArea) {
          bestArea = a
          bestLoop = cleaned
        }
      }
    }
  }

  if (bestLoop.length >= 3) return bestLoop
  // Fallback to largest individual ring.
  let largest = rings[0]!
  let maxA = Math.abs(polygonArea(largest))
  for (const r of rings.slice(1)) {
    const a = Math.abs(polygonArea(r))
    if (a > maxA) {
      maxA = a
      largest = r
    }
  }
  return largest
}

// ---------------------------------------------------------------------------
// Pure Zero-Dependency XML Parser (for CityGML 1.0 / 2.0)
// ---------------------------------------------------------------------------

interface XmlNode {
  tag: string
  local: string
  attrs: Record<string, string>
  children: XmlNode[]
  text: string
}

function localName(name: string): string {
  const idx = name.indexOf(':')
  return idx >= 0 ? name.slice(idx + 1) : name
}

function decodeXmlEntities(raw: string): string {
  if (!raw.includes('&')) return raw
  return raw.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, code: string) => {
    if (code === 'amp') return '&'
    if (code === 'lt') return '<'
    if (code === 'gt') return '>'
    if (code === 'quot') return '"'
    if (code === 'apos') return "'"
    if (code.startsWith('#x')) {
      const cp = parseInt(code.slice(2), 16)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m
    }
    if (code.startsWith('#')) {
      const cp = parseInt(code.slice(1), 10)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m
    }
    return m
  })
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw)) !== null) {
    const name = m[1]!
    const val = decodeXmlEntities(m[2] ?? m[3] ?? '')
    attrs[name] = val
    const loc = localName(name)
    if (!(loc in attrs)) attrs[loc] = val
  }
  return attrs
}

function parseXml(xml: string): XmlNode {
  const root: XmlNode = { tag: '#root', local: '#root', attrs: {}, children: [], text: '' }
  const stack: XmlNode[] = [root]
  let i = 0
  const len = xml.length

  while (i < len) {
    const lt = xml.indexOf('<', i)
    if (lt < 0) {
      const tail = xml.slice(i)
      if (tail.trim()) stack.at(-1)!.text += decodeXmlEntities(tail)
      break
    }
    if (lt > i) {
      const chunk = xml.slice(i, lt)
      if (chunk.trim() || stack.at(-1)!.text) stack.at(-1)!.text += decodeXmlEntities(chunk)
    }

    // Comment
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4)
      i = end < 0 ? len : end + 3
      continue
    }
    // CDATA
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9)
      const content = end < 0 ? xml.slice(lt + 9) : xml.slice(lt + 9, end)
      stack.at(-1)!.text += content
      i = end < 0 ? len : end + 3
      continue
    }
    // XML declaration / processing instruction / DOCTYPE
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2)
      i = end < 0 ? len : end + 2
      continue
    }
    if (xml.startsWith('<!', lt)) {
      const end = xml.indexOf('>', lt + 2)
      i = end < 0 ? len : end + 1
      continue
    }

    // Find end of tag, respecting quoted attribute strings
    let gt = lt + 1
    let quote = ''
    while (gt < len) {
      const ch = xml[gt]!
      if (quote) {
        if (ch === quote) quote = ''
      } else if (ch === '"' || ch === "'") {
        quote = ch
      } else if (ch === '>') {
        break
      }
      gt++
    }
    if (gt >= len) break

    const inside = xml.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!inside) continue

    // Closing tag
    if (inside.startsWith('/')) {
      const closeLocal = localName(inside.slice(1).trim())
      for (let s = stack.length - 1; s >= 1; s--) {
        if (stack[s]!.local === closeLocal) {
          stack.length = s
          break
        }
      }
      continue
    }

    const selfClosing = inside.endsWith('/')
    const body = selfClosing ? inside.slice(0, -1).trim() : inside
    const spaceIdx = body.search(/\s/)
    const tag = spaceIdx < 0 ? body : body.slice(0, spaceIdx)
    const attrStr = spaceIdx < 0 ? '' : body.slice(spaceIdx + 1)
    const node: XmlNode = {
      tag,
      local: localName(tag),
      attrs: attrStr ? parseAttributes(attrStr) : {},
      children: [],
      text: '',
    }
    stack.at(-1)!.children.push(node)
    if (!selfClosing) stack.push(node)
  }

  return root
}

function findFirst(node: XmlNode, local: string, stopAt?: ReadonlySet<string>): XmlNode | undefined {
  for (const child of node.children) {
    if (child.local === local) return child
    if (stopAt?.has(child.local)) continue
    const found = findFirst(child, local, stopAt)
    if (found) return found
  }
  return undefined
}

function findAll(node: XmlNode, local: string, stopAt?: ReadonlySet<string>, out: XmlNode[] = []): XmlNode[] {
  for (const child of node.children) {
    if (child.local === local) {
      out.push(child)
      continue
    }
    if (stopAt?.has(child.local)) continue
    findAll(child, local, stopAt, out)
  }
  return out
}

// ---------------------------------------------------------------------------
// Intermediate Raw Building Representation (shared by CityGML & CityJSON)
// ---------------------------------------------------------------------------

interface RawBuildingData {
  id: string
  name?: string
  measuredHeight?: number
  roofTypeRaw?: string
  storeys?: number
  functionRaw?: string
  groundSurfaces: P3[][]
  roofSurfaces: P3[][]
  wallSurfaces: P3[][]
  unclassifiedSurfaces: P3[][]
  footprintHints: P3[][]
  groundZHint?: number
  eavesZHint?: number
  topZHint?: number
  parts: RawBuildingData[]
}

interface DetectedCrs {
  kind: 'utm' | 'wgs84' | 'local'
  epsg?: number
  utmZone?: number
  swapLatLon?: boolean
}

function parseSrsName(srs?: string): DetectedCrs | undefined {
  if (!srs) return undefined
  const s = srs.trim()
  if (!s) return undefined

  const utmAdv = /ETRS89_UTM(3[123])/i.exec(s)
  if (utmAdv) {
    const zone = Number(utmAdv[1])
    return { kind: 'utm', epsg: 25800 + zone, utmZone: zone }
  }
  const epsgMatch = /(?:EPSG[:/]+0*[:/]*|epsg\.xml#)(\d{4,5})/i.exec(s)
  if (epsgMatch) {
    const code = Number(epsgMatch[1])
    if (code === 25832 || code === 32632) return { kind: 'utm', epsg: code, utmZone: 32 }
    if (code === 25833 || code === 32633) return { kind: 'utm', epsg: code, utmZone: 33 }
    if (code >= 25828 && code <= 25838) return { kind: 'utm', epsg: code, utmZone: code - 25800 }
    if (code >= 32601 && code <= 32660) return { kind: 'utm', epsg: code, utmZone: code - 32600 }
    if (code === 5649 || code === 5554) return { kind: 'utm', epsg: code, utmZone: 31 }
    if (code === 4647 || code === 5555) return { kind: 'utm', epsg: code, utmZone: 32 }
    if (code === 5650 || code === 5556) return { kind: 'utm', epsg: code, utmZone: 33 }
    if (code === 4326) {
      return { kind: 'wgs84', epsg: 4326, swapLatLon: /urn:ogc:def:crs:EPSG/i.test(s) }
    }
    return { kind: 'local', epsg: code }
  }
  if (/CRS84|WGS84/i.test(s)) return { kind: 'wgs84', epsg: 4326 }
  return undefined
}

function detectCrs(srsHint: string | undefined, samplePoints: readonly P3[], options: Lod2ImportOptions): DetectedCrs {
  if (options.epsg) {
    const fromOpt = parseSrsName(`EPSG:${options.epsg}`)
    if (fromOpt) {
      if (options.utmZone && fromOpt.kind === 'utm') fromOpt.utmZone = options.utmZone
      return fromOpt
    }
  }
  if (options.utmZone) {
    return { kind: 'utm', epsg: 25800 + options.utmZone, utmZone: options.utmZone }
  }
  const parsed = parseSrsName(srsHint)
  if (parsed) return parsed

  // Heuristic from coordinate magnitudes.
  if (samplePoints.length) {
    const [x, y] = samplePoints[0]!
    if (x >= 31_000_000 && x < 35_000_000 && y >= 5_000_000 && y < 6_500_000) {
      const zone = Math.floor(x / 1_000_000)
      return { kind: 'utm', epsg: 25800 + zone, utmZone: zone }
    }
    if (x >= 100_000 && x <= 900_000 && y >= 4_800_000 && y <= 6_500_000) {
      return { kind: 'utm', epsg: 25832, utmZone: 32 }
    }
    if (Math.abs(x) <= 180 && Math.abs(y) <= 90 && (Math.abs(x) > 1 || Math.abs(y) > 1) && (x !== 0 || y !== 0)) {
      // Only treat as WGS84 if values look like fractional degrees, not tiny local coordinates like [10, 10].
      const hasFractionalDeg = samplePoints.some(
        ([px, py]) => Math.abs(px - Math.round(px)) > 0.0001 || Math.abs(py - Math.round(py)) > 0.0001,
      )
      const spreadX = Math.max(...samplePoints.map((p) => p[0])) - Math.min(...samplePoints.map((p) => p[0]))
      if (hasFractionalDeg && spreadX < 0.5) return { kind: 'wgs84', epsg: 4326 }
    }
  }
  return { kind: 'local' }
}

function normalizeUtmPoint(p: P3, defaultZone: number): { easting: number; northing: number; zone: number } {
  if (p[0] >= 31_000_000 && p[0] < 35_000_000) {
    const zone = Math.floor(p[0] / 1_000_000)
    return { easting: p[0] - zone * 1_000_000, northing: p[1], zone }
  }
  return { easting: p[0], northing: p[1], zone: defaultZone }
}

// ---------------------------------------------------------------------------
// CityGML 1.0 / 2.0 Extraction
// ---------------------------------------------------------------------------

const STOP_BUILDING_PART = new Set(['BuildingPart', 'consistsOfBuildingPart'])

function parseCoordNumbers(text: string): number[] {
  const parts = text.trim().split(/\s+/)
  const out: number[] = []
  for (const part of parts) {
    if (!part) continue
    const n = Number(part)
    if (Number.isFinite(n)) out.push(n)
  }
  return out
}

function extractLinearRing(ringNode: XmlNode, defaultDim = 3): P3[] {
  const posList = findFirst(ringNode, 'posList')
  if (posList) {
    const nums = parseCoordNumbers(posList.text)
    const dimAttr = Number(posList.attrs.srsDimension ?? ringNode.attrs.srsDimension)
    const dim = dimAttr === 2 || dimAttr === 3 ? dimAttr : defaultDim
    const step = nums.length % dim === 0 ? dim : nums.length % 3 === 0 ? 3 : 2
    const pts: P3[] = []
    for (let i = 0; i + step - 1 < nums.length; i += step) {
      pts.push([nums[i]!, nums[i + 1]!, step >= 3 ? nums[i + 2]! : 0])
    }
    return stripClosing3d(pts)
  }
  const posNodes = findAll(ringNode, 'pos')
  if (posNodes.length) {
    const pts: P3[] = []
    for (const pn of posNodes) {
      const nums = parseCoordNumbers(pn.text)
      if (nums.length >= 2) pts.push([nums[0]!, nums[1]!, nums[2] ?? 0])
    }
    return stripClosing3d(pts)
  }
  return []
}

function stripClosing3d(pts: P3[]): P3[] {
  if (pts.length < 2) return pts
  const out = [...pts]
  // Use a coordinate-system-safe epsilon (1e-9 works for both UTM metres and EPSG:4326 degrees).
  while (out.length > 1) {
    const first = out[0]!
    const last = out.at(-1)!
    const dx = first[0] - last[0]
    const dy = first[1] - last[1]
    const dz = first[2] - last[2]
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) <= 1e-9) out.pop()
    else break
  }
  return out
}

function extractExteriorPolygons(node: XmlNode, defaultDim = 3): P3[][] {
  const polygons = findAll(node, 'Polygon', STOP_BUILDING_PART)
  const out: P3[][] = []
  for (const poly of polygons) {
    const exterior = findFirst(poly, 'exterior') ?? poly
    const ring = findFirst(exterior, 'LinearRing')
    if (!ring) continue
    const pts = extractLinearRing(ring, defaultDim)
    if (pts.length >= 3) out.push(pts)
  }
  return out
}

function extractGmlBuilding(node: XmlNode, fallbackId: string): RawBuildingData {
  const id = node.attrs.id?.trim() || fallbackId
  const nameNode = findFirst(node, 'name', STOP_BUILDING_PART)
  const streetNode = findFirst(node, 'ThoroughfareName', STOP_BUILDING_PART)
  const numberNode = findFirst(node, 'ThoroughfareNumber', STOP_BUILDING_PART)
  const addressName = streetNode?.text.trim()
    ? numberNode?.text.trim()
      ? `${streetNode.text.trim()} ${numberNode.text.trim()}`
      : streetNode.text.trim()
    : undefined
  const heightNode = findFirst(node, 'measuredHeight', STOP_BUILDING_PART)
  const roofNode = findFirst(node, 'roofType', STOP_BUILDING_PART)
  const storeysNode = findFirst(node, 'storeysAboveGround', STOP_BUILDING_PART)
  const funcNode = findFirst(node, 'function', STOP_BUILDING_PART) ?? findFirst(node, 'usage', STOP_BUILDING_PART)

  const groundSurfaces: P3[][] = []
  const roofSurfaces: P3[][] = []
  const wallSurfaces: P3[][] = []
  const unclassifiedSurfaces: P3[][] = []
  const footprintHints: P3[][] = []

  for (const gs of findAll(node, 'GroundSurface', STOP_BUILDING_PART)) {
    groundSurfaces.push(...extractExteriorPolygons(gs))
  }
  for (const rs of findAll(node, 'RoofSurface', STOP_BUILDING_PART)) {
    roofSurfaces.push(...extractExteriorPolygons(rs))
  }
  for (const ws of findAll(node, 'WallSurface', STOP_BUILDING_PART)) {
    wallSurfaces.push(...extractExteriorPolygons(ws))
  }
  for (const fp of findAll(node, 'lod0FootPrint', STOP_BUILDING_PART)) {
    footprintHints.push(...extractExteriorPolygons(fp, 2))
  }
  for (const re of findAll(node, 'lod0RoofEdge', STOP_BUILDING_PART)) {
    footprintHints.push(...extractExteriorPolygons(re, 2))
  }

  // Fallback for LoD1/LoD2 Solid or MultiSurface without semantic boundedBy surfaces.
  if (!groundSurfaces.length && !roofSurfaces.length && !wallSurfaces.length) {
    for (const tag of ['lod2Solid', 'lod2MultiSurface', 'lod1Solid', 'lod1MultiSurface']) {
      const geom = findFirst(node, tag, STOP_BUILDING_PART)
      if (geom) {
        unclassifiedSurfaces.push(...extractExteriorPolygons(geom))
        if (unclassifiedSurfaces.length) break
      }
    }
  }

  const partNodes = findAll(node, 'BuildingPart')
  const parts = partNodes.map((pn, idx) => extractGmlBuilding(pn, `${id}-part-${idx + 1}`))

  const measuredHeight = heightNode ? parseFiniteNumber(heightNode.text) : undefined
  const storeys = storeysNode ? parseFiniteNumber(storeysNode.text) : undefined

  return {
    id,
    name: nameNode?.text.trim() || addressName,
    measuredHeight,
    roofTypeRaw: roofNode?.text.trim() || undefined,
    storeys,
    functionRaw: funcNode?.text.trim() || undefined,
    groundSurfaces,
    roofSurfaces,
    wallSurfaces,
    unclassifiedSurfaces,
    footprintHints,
    parts,
  }
}

function parseFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') {
    const n = Number(value.trim())
    return Number.isFinite(n) ? n : undefined
  }
  return undefined
}

function findSrsNameInXml(root: XmlNode): string | undefined {
  const envelope = findFirst(root, 'Envelope')
  if (envelope?.attrs.srsName) return envelope.attrs.srsName
  const stack: XmlNode[] = [root]
  let visited = 0
  while (stack.length && visited++ < 2000) {
    const curr = stack.pop()!
    if (curr.attrs.srsName) return curr.attrs.srsName
    for (let i = curr.children.length - 1; i >= 0; i--) stack.push(curr.children[i]!)
  }
  return undefined
}

// ---------------------------------------------------------------------------
// CityJSON 1.x / 2.0 Extraction
// ---------------------------------------------------------------------------

function lodRank(lod?: string | number): number {
  if (lod === undefined) return 0
  const n = Number(lod)
  return Number.isFinite(n) ? n : 0
}

function decodeCityJsonVertices(doc: CityJsonDocument): P3[] {
  const t = doc.transform
  if (!t) return doc.vertices.map((v): P3 => [v[0], v[1], v[2]])
  const [sx, sy, sz] = t.scale
  const [tx, ty, tz] = t.translate
  return doc.vertices.map((v): P3 => [v[0] * sx + tx, v[1] * sy + ty, v[2] * sz + tz])
}

function extractCityJsonSurfaces(
  geometries: readonly CityJsonGeometry[] | undefined,
  vertices: readonly P3[],
): { ground: P3[][]; roof: P3[][]; wall: P3[][]; unclassified: P3[][] } {
  const ground: P3[][] = []
  const roof: P3[][] = []
  const wall: P3[][] = []
  const unclassified: P3[][] = []
  if (!geometries?.length) return { ground, roof, wall, unclassified }

  // Prefer the highest-LoD geometry (e.g. LoD 2.2 over LoD 1.2).
  const ordered = [...geometries].sort((a, b) => lodRank(b.lod) - lodRank(a.lod))
  const chosen = ordered[0]!

  const pushSurface = (ringIndices: unknown, semIndex: unknown) => {
    if (!Array.isArray(ringIndices) || !ringIndices.length) return
    const outer = ringIndices[0]
    if (!Array.isArray(outer)) return
    const pts: P3[] = []
    for (const idx of outer) {
      if (typeof idx === 'number' && idx >= 0 && idx < vertices.length) {
        pts.push(vertices[idx]!)
      }
    }
    const clean = stripClosing3d(pts)
    if (clean.length < 3) return

    const semType =
      typeof semIndex === 'number' && chosen.semantics?.surfaces[semIndex]
        ? String(chosen.semantics.surfaces[semIndex]!.type)
        : undefined
    if (semType === 'GroundSurface') ground.push(clean)
    else if (semType === 'RoofSurface') roof.push(clean)
    else if (semType === 'WallSurface') wall.push(clean)
    else unclassified.push(clean)
  }

  const semValues = chosen.semantics?.values
  if (chosen.type === 'MultiSurface' || chosen.type === 'CompositeSurface') {
    for (let i = 0; i < chosen.boundaries.length; i++) {
      pushSurface(chosen.boundaries[i], Array.isArray(semValues) ? semValues[i] : undefined)
    }
  } else if (chosen.type === 'Solid') {
    for (let s = 0; s < chosen.boundaries.length; s++) {
      const shell = chosen.boundaries[s]
      if (!Array.isArray(shell)) continue
      const shellSem = Array.isArray(semValues) ? semValues[s] : undefined
      for (let i = 0; i < shell.length; i++) {
        pushSurface(shell[i], Array.isArray(shellSem) ? shellSem[i] : undefined)
      }
    }
  } else if (chosen.type === 'MultiSolid' || chosen.type === 'CompositeSolid') {
    for (let k = 0; k < chosen.boundaries.length; k++) {
      const solid = chosen.boundaries[k]
      if (!Array.isArray(solid)) continue
      const solidSem = Array.isArray(semValues) ? semValues[k] : undefined
      for (let s = 0; s < solid.length; s++) {
        const shell = solid[s]
        if (!Array.isArray(shell)) continue
        const shellSem = Array.isArray(solidSem) ? solidSem[s] : undefined
        for (let i = 0; i < shell.length; i++) {
          pushSurface(shell[i], Array.isArray(shellSem) ? shellSem[i] : undefined)
        }
      }
    }
  }

  return { ground, roof, wall, unclassified }
}

function mapBagRoofType(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim().toLowerCase()
  if (s === 'horizontal' || s === 'multiple horizontal') return 'flat'
  if (s === 'single sloped') return 'shed'
  // For generic "slanted", let the 3D normal analyzer decide gable vs hip vs mansard.
  return undefined
}

function extractCityJsonObject(
  id: string,
  obj: CityJsonObject,
  vertices: readonly P3[],
  parts: RawBuildingData[] = [],
): RawBuildingData {
  const attrs = obj.attributes ?? {}
  const { ground, roof, wall, unclassified } = extractCityJsonSurfaces(obj.geometry, vertices)

  const roofTypeRaw =
    typeof attrs.roofType === 'string' || typeof attrs.roofType === 'number'
      ? String(attrs.roofType)
      : mapBagRoofType(attrs.b3_dak_type)

  const groundZHint = parseFiniteNumber(attrs.b3_h_maaiveld)
  const topZHint = parseFiniteNumber(attrs.b3_h_dak_max)
  const eavesZHint = parseFiniteNumber(attrs.b3_h_dak_min)
  const measuredHeight =
    parseFiniteNumber(attrs.measuredHeight) ??
    (topZHint !== undefined && groundZHint !== undefined ? topZHint - groundZHint : undefined)

  const nameRaw = attrs.name ?? attrs.gml_name ?? attrs.identificatie
  const funcRaw = attrs.function ?? attrs.usage ?? attrs.gebruiksdoel

  return {
    id,
    name: typeof nameRaw === 'string' && nameRaw.trim() ? nameRaw.trim() : undefined,
    measuredHeight,
    roofTypeRaw,
    storeys: parseFiniteNumber(attrs.storeysAboveGround),
    functionRaw: funcRaw !== undefined && funcRaw !== null ? String(funcRaw) : undefined,
    groundSurfaces: ground,
    roofSurfaces: roof,
    wallSurfaces: wall,
    unclassifiedSurfaces: unclassified,
    footprintHints: [],
    groundZHint,
    eavesZHint,
    topZHint,
    parts,
  }
}

// ---------------------------------------------------------------------------
// Normalization & Conversion to GeoScene
// ---------------------------------------------------------------------------

function collectAllPoints(raws: readonly RawBuildingData[]): P3[] {
  const pts: P3[] = []
  const addPoly = (polys: readonly (readonly P3[])[]) => {
    for (const ring of polys) {
      for (const p of ring) pts.push(p)
    }
  }
  const visit = (b: RawBuildingData) => {
    addPoly(b.groundSurfaces)
    addPoly(b.roofSurfaces)
    addPoly(b.wallSurfaces)
    addPoly(b.unclassifiedSurfaces)
    addPoly(b.footprintHints)
    for (const part of b.parts) visit(part)
  }
  for (const b of raws) visit(b)
  return pts
}

function median(values: readonly number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

function classifyUnclassifiedSurfaces(b: RawBuildingData): void {
  if (!b.unclassifiedSurfaces.length) return
  let minZ = Infinity
  for (const ring of b.unclassifiedSurfaces) {
    for (const p of ring) {
      if (p[2] < minZ) minZ = p[2]
    }
  }
  for (const ring of b.unclassifiedSurfaces) {
    const n = polygonNormal3d(ring)
    if (n.area < 0.05) continue
    const avgZ = ring.reduce((s, p) => s + p[2], 0) / ring.length
    if (Math.abs(n.nz) >= 0.9 && avgZ <= minZ + 0.35) {
      b.groundSurfaces.push(ring)
    } else if (Math.abs(n.nz) > 0.12) {
      b.roofSurfaces.push(ring)
    } else {
      b.wallSurfaces.push(ring)
    }
  }
}

function estimateGroundZ(b: RawBuildingData): number | undefined {
  const gsZ: number[] = []
  for (const ring of b.groundSurfaces) {
    for (const p of ring) gsZ.push(p[2])
  }
  if (gsZ.length) {
    const min = Math.min(...gsZ)
    const max = Math.max(...gsZ)
    return max - min < 0.5 ? median(gsZ) : min
  }
  if (b.groundZHint !== undefined) return b.groundZHint

  const wsZ: number[] = []
  for (const ring of b.wallSurfaces) {
    for (const p of ring) wsZ.push(p[2])
  }
  if (wsZ.length) return Math.min(...wsZ)

  for (const part of b.parts) {
    const pz = estimateGroundZ(part)
    if (pz !== undefined) return pz
  }
  return undefined
}

function extractFootprint2d(b: RawBuildingData): P2[] {
  const to2d = (polys: readonly (readonly P3[])[]): P2[][] => polys.map((ring) => ring.map(([x, y]): P2 => [x, y]))

  if (b.groundSurfaces.length) {
    const merged = mergeFootprints(to2d(b.groundSurfaces))
    if (merged.length >= 3) return merged
  }
  if (b.footprintHints.length) {
    const merged = mergeFootprints(to2d(b.footprintHints))
    if (merged.length >= 3) return merged
  }
  if (b.roofSurfaces.length) {
    const merged = mergeFootprints(to2d(b.roofSurfaces))
    if (merged.length >= 3) return merged
  }
  if (b.wallSurfaces.length) {
    // Recover convex hull of wall base vertices as last-resort footprint.
    const pts: P2[] = []
    for (const ring of b.wallSurfaces) {
      for (const p of ring) pts.push([p[0], p[1]])
    }
    return convexHull2d(pts)
  }
  return []
}

function convexHull2d(points: readonly P2[]): P2[] {
  const pts = [...points].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]))
  if (pts.length < 3) return []
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: P2[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: P2[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return cleanPolygon([...lower, ...upper], 0.1, 0.02)
}

function resolveRoofTypeHint(raw?: string): Roof['type'] | undefined {
  if (!raw) return undefined
  return ADV_ROOF_TYPES[raw.trim()] ?? mapRoofType(raw)
}

function convertRawBuildingsToScene(
  raws: RawBuildingData[],
  srsHint: string | undefined,
  options: Lod2ImportOptions,
  warnings: string[],
): GeoScene {
  const defaultRoofSurface = options.roofSurface ?? options.defaultRoofSurface
  const defaultWallSurface = options.wallSurface ?? options.defaultWallSurface

  const allPts = collectAllPoints(raws)
  const crs = detectCrs(srsHint, allPts, options)

  // Compute projection origin (auto-center at median of building coordinates if not provided).
  const buildingCenters: P2[] = []
  for (const b of raws) {
    const pts = collectAllPoints([b])
    if (!pts.length) continue
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length
    buildingCenters.push([cx, cy])
  }

  let origin: GeoOrigin
  let projectPoint: (p: P3) => P3

  if (crs.kind === 'utm') {
    let zone = crs.utmZone ?? 32
    const utmCenters = buildingCenters.map(([x, y]) => {
      const norm = normalizeUtmPoint([x, y, 0], zone)
      zone = norm.zone
      return [norm.easting, norm.northing] as P2
    })
    let originLonLat: GeoLonLat
    if (options.origin?.lon !== undefined && options.origin?.lat !== undefined) {
      originLonLat = [options.origin.lon, options.origin.lat]
    } else if (utmCenters.length) {
      originLonLat = utmToWgs84(median(utmCenters.map((c) => c[0])), median(utmCenters.map((c) => c[1])), zone)
    } else {
      originLonLat = [0, 0]
    }
    origin = { lon: originLonLat[0], lat: originLonLat[1], elevation: options.origin?.elevation ?? 0 }
    projectPoint = (p: P3): P3 => {
      const norm = normalizeUtmPoint(p, zone)
      // Grid north differs from true north. Project before measuring footprints and roof planes.
      const [lx, ly] = wgs84ToLocal(utmToWgs84(norm.easting, norm.northing, norm.zone, origin.lat < 0), origin)
      return [lx, ly, roundMm(p[2])]
    }
  } else if (crs.kind === 'wgs84') {
    const toLonLat = (p: P3): GeoLonLat => (crs.swapLatLon && p[0] > 30 && p[1] < 25 ? [p[1], p[0]] : [p[0], p[1]])
    const lonLatCenters = buildingCenters.map(([x, y]) => toLonLat([x, y, 0]))
    const lon = options.origin?.lon ?? (lonLatCenters.length ? median(lonLatCenters.map((c) => c[0])) : 0)
    const lat = options.origin?.lat ?? (lonLatCenters.length ? median(lonLatCenters.map((c) => c[1])) : 0)
    origin = { lon, lat, elevation: options.origin?.elevation ?? 0 }
    projectPoint = (p: P3): P3 => {
      const [lx, ly] = wgs84ToLocal(toLonLat(p), origin)
      return [lx, ly, roundMm(p[2])]
    }
  } else {
    // Local metric (or unmapped projected CRS like RD New): auto-center if far from [0, 0] or no explicit origin.
    const medX = buildingCenters.length ? median(buildingCenters.map((c) => c[0])) : 0
    const medY = buildingCenters.length ? median(buildingCenters.map((c) => c[1])) : 0
    const keepOrigin =
      options.origin?.lon !== undefined &&
      options.origin?.lat !== undefined &&
      Math.abs(medX) <= 500 &&
      Math.abs(medY) <= 500
    const shiftX = keepOrigin ? 0 : medX
    const shiftY = keepOrigin ? 0 : medY
    origin = {
      lon: options.origin?.lon ?? 0,
      lat: options.origin?.lat ?? 0,
      elevation: options.origin?.elevation ?? 0,
    }
    projectPoint = (p: P3): P3 => [roundMm(p[0] - shiftX), roundMm(p[1] - shiftY), roundMm(p[2])]
  }

  // Project all polygons of every building and part into local metres.
  const projectBuilding = (b: RawBuildingData): RawBuildingData => {
    const projected: RawBuildingData = {
      ...b,
      groundSurfaces: b.groundSurfaces.map((r) => r.map(projectPoint)),
      roofSurfaces: b.roofSurfaces.map((r) => r.map(projectPoint)),
      wallSurfaces: b.wallSurfaces.map((r) => r.map(projectPoint)),
      unclassifiedSurfaces: b.unclassifiedSurfaces.map((r) => r.map(projectPoint)),
      footprintHints: b.footprintHints.map((r) => r.map(projectPoint)),
      parts: b.parts.map(projectBuilding),
    }
    classifyUnclassifiedSurfaces(projected)
    return projected
  }

  const localRaws = raws.map(projectBuilding)

  // Determine global reference elevation = minimum ground z across buildings so local z starts at 0.
  const buildingGroundZs = localRaws.map((b) => estimateGroundZ(b))
  const validGroundZs = buildingGroundZs.filter((z): z is number => z !== undefined && Number.isFinite(z))
  if (options.origin?.elevation === undefined && validGroundZs.length) {
    origin.elevation = roundCm(Math.min(...validGroundZs))
  }

  // Convert each RawBuildingData into a GeoBuilding.
  const buildings: GeoBuilding[] = []
  for (let i = 0; i < localRaws.length; i++) {
    const raw = localRaws[i]!
    const groundZ = buildingGroundZs[i] ?? origin.elevation
    const parentRoofHint = resolveRoofTypeHint(raw.roofTypeRaw)

    const geoParts: GeoBuildingPart[] = []
    const partFootprints: P2[][] = []
    for (const part of raw.parts) {
      const partGroundZ = estimateGroundZ(part) ?? groundZ
      const fp = extractFootprint2d(part)
      if (fp.length < 3) continue
      partFootprints.push(fp)
      const partHint = resolveRoofTypeHint(part.roofTypeRaw) ?? parentRoofHint
      const partRoofAnalysis = analyzeRoofSurfaces(part.roofSurfaces, partGroundZ, partHint, defaultRoofSurface)
      const partRoof: GeoRoofSpec | undefined =
        partRoofAnalysis?.roof ??
        (partHint ? { type: partHint, ...(defaultRoofSurface ? { surface: defaultRoofSurface } : {}) } : undefined)
      const minHeight = roundCm(Math.max(0, partGroundZ - groundZ))
      const topRel = partRoofAnalysis
        ? roundCm(partRoofAnalysis.topZ - groundZ)
        : part.measuredHeight !== undefined
          ? roundCm(minHeight + part.measuredHeight)
          : part.topZHint !== undefined
            ? roundCm(part.topZHint - groundZ)
            : undefined

      geoParts.push({
        footprint: fp,
        ...(minHeight > 0.05 ? { minHeight } : {}),
        ...(topRel !== undefined && topRel > 0.5 ? { height: topRel } : {}),
        ...(part.storeys !== undefined && part.storeys >= 1 ? { floors: Math.round(part.storeys) } : {}),
        ...(partRoof ? { roof: partRoof } : {}),
        ...(defaultWallSurface ? { wallSurface: defaultWallSurface } : {}),
        ...(defaultRoofSurface ? { roofSurface: defaultRoofSurface } : {}),
      })
    }

    // Build main footprint: parent's own footprint, or merged union of parts' footprints.
    let footprint = extractFootprint2d(raw)
    if (footprint.length < 3 && partFootprints.length) {
      footprint = mergeFootprints(partFootprints)
    }
    if (footprint.length < 3) {
      warnings.push(`Skipped LoD2 building "${raw.id}" without a valid footprint`)
      continue
    }

    // Analyze roof surfaces (parent's own, or combined from parts if parent has none).
    const roofPolys = raw.roofSurfaces.length ? raw.roofSurfaces : raw.parts.flatMap((p) => p.roofSurfaces)
    const roofAnalysis = analyzeRoofSurfaces(roofPolys, groundZ, parentRoofHint, defaultRoofSurface)
    const roof: GeoRoofSpec | undefined =
      roofAnalysis?.roof ??
      (parentRoofHint
        ? { type: parentRoofHint, ...(defaultRoofSurface ? { surface: defaultRoofSurface } : {}) }
        : undefined)

    const eavesFromHint = raw.eavesZHint !== undefined ? roundCm(Math.max(0, raw.eavesZHint - groundZ)) : undefined
    const topFromHint = raw.topZHint !== undefined ? roundCm(Math.max(0, raw.topZHint - groundZ)) : undefined

    const eaves = roofAnalysis?.roof.eaves ?? eavesFromHint
    const height =
      roofAnalysis && roofAnalysis.roof.top !== undefined && roofAnalysis.roof.top > 0.5
        ? roofAnalysis.roof.top
        : raw.measuredHeight !== undefined && raw.measuredHeight > 0.5
          ? roundCm(raw.measuredHeight)
          : topFromHint

    const use = mapAdvFunction(raw.functionRaw)
    const localGround = roundCm(Math.max(0, groundZ - origin.elevation))

    buildings.push({
      id: raw.id,
      ...(raw.name ? { name: raw.name } : {}),
      footprint,
      ground: localGround,
      ...(height !== undefined ? { height } : {}),
      ...(eaves !== undefined && eaves > 0.5 ? { eaves } : {}),
      ...(raw.storeys !== undefined && raw.storeys >= 1 ? { floors: Math.round(raw.storeys) } : {}),
      ...(geoParts.length ? { parts: geoParts } : {}),
      ...(roof ? { roof } : {}),
      ...(defaultWallSurface ? { wallSurface: defaultWallSurface } : {}),
      ...(defaultRoofSurface ? { roofSurface: defaultRoofSurface } : {}),
      ...(use ? { use } : {}),
    })
  }

  return {
    origin,
    buildings,
    ways: options.ways ? [...options.ways] : [],
    open: options.open ? [...options.open] : [],
    ...(warnings.length ? { warnings } : {}),
  }
}

// ---------------------------------------------------------------------------
// Public Importer Functions
// ---------------------------------------------------------------------------

/** Parse a CityGML 1.0 or 2.0 XML document (e.g. German Open LoD2) into a normalized `GeoScene`. */
export function parseCityGml(xml: string, options: Lod2ImportOptions = {}): GeoScene {
  const warnings: string[] = []
  const root = parseXml(xml)
  const srsHint = findSrsNameInXml(root)
  const buildingNodes = findAll(root, 'Building')
  const raws = buildingNodes.map((node, idx) => extractGmlBuilding(node, `lod2-${idx + 1}`))
  if (!raws.length) warnings.push('No CityGML Building elements found in input')
  return convertRawBuildingsToScene(raws, srsHint, options, warnings)
}

/** Parse a CityJSON 1.x or 2.0 document (object or JSON string) into a normalized `GeoScene`. */
export function parseCityJson(input: string | CityJsonDocument, options: Lod2ImportOptions = {}): GeoScene {
  const warnings: string[] = []
  const doc: CityJsonDocument = typeof input === 'string' ? (JSON.parse(input) as CityJsonDocument) : input
  const vertices = decodeCityJsonVertices(doc)
  const objects = doc.CityObjects ?? {}

  // Map BuildingPart parents via both `children` and `parents` links.
  const childMap = new Map<string, Set<string>>()
  const attachedParts = new Set<string>()
  for (const [id, obj] of Object.entries(objects)) {
    if (obj.type === 'Building' && obj.children?.length) {
      const set = childMap.get(id) ?? new Set<string>()
      for (const cid of obj.children) {
        if (objects[cid]?.type === 'BuildingPart') {
          set.add(cid)
          attachedParts.add(cid)
        }
      }
      childMap.set(id, set)
    }
    if (obj.type === 'BuildingPart' && obj.parents?.length) {
      for (const pid of obj.parents) {
        if (objects[pid]?.type === 'Building') {
          const set = childMap.get(pid) ?? new Set<string>()
          set.add(id)
          childMap.set(pid, set)
          attachedParts.add(id)
        }
      }
    }
  }

  const raws: RawBuildingData[] = []
  for (const [id, obj] of Object.entries(objects)) {
    if (obj.type === 'Building') {
      const partIds = [...(childMap.get(id) ?? [])]
      const parts = partIds.map((pid) => extractCityJsonObject(pid, objects[pid]!, vertices))
      raws.push(extractCityJsonObject(id, obj, vertices, parts))
    }
  }
  // Include orphan BuildingParts that had no parent Building object in the document.
  for (const [id, obj] of Object.entries(objects)) {
    if (obj.type === 'BuildingPart' && !attachedParts.has(id)) {
      raws.push(extractCityJsonObject(id, obj, vertices))
    }
  }

  if (!raws.length) warnings.push('No CityJSON Building objects found in input')
  return convertRawBuildingsToScene(raws, doc.metadata?.referenceSystem, options, warnings)
}

/** Auto-detect CityGML XML or CityJSON (string or object) and parse into a normalized `GeoScene`. */
export function parseLod2(input: string | CityJsonDocument, options: Lod2ImportOptions = {}): GeoScene {
  if (typeof input !== 'string') return parseCityJson(input, options)
  const trimmed = input.trimStart()
  if (trimmed.startsWith('{')) return parseCityJson(trimmed, options)
  return parseCityGml(input, options)
}

/** Import German Open LoD2 (CityGML or CityJSON) into a validated formhouse `Scenery` and standalone `House` list. */
export function importLod2(input: string | CityJsonDocument, options: Lod2ImportOptions = {}): GeoImportResult {
  const scene = parseLod2(input, options)
  const mergedOptions: ImportOptions = {
    ...options,
    ...((options.roofSurface ?? options.defaultRoofSurface)
      ? { roofSurface: options.roofSurface ?? options.defaultRoofSurface }
      : {}),
    ...((options.wallSurface ?? options.defaultWallSurface)
      ? { wallSurface: options.wallSurface ?? options.defaultWallSurface }
      : {}),
  }
  return buildGeoScenery(scene, mergedOptions)
}
