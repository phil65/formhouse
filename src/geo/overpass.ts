/** Pure OpenStreetMap Overpass JSON importer and Overpass QL query builder (zero network, zero fs). */
import { middleIn, pointInPolygon } from '../house/plan.js'
import type { P2, Rect, Surface } from '../house/schema.js'
import type { Side, WaterSaid, WaterWords } from '../scenery/water/words.js'
import {
  bboxCenter,
  clamp,
  cleanPolygon,
  clipPolygon,
  dist,
  mapRoofType,
  normalizeAngle,
  normalizeSurface,
  pointsBounds,
  polygonArea,
  roundCm,
  roundMm,
  wgs84ToLocal,
} from './project.js'
import { buildGeoScenery } from './scenery.js'
import type {
  GeoBbox,
  GeoBuilding,
  GeoBuildingPart,
  GeoCanal,
  GeoImportResult,
  GeoLonLat,
  GeoOpen,
  GeoOrigin,
  GeoRoofSpec,
  GeoScene,
  GeoWay,
  GeoWayKind,
  ImportOptions,
  RequestSpec,
} from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI
const COORD_EPS = 1e-6
const CLOSE_EPS = 1e-5
const DEFAULT_STOREY_HEIGHT = 3.0

export const OVERPASS_DEFAULT_ENDPOINT = 'https://overpass-api.de/api/interpreter'

export interface OverpassCoord {
  lat: number
  lon: number
}

export interface OverpassNode {
  type: 'node'
  id: number
  lat: number
  lon: number
  tags?: Record<string, string>
}

export interface OverpassWay {
  type: 'way'
  id: number
  nodes?: number[]
  geometry?: OverpassCoord[]
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number }
  center?: OverpassCoord
  tags?: Record<string, string>
}

export interface OverpassRelationMember {
  type: 'node' | 'way' | 'relation'
  ref: number
  role?: string
  lat?: number
  lon?: number
  geometry?: OverpassCoord[]
}

export interface OverpassRelation {
  type: 'relation'
  id: number
  members?: OverpassRelationMember[]
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number }
  center?: OverpassCoord
  tags?: Record<string, string>
}

export type OverpassElement = OverpassNode | OverpassWay | OverpassRelation

export interface OverpassResponse {
  version?: number
  generator?: string
  osm3s?: Record<string, unknown>
  elements: OverpassElement[]
}

export interface OverpassQueryOptions {
  /** Overpass API endpoint URL (default OVERPASS_DEFAULT_ENDPOINT). */
  endpoint?: string
  /** Query timeout in seconds (default 25). */
  timeout?: number
  /** Geometry output mode: 'geom' (`out geom;`) or 'body' (`out body; >; out skel qt;`). Default 'geom'. */
  outputMode?: 'geom' | 'body'
  /** Include building and building:part elements (default true). */
  buildings?: boolean
  /** Include highway elements (default true). */
  roads?: boolean
  /** Include squares, parks, gardens and greens (default true). */
  openSpaces?: boolean
  /** Include waterways, natural=water and natural=coastline (default true). */
  water?: boolean
  /** Include natural=tree, natural=wood and landuse=forest (default true). */
  trees?: boolean
}

export interface OverpassImportOptions extends ImportOptions {
  /** Optional bounding box [west, south, east, north] used as fallback projection origin center. */
  bbox?: GeoBbox
}

const COMPASS_BEARINGS: Record<string, number> = {
  n: 0,
  north: 0,
  nne: 22.5,
  ne: 45,
  northeast: 45,
  ene: 67.5,
  e: 90,
  east: 90,
  ese: 112.5,
  se: 135,
  southeast: 135,
  sse: 157.5,
  s: 180,
  south: 180,
  ssw: 202.5,
  sw: 225,
  southwest: 225,
  wsw: 247.5,
  w: 270,
  west: 270,
  wnw: 292.5,
  nw: 315,
  northwest: 315,
  nnw: 337.5,
}

const HIGHWAY_SPEC: Record<string, { kind: GeoWayKind; wide: number; label: string }> = {
  trunk: { kind: 'street', wide: 9.5, label: 'Main Road' },
  trunk_link: { kind: 'street', wide: 7.5, label: 'Main Road' },
  primary: { kind: 'street', wide: 9.0, label: 'Main Street' },
  primary_link: { kind: 'street', wide: 7.0, label: 'Main Street' },
  secondary: { kind: 'street', wide: 7.5, label: 'High Street' },
  secondary_link: { kind: 'street', wide: 6.0, label: 'High Street' },
  tertiary: { kind: 'street', wide: 6.5, label: 'Street' },
  tertiary_link: { kind: 'street', wide: 5.5, label: 'Street' },
  residential: { kind: 'street', wide: 5.5, label: 'Street' },
  unclassified: { kind: 'lane', wide: 5.0, label: 'Lane' },
  living_street: { kind: 'lane', wide: 4.5, label: 'Lane' },
  pedestrian: { kind: 'lane', wide: 4.0, label: 'Walk' },
  service: { kind: 'alley', wide: 3.5, label: 'Alley' },
  track: { kind: 'alley', wide: 3.0, label: 'Track' },
  cycleway: { kind: 'footpath', wide: 2.5, label: 'Cycleway' },
  footway: { kind: 'footpath', wide: 2.0, label: 'Footpath' },
  path: { kind: 'footpath', wide: 2.0, label: 'Path' },
  steps: { kind: 'stairs', wide: 2.5, label: 'Steps' },
}

const GREEN_LEISURE = new Set(['park', 'garden', 'common'])
const GREEN_LANDUSE = new Set(['village_green', 'grass', 'recreation_ground'])
const CANAL_WATERWAYS: Record<string, number> = {
  canal: 10,
  stream: 3.5,
  ditch: 2.2,
}

/**
 * Parse an OSM length value (metric or imperial) into metres.
 * Supports `"12"`, `"12.5 m"`, `"12,5m"`, `"35 ft"`, `"35'6\""`, `"1200 cm"`, `"500 mm"`, etc.
 */
export function parseOsmLength(raw?: string): number | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim().replace(/(\d),(\d)/g, '$1.$2')
  if (!s) return undefined

  // Feet and optional inches: e.g. 35'6", 35' 6.5", 12'
  const ftIn = /^(\d+(?:\.\d+)?)\s*['′]\s*(?:(\d+(?:\.\d+)?)\s*["″]?)?$/.exec(s)
  if (ftIn) {
    const feet = Number(ftIn[1])
    const inches = ftIn[2] ? Number(ftIn[2]) : 0
    if (!Number.isFinite(feet) || !Number.isFinite(inches)) return undefined
    return roundMm(feet * 0.3048 + inches * 0.0254)
  }

  // Inches only with double quote: e.g. 120"
  const inOnly = /^(\d+(?:\.\d+)?)\s*["″]$/.exec(s)
  if (inOnly) {
    const inches = Number(inOnly[1])
    return Number.isFinite(inches) ? roundMm(inches * 0.0254) : undefined
  }

  const m =
    /^(\d+(?:\.\d+)?)\s*(m|meter|meters|metre|metres|cm|mm|km|ft|foot|feet|yd|yard|yards|in|inch|inches)?$/i.exec(s)
  if (!m) return undefined
  const value = Number(m[1])
  if (!Number.isFinite(value) || value < 0) return undefined

  const unit = (m[2] ?? 'm').toLowerCase()
  switch (unit) {
    case 'm':
    case 'meter':
    case 'meters':
    case 'metre':
    case 'metres':
      return roundMm(value)
    case 'cm':
      return roundMm(value * 0.01)
    case 'mm':
      return roundMm(value * 0.001)
    case 'km':
      return roundMm(value * 1000)
    case 'ft':
    case 'foot':
    case 'feet':
      return roundMm(value * 0.3048)
    case 'yd':
    case 'yard':
    case 'yards':
      return roundMm(value * 0.9144)
    case 'in':
    case 'inch':
    case 'inches':
      return roundMm(value * 0.0254)
    default:
      return undefined
  }
}

/**
 * Parse an OSM compass or degree direction (0 = north clockwise) into a formhouse world direction angle
 * in `[0, 360)` where 0 = south, 90 = east, 180 = north, 270 = west.
 */
export function parseOsmDirection(raw?: string): number | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined

  const compact = trimmed.toLowerCase().replace(/[\s_-]+/g, '')
  const compass = COMPASS_BEARINGS[compact]
  if (compass !== undefined) {
    return roundCm((((180 - compass) % 360) + 360) % 360)
  }

  const numMatch = /^([+-]?\d+(?:[.,]\d+)?)\s*(?:°|deg)?$/i.exec(trimmed)
  if (!numMatch) return undefined
  const bearing = Number(numMatch[1]!.replace(',', '.'))
  if (!Number.isFinite(bearing)) return undefined
  return roundCm((((180 - bearing) % 360) + 360) % 360)
}

function parsePositiveNumber(raw?: string): number | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim().replace(/(\d),(\d)/g, '$1.$2')
  const m = /^(\d+(?:\.\d+)?)\s*(?:°|deg)?$/i.exec(s)
  if (!m) return undefined
  const n = Number(m[1])
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function parseSignedNumber(raw?: string): number | undefined {
  if (typeof raw !== 'string') return undefined
  const n = Number(raw.trim().replace(',', '.'))
  return Number.isFinite(n) ? n : undefined
}

function coordsEqual(a: GeoLonLat, b: GeoLonLat, eps = COORD_EPS): boolean {
  return Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps
}

function resolveWayCoords(way: OverpassWay, nodeMap: Map<number, GeoLonLat>): GeoLonLat[] {
  if (way.geometry?.length) {
    const out: GeoLonLat[] = []
    for (const pt of way.geometry) {
      if (pt && Number.isFinite(pt.lon) && Number.isFinite(pt.lat)) out.push([pt.lon, pt.lat])
    }
    return out
  }
  if (way.nodes?.length) {
    const out: GeoLonLat[] = []
    for (const id of way.nodes) {
      const pt = nodeMap.get(id)
      if (pt) out.push(pt)
    }
    return out
  }
  return []
}

function resolveMemberCoords(
  member: OverpassRelationMember,
  wayMap: Map<number, OverpassWay>,
  nodeMap: Map<number, GeoLonLat>,
): GeoLonLat[] {
  if (member.type !== 'way') return []
  if (member.geometry?.length) {
    const out: GeoLonLat[] = []
    for (const pt of member.geometry) {
      if (pt && Number.isFinite(pt.lon) && Number.isFinite(pt.lat)) out.push([pt.lon, pt.lat])
    }
    return out
  }
  const way = wayMap.get(member.ref)
  return way ? resolveWayCoords(way, nodeMap) : []
}

/** Stitch multi-way outer boundary segments of an OSM multipolygon relation into closed rings. */
function stitchOuterRings(segments: GeoLonLat[][]): GeoLonLat[][] {
  const rings: GeoLonLat[][] = []
  const pool: GeoLonLat[][] = []

  for (const seg of segments) {
    if (seg.length < 2) continue
    if (seg.length >= 4 && coordsEqual(seg[0]!, seg.at(-1)!)) {
      rings.push(seg)
    } else {
      pool.push([...seg])
    }
  }

  while (pool.length > 0) {
    let chain = pool.shift()!
    let extended = true
    while (extended) {
      extended = false
      if (chain.length >= 4 && coordsEqual(chain[0]!, chain.at(-1)!)) break
      const head = chain[0]!
      const tail = chain.at(-1)!
      for (let i = 0; i < pool.length; i++) {
        const seg = pool[i]!
        const first = seg[0]!
        const last = seg.at(-1)!
        if (coordsEqual(tail, first)) {
          chain = [...chain, ...seg.slice(1)]
        } else if (coordsEqual(tail, last)) {
          chain = [...chain, ...seg.slice(0, -1).reverse()]
        } else if (coordsEqual(head, last)) {
          chain = [...seg.slice(0, -1), ...chain]
        } else if (coordsEqual(head, first)) {
          chain = [...seg.slice(1).reverse(), ...chain]
        } else {
          continue
        }
        pool.splice(i, 1)
        extended = true
        break
      }
    }
    if (chain.length >= 4 && coordsEqual(chain[0]!, chain.at(-1)!, CLOSE_EPS)) {
      rings.push(chain)
    }
  }

  return rings
}

function resolveRelationOuterRings(
  rel: OverpassRelation,
  wayMap: Map<number, OverpassWay>,
  nodeMap: Map<number, GeoLonLat>,
): GeoLonLat[][] {
  if (!rel.members?.length) return []
  const outerSegments: GeoLonLat[][] = []
  for (const member of rel.members) {
    if (member.type !== 'way') continue
    if (member.role && member.role !== 'outer') continue
    const coords = resolveMemberCoords(member, wayMap, nodeMap)
    if (coords.length >= 2) outerSegments.push(coords)
  }
  return stitchOuterRings(outerSegments)
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

function averageLonLat(coords: readonly GeoLonLat[]): GeoLonLat | undefined {
  if (!coords.length) return undefined
  let sumLon = 0
  let sumLat = 0
  for (const [lon, lat] of coords) {
    sumLon += lon
    sumLat += lat
  }
  return [sumLon / coords.length, sumLat / coords.length]
}

function resolveOrigin(
  elements: readonly OverpassElement[],
  nodeMap: Map<number, GeoLonLat>,
  wayMap: Map<number, OverpassWay>,
  options: OverpassImportOptions,
): GeoOrigin {
  const elevation = options.origin?.elevation ?? 0
  if (options.origin?.lon !== undefined && options.origin?.lat !== undefined) {
    return { lon: options.origin.lon, lat: options.origin.lat, elevation }
  }
  if (options.bbox) {
    const [lon, lat] = bboxCenter(options.bbox)
    return {
      lon: options.origin?.lon ?? lon,
      lat: options.origin?.lat ?? lat,
      elevation,
    }
  }

  const featureCenters: GeoLonLat[] = []
  const allCoords: GeoLonLat[] = []

  for (const el of elements) {
    if (el.type === 'node') {
      if (!Number.isFinite(el.lon) || !Number.isFinite(el.lat)) continue
      const pt: GeoLonLat = [el.lon, el.lat]
      allCoords.push(pt)
      if (el.tags && Object.keys(el.tags).length > 0) featureCenters.push(pt)
    } else if (el.type === 'way') {
      const coords = resolveWayCoords(el, nodeMap)
      const avg = averageLonLat(coords)
      if (avg) {
        allCoords.push(avg)
        if (
          el.tags &&
          (el.tags.building || el.tags['building:part'] || el.tags.highway || el.tags.place === 'square')
        ) {
          featureCenters.push(avg)
        }
      } else if (el.center && Number.isFinite(el.center.lon) && Number.isFinite(el.center.lat)) {
        const pt: GeoLonLat = [el.center.lon, el.center.lat]
        allCoords.push(pt)
        featureCenters.push(pt)
      }
    } else if (el.type === 'relation') {
      const rings = resolveRelationOuterRings(el, wayMap, nodeMap)
      const pts = rings.flat()
      const avg = averageLonLat(pts)
      if (avg) {
        allCoords.push(avg)
        if (el.tags && (el.tags.building || el.tags['building:part'] || el.tags.place === 'square')) {
          featureCenters.push(avg)
        }
      } else if (el.center && Number.isFinite(el.center.lon) && Number.isFinite(el.center.lat)) {
        const pt: GeoLonLat = [el.center.lon, el.center.lat]
        allCoords.push(pt)
        featureCenters.push(pt)
      }
    }
  }

  const sample = featureCenters.length ? featureCenters : allCoords
  if (!sample.length) {
    return { lon: options.origin?.lon ?? 0, lat: options.origin?.lat ?? 0, elevation }
  }
  const lon = median(sample.map((p) => p[0]))
  const lat = median(sample.map((p) => p[1]))
  return {
    lon: options.origin?.lon ?? lon,
    lat: options.origin?.lat ?? lat,
    elevation,
  }
}

function rotatePoint([x, y]: P2, angleDeg: number): P2 {
  const rad = angleDeg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s, x * s + y * c]
}

/** World angle (degrees CCW from east) of a polygon's longer OBB axis. */
function longerAxisAngle(ring: readonly P2[]): number {
  let bestAngle = 0
  let bestArea = Infinity
  let bestLonger = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!
    const b = ring[(i + 1) % ring.length]!
    if (dist(a, b) < 0.2) continue
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * RAD
    const rotated = ring.map((p) => rotatePoint(p, -angle))
    const [w, s, e, n] = pointsBounds(rotated)
    const width = e - w
    const depth = n - s
    const boxArea = width * depth
    if (boxArea < bestArea - 1e-4) {
      bestArea = boxArea
      bestAngle = angle
      bestLonger = width >= depth ? angle : angle + 90
    }
  }
  return normalizeAngle(bestLonger || bestAngle)
}

function polygonCentroid(ring: readonly P2[]): P2 {
  let areaSum = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!
    const [x1, y1] = ring[(i + 1) % ring.length]!
    const cross = x0 * y1 - x1 * y0
    areaSum += cross
    cx += (x0 + x1) * cross
    cy += (y0 + y1) * cross
  }
  if (Math.abs(areaSum) < 1e-6) {
    let sx = 0
    let sy = 0
    for (const [x, y] of ring) {
      sx += x
      sy += y
    }
    return [sx / ring.length, sy / ring.length]
  }
  return [cx / (3 * areaSum), cy / (3 * areaSum)]
}

function isUndergroundOrExcluded(tags: Record<string, string>): boolean {
  if (tags.location?.trim().toLowerCase() === 'underground') return true
  const layer = parseSignedNumber(tags.layer)
  if (tags.tunnel && tags.tunnel.toLowerCase() !== 'no' && (layer === undefined || layer < 0)) return true
  return false
}

function isBuildingElement(tags: Record<string, string>): boolean {
  const b = tags.building?.trim().toLowerCase()
  if (!b || b === 'no') return false
  return !isUndergroundOrExcluded(tags)
}

function isBuildingPartElement(tags: Record<string, string>): boolean {
  if (isBuildingElement(tags)) return false
  const part = tags['building:part']?.trim().toLowerCase()
  if (!part || part === 'no') return false
  return !isUndergroundOrExcluded(tags)
}

function isWayExcluded(tags: Record<string, string>): boolean {
  if (tags.tunnel && tags.tunnel.trim().toLowerCase() !== 'no') return true
  if (tags.indoor?.trim().toLowerCase() === 'yes') return true
  if (tags.location?.trim().toLowerCase() === 'underground') return true
  if (tags.waterway?.trim() && tags.covered?.trim().toLowerCase() === 'yes') return true
  if (tags.footway && /^(sidewalk|crossing|traffic_island)$/.test(tags.footway.trim().toLowerCase())) return true
  if (
    tags.highway?.trim().toLowerCase() === 'service' &&
    tags.service &&
    /^(parking_aisle|driveway|drive-through|emergency_access)$/.test(tags.service.trim().toLowerCase())
  ) {
    return true
  }
  const layer = parseSignedNumber(tags.layer)
  return layer !== undefined && layer < 0
}

function extractBuildingName(tags: Record<string, string>): string | undefined {
  const name = tags.name?.trim()
  if (name) return name
  const street = tags['addr:street']?.trim()
  const houseNumber = tags['addr:housenumber']?.trim()
  if (street && houseNumber) return `${street} ${houseNumber}`
  if (street) return street
  return undefined
}

function extractBuildingUse(tags: Record<string, string>): string | undefined {
  const shop = tags.shop?.trim().toLowerCase()
  if (shop && shop !== 'no') return 'retail'
  const amenity = tags.amenity?.trim().toLowerCase()
  if (amenity && amenity !== 'no') return amenity
  const office = tags.office?.trim().toLowerCase()
  if (office && office !== 'no') return 'office'
  const b = tags.building?.trim().toLowerCase()
  if (b && b !== 'yes' && b !== 'no') return b
  const part = tags['building:part']?.trim().toLowerCase()
  if (part && part !== 'yes' && part !== 'no') return part
  return undefined
}

interface ParsedBuildingAttrs {
  name?: string
  height?: number
  minHeight?: number
  eaves?: number
  floors?: number
  roof?: GeoRoofSpec
  wallSurface?: Surface
  roofSurface?: Surface
  use?: string
}

function parseBuildingAttrs(
  tags: Record<string, string>,
  footprint: readonly P2[],
  options: OverpassImportOptions,
): ParsedBuildingAttrs {
  const storeyHeight = clamp(options.storeyHeight ?? DEFAULT_STOREY_HEIGHT, 2.4, 4.5)
  const height = parseOsmLength(tags.height ?? tags['building:height'])
  const minHeight = parseOsmLength(tags.min_height ?? tags['building:min_height'])
  const floors = parsePositiveNumber(tags['building:levels'])
  const roofLevels = parsePositiveNumber(tags['roof:levels'])
  const roofHeight = parseOsmLength(tags['roof:height'])
  const roofType = mapRoofType(tags['roof:shape'])
  const roofAngle = parsePositiveNumber(tags['roof:angle'])
  const roofDirection = parseOsmDirection(tags['roof:direction'])
  const roofOrientation = tags['roof:orientation']?.trim().toLowerCase()

  const wallMat = tags['building:facade:material'] ?? tags['building:material']
  const wallCol = tags['building:facade:colour'] ?? tags['building:colour'] ?? tags['building:color']
  const wallSurface =
    wallMat || wallCol ? normalizeSurface(wallMat, wallCol, options.wallSurface ?? 'plaster:#ece6da') : undefined

  const roofMat = tags['roof:material']
  const roofCol = tags['roof:colour'] ?? tags['roof:color']
  const roofSurface =
    roofMat || roofCol ? normalizeSurface(roofMat, roofCol, options.roofSurface ?? 'terracotta') : undefined

  const effectiveRoofHeight = roofHeight ?? (roofLevels ? roundCm(roofLevels * 2.5) : undefined)
  let eaves: number | undefined
  if (height !== undefined && roofType === 'flat') {
    eaves = height
  } else if (height !== undefined && effectiveRoofHeight !== undefined && height > effectiveRoofHeight + 1.5) {
    eaves = roundCm(height - effectiveRoofHeight)
  }

  const hasRoofTags = Boolean(
    roofType ||
    roofAngle !== undefined ||
    effectiveRoofHeight !== undefined ||
    roofDirection !== undefined ||
    roofOrientation === 'along' ||
    roofOrientation === 'across' ||
    roofSurface,
  )

  let roof: GeoRoofSpec | undefined
  if (hasRoofTags) {
    const resolvedType = roofType ?? 'gable'
    roof = { type: resolvedType }
    if (roofAngle !== undefined && resolvedType !== 'flat') {
      roof.pitch = roundCm(clamp(roofAngle, 0, 72))
    }
    if (eaves !== undefined) {
      roof.eaves = eaves
    }
    if (resolvedType !== 'flat') {
      if (height !== undefined) {
        roof.top = height
      } else if (effectiveRoofHeight !== undefined && floors !== undefined) {
        const baseEaves = roundCm(floors * storeyHeight)
        roof.eaves = baseEaves
        roof.top = roundCm(baseEaves + effectiveRoofHeight)
      }
    }
    if (roofDirection !== undefined) {
      if (resolvedType === 'shed') {
        roof.fallAngle = roofDirection
      } else if (resolvedType !== 'flat') {
        roof.ridgeAngle = normalizeAngle(roofDirection)
      }
    } else if (roofOrientation === 'across' && resolvedType !== 'flat') {
      roof.ridgeAngle = normalizeAngle(longerAxisAngle(footprint) + 90)
    }
    if (roofSurface) {
      roof.surface = roofSurface
    }
  }

  return {
    ...(extractBuildingName(tags) ? { name: extractBuildingName(tags) } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(minHeight !== undefined ? { minHeight } : {}),
    ...(eaves !== undefined ? { eaves } : {}),
    ...(floors !== undefined ? { floors } : {}),
    ...(roof ? { roof } : {}),
    ...(wallSurface ? { wallSurface } : {}),
    ...(roofSurface ? { roofSurface } : {}),
    ...(extractBuildingUse(tags) ? { use: extractBuildingUse(tags) } : {}),
  }
}

function detectSide(points: readonly P2[]): Side | true {
  if (!points.length) return true
  let sx = 0
  let sy = 0
  for (const [x, y] of points) {
    sx += x
    sy += y
  }
  const ax = sx / points.length
  const ay = sy / points.length
  if (Math.abs(ax) < 1e-3 && Math.abs(ay) < 1e-3) return true
  if (Math.abs(ax) > Math.abs(ay)) return ax > 0 ? 'east' : 'west'
  return ay > 0 ? 'north' : 'south'
}

function cleanWaterName(raw?: string): string | true {
  const trimmed = raw?.trim().slice(0, 60)
  return trimmed && /\S/.test(trimmed) ? trimmed : true
}

function classifyOpenSpace(tags: Record<string, string>): GeoOpen['is'] | undefined {
  if (tags.place?.trim().toLowerCase() === 'square') return 'square'
  if (tags.highway?.trim().toLowerCase() === 'pedestrian' && tags.area?.trim().toLowerCase() === 'yes') {
    return 'square'
  }
  const leisure = tags.leisure?.trim().toLowerCase()
  if (leisure && GREEN_LEISURE.has(leisure)) return 'green'
  const landuse = tags.landuse?.trim().toLowerCase()
  if (landuse && GREEN_LANDUSE.has(landuse)) return 'green'
  return undefined
}

function isWoodland(tags: Record<string, string>): boolean {
  return tags.natural?.trim().toLowerCase() === 'wood' || tags.landuse?.trim().toLowerCase() === 'forest'
}

interface PendingPart {
  id: string
  footprint: P2[]
  attrs: ParsedBuildingAttrs
}

/**
 * Parse an Overpass JSON response (`out geom;` or `out body; >; out skel qt;`) into a normalized `GeoScene`.
 * Performs zero network or filesystem I/O.
 */
export function parseOverpass(data: OverpassResponse, options: OverpassImportOptions = {}): GeoScene {
  const elements = Array.isArray(data?.elements) ? data.elements : []
  const warnings: string[] = []

  const nodeMap = new Map<number, GeoLonLat>()
  const wayMap = new Map<number, OverpassWay>()
  for (const el of elements) {
    if (el.type === 'node' && Number.isFinite(el.lon) && Number.isFinite(el.lat)) {
      nodeMap.set(el.id, [el.lon, el.lat])
    } else if (el.type === 'way') {
      wayMap.set(el.id, el)
    }
  }

  const origin = resolveOrigin(elements, nodeMap, wayMap, options)
  const size = clamp(options.size ?? 340, 100, 400)
  const half = size / 2
  const sceneRect: Rect = [-half, -half, half, half]

  const projectRing = (coords: readonly GeoLonLat[]): P2[] =>
    cleanPolygon(
      coords.map((pt) => wgs84ToLocal(pt, origin)),
      0.15,
      0.03,
    )

  const projectLine = (coords: readonly GeoLonLat[]): P2[] => coords.map((pt) => wgs84ToLocal(pt, origin))

  const buildings: GeoBuilding[] = []
  const pendingParts: PendingPart[] = []
  const ways: GeoWay[] = []
  const open: GeoOpen[] = []
  const canals: GeoCanal[] = []
  const waterWords: WaterWords = {}
  const coastlinePoints: P2[] = []
  let treeCount = 0

  // Track member ways already consumed by multipolygon relations of the same kind so we don't duplicate them.
  const consumedBuildingWays = new Set<number>()
  const consumedOpenWays = new Set<number>()
  const consumedWoodWays = new Set<number>()

  const addBuilding = (id: string, ring: P2[], tags: Record<string, string>) => {
    if (ring.length < 3) return
    const attrs = parseBuildingAttrs(tags, ring, options)
    const ground = options.elevationAt ? roundCm(options.elevationAt(...polygonCentroid(ring))) : undefined
    buildings.push({
      id,
      footprint: ring,
      ...(attrs.name ? { name: attrs.name } : {}),
      ...(ground !== undefined ? { ground } : {}),
      ...(attrs.height !== undefined ? { height: attrs.height } : {}),
      ...(attrs.eaves !== undefined ? { eaves: attrs.eaves } : {}),
      ...(attrs.floors !== undefined ? { floors: attrs.floors } : {}),
      ...(attrs.roof ? { roof: attrs.roof } : {}),
      ...(attrs.wallSurface ? { wallSurface: attrs.wallSurface } : {}),
      ...(attrs.roofSurface ? { roofSurface: attrs.roofSurface } : {}),
      ...(attrs.use ? { use: attrs.use } : {}),
    })
  }

  const addPart = (id: string, ring: P2[], tags: Record<string, string>) => {
    if (ring.length < 3) return
    pendingParts.push({ id, footprint: ring, attrs: parseBuildingAttrs(tags, ring, options) })
  }

  const addOpen = (id: string, ring: P2[], kind: GeoOpen['is'], name?: string) => {
    if (ring.length < 3) return
    open.push({ id, ...(name ? { name } : {}), outline: ring, is: kind })
  }

  const addWoodland = (ring: P2[]) => {
    if (ring.length < 3) return
    const clipped = clipPolygon(ring, sceneRect)
    if (clipped.length < 3) return
    const woodArea = Math.abs(polygonArea(clipped))
    treeCount += Math.round(woodArea / 80)
  }

  const handleWaterTags = (tags: Record<string, string>, localPoints: readonly P2[]) => {
    const natural = tags.natural?.trim().toLowerCase()
    const waterway = tags.waterway?.trim().toLowerCase()
    const waterType = tags.water?.trim().toLowerCase()

    if (natural === 'coastline') {
      for (const p of localPoints) coastlinePoints.push(p)
      return
    }
    if (waterway === 'river' || (natural === 'water' && waterType === 'river')) {
      if (waterWords.river === undefined || waterWords.river === true) {
        waterWords.river = cleanWaterName(tags.name)
      }
      return
    }
    if (natural === 'water') {
      // Skip tiny fountains, basins, or ornamental ponds that should not trigger a full procedural lake.
      if (waterType && /^(fountain|basin|pond|reflecting_pool|moat)$/.test(waterType)) return
      if (localPoints.length >= 3 && Math.abs(polygonArea(localPoints)) < 400) return
      if (waterWords.lake === undefined || waterWords.lake === true) {
        waterWords.lake = cleanWaterName(tags.name)
      }
    }
  }

  // First pass: multipolygon relations.
  for (const el of elements) {
    if (el.type !== 'relation' || !el.tags) continue
    const tags = el.tags
    if (tags.type !== 'multipolygon') continue

    const rings = resolveRelationOuterRings(el, wayMap, nodeMap)
    if (!rings.length) continue

    const outerWayIds = (el.members ?? [])
      .filter((m) => m.type === 'way' && (!m.role || m.role === 'outer'))
      .map((m) => m.ref)

    if (isBuildingElement(tags)) {
      for (const id of outerWayIds) consumedBuildingWays.add(id)
      for (const [idx, ringCoords] of rings.entries()) {
        const ring = projectRing(ringCoords)
        addBuilding(idx === 0 ? `relation-${el.id}` : `relation-${el.id}-${idx + 1}`, ring, tags)
      }
      continue
    }

    if (isBuildingPartElement(tags)) {
      for (const [idx, ringCoords] of rings.entries()) {
        const ring = projectRing(ringCoords)
        addPart(idx === 0 ? `relation-${el.id}` : `relation-${el.id}-${idx + 1}`, ring, tags)
      }
      continue
    }

    const openKind = classifyOpenSpace(tags)
    if (openKind) {
      for (const id of outerWayIds) consumedOpenWays.add(id)
      for (const [idx, ringCoords] of rings.entries()) {
        const ring = projectRing(ringCoords)
        addOpen(
          idx === 0 ? `relation-${el.id}` : `relation-${el.id}-${idx + 1}`,
          ring,
          openKind,
          tags.name?.trim() || undefined,
        )
      }
    }

    if (tags.natural === 'water' || tags.waterway === 'river') {
      handleWaterTags(tags, projectLine(rings[0]!))
    }

    if (isWoodland(tags)) {
      for (const id of outerWayIds) consumedWoodWays.add(id)
      for (const ringCoords of rings) addWoodland(projectRing(ringCoords))
    }
  }

  // Second pass: nodes (trees) and ways (buildings, parts, roads, plazas/parks, waterways, woodland).
  for (const el of elements) {
    if (el.type === 'node') {
      if (el.tags?.natural?.trim().toLowerCase() === 'tree') {
        const [x, y] = wgs84ToLocal([el.lon, el.lat], origin)
        if (Math.abs(x) <= half && Math.abs(y) <= half) treeCount += 1
      }
      continue
    }

    if (el.type !== 'way' || !el.tags) continue
    const tags = el.tags
    const coords = resolveWayCoords(el, nodeMap)
    if (coords.length < 2) continue

    const isClosed = coords.length >= 4 && coordsEqual(coords[0]!, coords.at(-1)!, CLOSE_EPS)

    // Buildings & building parts.
    if (isBuildingElement(tags) && !consumedBuildingWays.has(el.id)) {
      if (isClosed) addBuilding(`way-${el.id}`, projectRing(coords), tags)
      continue
    }
    if (isBuildingPartElement(tags)) {
      if (isClosed) addPart(`way-${el.id}`, projectRing(coords), tags)
      continue
    }

    // Pedestrian plazas and open spaces.
    const openKind = classifyOpenSpace(tags)
    if (openKind && isClosed && !consumedOpenWays.has(el.id)) {
      addOpen(`way-${el.id}`, projectRing(coords), openKind, tags.name?.trim() || undefined)
      // A highway=pedestrian + area=yes is handled as a square, not as a linear road.
      if (tags.highway?.trim().toLowerCase() === 'pedestrian') continue
    }

    // Roads, lanes, alleys, footpaths, stairs.
    // Note: keep named footways/paths as `footpath` here; `prepareWays` promotes named footpaths to
    // `alley` automatically in car-free pedestrian towns (e.g. Venice) while keeping park trails as footpaths.
    const highway = tags.highway?.trim().toLowerCase()
    if (highway && Object.hasOwn(HIGHWAY_SPEC, highway) && !isWayExcluded(tags)) {
      const spec = HIGHWAY_SPEC[highway]!
      const explicitName = tags.name?.trim()
      const explicitWidth = parseOsmLength(tags.width)
      const lanes = parsePositiveNumber(tags.lanes)
      const wide =
        explicitWidth !== undefined && explicitWidth > 0
          ? roundCm(clamp(explicitWidth, 1.2, 18))
          : lanes !== undefined && lanes >= 1
            ? roundCm(clamp(lanes * 3.2, 2.5, 18))
            : spec.wide
      const line = projectLine(coords)
      const name = explicitName || tags.ref?.trim() || spec.label
      ways.push({
        id: `way-${el.id}`,
        name,
        line,
        is: spec.kind,
        wide,
      })
    }

    // Waterways: canals / streams / ditches vs rivers / lakes / coastline.
    const waterway = tags.waterway?.trim().toLowerCase()
    if (waterway && Object.hasOwn(CANAL_WATERWAYS, waterway) && !isWayExcluded(tags)) {
      const explicitWidth = parseOsmLength(tags.width)
      const wide = roundCm(
        clamp(explicitWidth && explicitWidth > 0 ? explicitWidth : CANAL_WATERWAYS[waterway]!, 2, 40),
      )
      canals.push({
        id: `way-${el.id}`,
        ...(tags.name?.trim() ? { name: tags.name.trim() } : {}),
        line: projectLine(coords),
        wide,
      })
    } else if (
      (tags.natural === 'water' || tags.natural === 'coastline' || waterway === 'river') &&
      !isWayExcluded(tags)
    ) {
      handleWaterTags(tags, projectLine(coords))
    }

    // Woodland polygons contribute estimated tree counts.
    if (isClosed && isWoodland(tags) && !consumedWoodWays.has(el.id)) {
      addWoodland(projectRing(coords))
    }
  }

  // Attach building:part elements to their enclosing parent building, or promote orphan parts.
  for (const part of pendingParts) {
    const centroid = polygonCentroid(part.footprint)
    const innerPt = middleIn(part.footprint)
    let bestParent: GeoBuilding | undefined
    let bestArea = Infinity

    for (const parent of buildings) {
      if (!pointInPolygon(centroid, parent.footprint) && !pointInPolygon(innerPt, parent.footprint)) continue
      const parentArea = Math.abs(polygonArea(parent.footprint))
      if (parentArea < bestArea) {
        bestArea = parentArea
        bestParent = parent
      }
    }

    if (bestParent) {
      const geoPart: GeoBuildingPart = {
        footprint: part.footprint,
        ...(part.attrs.minHeight !== undefined ? { minHeight: part.attrs.minHeight } : {}),
        ...(part.attrs.height !== undefined ? { height: part.attrs.height } : {}),
        ...(part.attrs.floors !== undefined ? { floors: part.attrs.floors } : {}),
        ...(part.attrs.roof ? { roof: part.attrs.roof } : {}),
        ...(part.attrs.wallSurface ? { wallSurface: part.attrs.wallSurface } : {}),
        ...(part.attrs.roofSurface ? { roofSurface: part.attrs.roofSurface } : {}),
      }
      bestParent.parts ??= []
      bestParent.parts.push(geoPart)
    } else {
      const ground = options.elevationAt ? roundCm(options.elevationAt(...centroid)) : undefined
      buildings.push({
        id: part.id,
        footprint: part.footprint,
        ...(part.attrs.name ? { name: part.attrs.name } : {}),
        ...(ground !== undefined ? { ground } : {}),
        ...(part.attrs.height !== undefined ? { height: part.attrs.height } : {}),
        ...(part.attrs.eaves !== undefined ? { eaves: part.attrs.eaves } : {}),
        ...(part.attrs.floors !== undefined ? { floors: part.attrs.floors } : {}),
        ...(part.attrs.roof ? { roof: part.attrs.roof } : {}),
        ...(part.attrs.wallSurface ? { wallSurface: part.attrs.wallSurface } : {}),
        ...(part.attrs.roofSurface ? { roofSurface: part.attrs.roofSurface } : {}),
        ...(part.attrs.use ? { use: part.attrs.use } : {}),
      })
    }
  }

  if (coastlinePoints.length) {
    waterWords.sea = detectSide(coastlinePoints)
  }
  const water: WaterSaid | undefined =
    waterWords.sea !== undefined || waterWords.river !== undefined || waterWords.lake !== undefined
      ? waterWords
      : undefined

  return {
    origin,
    buildings,
    ways,
    open,
    ...(canals.length ? { canals } : {}),
    ...(water ? { water } : {}),
    ...(treeCount > 0 ? { trees: clamp(Math.round(treeCount), 0, 400) } : {}),
    ...(warnings.length ? { warnings } : {}),
  }
}

/**
 * Convert an Overpass JSON response into a validated formhouse `Scenery` and list of `ImportedHouse`s.
 * Performs zero network or filesystem I/O.
 */
export function importOverpass(data: OverpassResponse, options: OverpassImportOptions = {}): GeoImportResult {
  const scene = parseOverpass(data, options)
  return buildGeoScenery(scene, options)
}

function fmtCoord(value: number): string {
  return String(Math.round(value * 1e7) / 1e7)
}

/**
 * Build an Overpass QL query string for a WGS84 bounding box `[west, south, east, north]`.
 * Automatically converts to Overpass `(south,west,north,east)` order.
 */
export function overpassQuery(bbox: GeoBbox, options: OverpassQueryOptions = {}): string {
  const [west, south, east, north] = bbox
  const box = `(${fmtCoord(south)},${fmtCoord(west)},${fmtCoord(north)},${fmtCoord(east)})`
  const timeout = Math.max(1, Math.round(options.timeout ?? 25))
  const outputMode = options.outputMode ?? 'geom'

  const lines: string[] = []
  if (options.buildings !== false) {
    lines.push(`  way["building"]${box};`)
    lines.push(`  relation["building"]${box};`)
    lines.push(`  way["building:part"]${box};`)
    lines.push(`  relation["building:part"]${box};`)
  }
  if (options.roads !== false) {
    lines.push(`  way["highway"]${box};`)
  }
  if (options.openSpaces !== false) {
    lines.push(`  way["place"="square"]${box};`)
    lines.push(`  relation["place"="square"]${box};`)
    lines.push(`  way["leisure"~"^(park|garden|common)$"]${box};`)
    lines.push(`  relation["leisure"~"^(park|garden|common)$"]${box};`)
    lines.push(`  way["landuse"~"^(village_green|grass|recreation_ground)$"]${box};`)
    lines.push(`  relation["landuse"~"^(village_green|grass|recreation_ground)$"]${box};`)
  }
  if (options.water !== false) {
    lines.push(`  way["waterway"~"^(canal|stream|ditch|river)$"]${box};`)
    lines.push(`  way["natural"~"^(water|coastline)$"]${box};`)
    lines.push(`  relation["natural"="water"]${box};`)
  }
  if (options.trees !== false) {
    lines.push(`  node["natural"="tree"]${box};`)
    lines.push(`  way["natural"="wood"]${box};`)
    lines.push(`  way["landuse"="forest"]${box};`)
    lines.push(`  relation["natural"="wood"]${box};`)
    lines.push(`  relation["landuse"="forest"]${box};`)
  }

  const out = outputMode === 'body' ? 'out body;\n>;\nout skel qt;' : 'out geom;'
  return `[out:json][timeout:${timeout}];\n(\n${lines.join('\n')}\n);\n${out}`
}

/**
 * Build a pure HTTP `RequestSpec` for querying an Overpass interpreter endpoint.
 * Hosts execute the request with their own HTTP client; formhouse performs no network calls.
 */
export function overpassRequest(bbox: GeoBbox, options: OverpassQueryOptions = {}): RequestSpec {
  const query = overpassQuery(bbox, options)
  return {
    url: options.endpoint ?? OVERPASS_DEFAULT_ENDPOINT,
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(query)}`,
  }
}
