/** Pure OpenStreetMap Overpass JSON importer and Overpass QL query builder (zero network, zero fs). */
import { middleIn, pointInPolygon } from '../house/plan.js'
import type { P2, Rect, Surface } from '../house/schema.js'
import type { Side, WaterSaid, WaterWords } from '../scenery/water/words.js'
import { type FuelSite, fuelStations, hasFuel, stationName } from './fuel.js'
import {
  bboxCenter,
  boxesOf,
  clamp,
  cleanPolygon,
  clipPolygon,
  dist,
  lonNear,
  mapRoofShape,
  mapRoofType,
  normalizeAngle,
  normalizeSurface,
  pointsBounds,
  polygonArea,
  roundCm,
  roundMm,
  wgs84ToLocal,
} from './project.js'
import { streetTags } from './streets.js'
import { applyGrounds, type Grounds, groundUse, groundUses } from './grounds.js'
import { buildGeoScenery } from './scenery.js'
import { amenities, houseTenant } from './tenants.js'
import type {
  GeoBbox,
  GeoBuilding,
  GeoBuildingPart,
  GeoCanal,
  GeoImportResult,
  GeoLonLat,
  GeoOpen,
  GeoOrigin,
  GeoPoi,
  GeoPoiKind,
  GeoRailway,
  GeoRailwayKind,
  GeoRoofSpec,
  GeoScene,
  GeoTenant,
  GeoTree,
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
  /** Include public transport stops, stations and surface railway/tram lines (default true). */
  transit?: boolean
  /** Include urban POIs such as fountains, mailboxes, fire hydrants and newsstands (default true). */
  pois?: boolean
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
const RAILWAY_KINDS = new Set<GeoRailwayKind>(['rail', 'tram', 'light_rail', 'subway', 'monorail', 'funicular'])
const TRANSIT_POI_KINDS = new Set<GeoPoiKind>([
  'bus_stop',
  'tram_stop',
  'train_station',
  'subway_entrance',
  'ferry_terminal',
])
const DEDUP_TRANSIT_KINDS = new Set<GeoPoiKind>(['bus_stop', 'tram_stop', 'train_station'])
const STOP_DEDUP_RADIUS = 14
const PLATFORM_EXACT_DEDUP_RADIUS = 3
const STATION_BUILDING_DEDUP_RADIUS = 30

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

function resolveRelationInnerRings(
  rel: OverpassRelation,
  wayMap: Map<number, OverpassWay>,
  nodeMap: Map<number, GeoLonLat>,
): GeoLonLat[][] {
  if (!rel.members?.length) return []
  const innerSegments: GeoLonLat[][] = []
  for (const member of rel.members) {
    if (member.type !== 'way' || member.role !== 'inner') continue
    const coords = resolveMemberCoords(member, wayMap, nodeMap)
    if (coords.length >= 2) innerSegments.push(coords)
  }
  return stitchOuterRings(innerSegments)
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
    sumLon += lonNear(lon, coords[0]![0])
    sumLat += lat
  }
  return [sumLon / coords.length, sumLat / coords.length]
}

function amenityArea(tags: Record<string, string>): string | undefined {
  if (tags.building || tags['building:part'] || tags.area === 'no') return undefined
  return groundUse(tags.amenity)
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
    // Additional grounds must not move the origin, even when only fallback coordinates are available.
    if (el.type !== 'node' && el.tags && amenityArea(el.tags)) continue
    // A fuel site adds detail to the buildings that already determine the origin.
    if (
      el.tags &&
      hasFuel(el.tags) &&
      !el.tags.building &&
      !el.tags['building:part'] &&
      !el.tags.highway &&
      !classifyPoi(el.tags)
    )
      continue
    if (el.type === 'node') {
      if (!Number.isFinite(el.lon) || !Number.isFinite(el.lat)) continue
      const pt: GeoLonLat = [el.lon, el.lat]
      allCoords.push(pt)
      // Asking for the shops as well must not move the rest of the map.
      if (
        el.tags &&
        Object.keys(el.tags).length &&
        ((!el.tags.shop && !tenantKind(el.tags)) || classifyPoi(el.tags) || el.tags.natural === 'tree')
      )
        featureCenters.push(pt)
    } else if (el.type === 'way') {
      const coords = resolveWayCoords(el, nodeMap)
      const avg = averageLonLat(coords)
      if (avg) {
        allCoords.push(avg)
        if (
          el.tags &&
          (el.tags.building ||
            el.tags['building:part'] ||
            el.tags.highway ||
            el.tags.railway ||
            el.tags.public_transport ||
            el.tags.place === 'square')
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
    return {
      lon: options.origin?.lon ?? 0,
      lat: options.origin?.lat ?? 0,
      elevation,
    }
  }
  const lon = lonNear(median(sample.map((p) => lonNear(p[0], sample[0]![0]))), 0)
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

function isStopNonBuilding(tags: Record<string, string>): boolean {
  const highway = tags.highway?.trim().toLowerCase()
  if (highway === 'bus_stop') return true
  const railway = tags.railway?.trim().toLowerCase()
  return railway === 'tram_stop'
}

function isBuildingElement(tags: Record<string, string>): boolean {
  if (isStopNonBuilding(tags)) return false
  const b = tags.building?.trim().toLowerCase()
  if (!b || b === 'no') return false
  return !isUndergroundOrExcluded(tags)
}

function isBuildingPartElement(tags: Record<string, string>): boolean {
  if (isStopNonBuilding(tags)) return false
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

function includesGround(level?: string): boolean {
  if (!level?.trim()) return true
  return level.split(';').some((part) => {
    const range = /^([+-]?\d+(?:\.\d+)?)\s*(?:-\s*([+-]?\d+(?:\.\d+)?))?$/.exec(part.trim())
    if (!range) return false
    const first = Number(range[1])
    const last = Number(range[2] ?? range[1])
    return Math.min(first, last) <= 0 && Math.max(first, last) >= 0
  })
}

function shopKind(tags: Record<string, string>): string | undefined {
  const shop = tags.shop?.trim().toLowerCase()
  return shop && shop !== 'no' ? shop : undefined
}

const lodgings = ['hotel', 'hostel', 'guest_house']

function lodging(tags: Record<string, string>): string | undefined {
  const tourism = tags.tourism?.trim().toLowerCase()
  return tourism && lodgings.includes(tourism) ? tourism : undefined
}

function tenantKind(tags: Record<string, string>): string | undefined {
  const shop = shopKind(tags)
  if (shop) return shop
  const amenity = tags.amenity?.trim().toLowerCase()
  return amenity && amenities.includes(amenity) ? amenity : lodging(tags)
}

function extractBuildingUse(tags: Record<string, string>, shop?: string): string | undefined {
  const building = tags.building?.trim().toLowerCase()
  if (hasFuel(tags)) return 'fuel'
  if (building === 'roof' || building === 'carport') return building
  if (building === 'kiosk' && shop === 'newsagent') return building
  // Keep the two existing use values. A more specific shop front changes neither roofs nor shells.
  if (shop) return shop === 'supermarket' ? shop : 'retail'
  const amenity = tags.amenity?.trim().toLowerCase()
  if (amenity && amenity !== 'no') return amenity
  const stay = lodging(tags)
  if (stay) return stay
  const office = tags.office?.trim().toLowerCase()
  if (office && office !== 'no') return 'office'
  // A separate building tagged building=fuel can be the shop beside the pumps.
  if (building === 'fuel') return tags.name ? 'retail' : undefined
  if (building && building !== 'yes' && building !== 'no') return building
  const part = tags['building:part']?.trim().toLowerCase()
  if (part && part !== 'yes' && part !== 'no') return part
  return undefined
}

interface ParsedBuildingAttrs {
  name?: string
  signName?: false
  shop?: string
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
  const roofShape = mapRoofShape(tags['roof:shape'])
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
    roofShape ||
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
    const slopes = Boolean(
      roofShape || roofAngle || effectiveRoofHeight || roofDirection !== undefined || roofOrientation,
    )
    roof = {
      type: resolvedType,
      ...(roofType || slopes ? {} : { guessed: true as const }),
      ...(roofShape ? { shape: roofShape } : {}),
    }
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

  const label = hasFuel(tags) ? stationName(tags) : tags.name?.trim()
  const name = label || extractBuildingName(tags)
  const shop = shopKind(tags)
  const use = extractBuildingUse(tags, shop)
  if ((use === 'roof' || use === 'carport' || use === 'fuel') && minHeight) eaves = minHeight
  return {
    ...(name ? { name } : {}),
    ...(name && !label ? { signName: false } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(minHeight !== undefined ? { minHeight } : {}),
    ...(eaves !== undefined ? { eaves } : {}),
    ...(floors !== undefined ? { floors } : {}),
    ...(roof ? { roof } : {}),
    ...(wallSurface ? { wallSurface } : {}),
    ...(roofSurface ? { roofSurface } : {}),
    ...(use ? { use } : {}),
    ...(shop ? { shop } : {}),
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

function parseLayer(tags: Record<string, string>): number | undefined {
  return parseSignedNumber(tags.layer)
}

function isUndergroundTransit(tags: Record<string, string>): boolean {
  if (tags.location?.trim().toLowerCase() === 'underground') return true
  if (tags.tunnel?.trim().toLowerCase() === 'yes') return true
  const layer = parseLayer(tags)
  if (layer !== undefined && layer < 0) return true
  if (tags.station?.trim().toLowerCase() === 'subway') return true
  if (
    tags.subway?.trim().toLowerCase() === 'yes' &&
    tags.train?.trim().toLowerCase() !== 'yes' &&
    tags.light_rail?.trim().toLowerCase() !== 'yes' &&
    tags.tram?.trim().toLowerCase() !== 'yes'
  ) {
    return true
  }
  return false
}

function classifyPoi(tags: Record<string, string>): GeoPoiKind | undefined {
  const railway = tags.railway?.trim().toLowerCase()
  const highway = tags.highway?.trim().toLowerCase()
  const pt = tags.public_transport?.trim().toLowerCase()
  const amenity = tags.amenity?.trim().toLowerCase()
  const emergency = tags.emergency?.trim().toLowerCase()
  const shop = tags.shop?.trim().toLowerCase()

  if (railway === 'subway_entrance') return 'subway_entrance'
  if (amenity === 'ferry_terminal') return 'ferry_terminal'
  if (amenity === 'bus_station') {
    return (railway === 'station' || railway === 'halt') && !isUndergroundTransit(tags) ? 'train_station' : 'bus_stop'
  }
  if (railway === 'tram_stop') return isUndergroundTransit(tags) ? undefined : 'tram_stop'
  if (highway === 'bus_stop') return isUndergroundTransit(tags) ? undefined : 'bus_stop'

  if (railway === 'station' || railway === 'halt' || pt === 'station') {
    if (isUndergroundTransit(tags)) return undefined
    const train = tags.train?.trim().toLowerCase()
    if (tags.tram?.trim().toLowerCase() === 'yes' && train !== 'yes') return 'tram_stop'
    if (tags.ferry?.trim().toLowerCase() === 'yes' && train !== 'yes') return 'ferry_terminal'
    return 'train_station'
  }

  if (pt === 'platform' || pt === 'stop_position') {
    if (isUndergroundTransit(tags)) return undefined
    const tram = tags.tram?.trim().toLowerCase()
    const lightRail = tags.light_rail?.trim().toLowerCase()
    if (tram === 'yes' || lightRail === 'yes') return 'tram_stop'
    const bus = tags.bus?.trim().toLowerCase()
    if (bus === 'yes') return 'bus_stop'
  }

  if (amenity === 'fountain') return 'fountain'
  if (amenity === 'bench') return 'bench'
  if (amenity === 'post_box') return 'mailbox'
  if (emergency === 'fire_hydrant') return 'hydrant'
  if (shop === 'newsagent' || shop === 'kiosk') return 'newsstand'
  if (highway === 'traffic_signals') return 'traffic_light'

  return undefined
}

function classifyBuildingTransitPoi(tags: Record<string, string>): GeoPoiKind | undefined {
  const poiKind = classifyPoi(tags)
  if (poiKind && TRANSIT_POI_KINDS.has(poiKind)) return poiKind
  if (tags.building?.trim().toLowerCase() === 'train_station' && !isUndergroundTransit(tags)) {
    return 'train_station'
  }
  return undefined
}

type PoiStopRole = 'platform' | 'stop_position' | 'station' | 'other'

function poiStopRole(tags: Record<string, string>): PoiStopRole {
  const pt = tags.public_transport?.trim().toLowerCase()
  const highway = tags.highway?.trim().toLowerCase()
  const railway = tags.railway?.trim().toLowerCase()
  const amenity = tags.amenity?.trim().toLowerCase()
  const building = tags.building?.trim().toLowerCase()

  if (pt === 'platform') return 'platform'
  if (highway === 'bus_stop' && pt !== 'stop_position') return 'platform'
  if (railway === 'tram_stop' && pt !== 'stop_position') return 'platform'
  if (pt === 'stop_position') return 'stop_position'
  if (
    railway === 'station' ||
    railway === 'halt' ||
    pt === 'station' ||
    amenity === 'bus_station' ||
    building === 'train_station'
  ) {
    return 'station'
  }
  return 'other'
}

function poiRolePriority(role: PoiStopRole): number {
  if (role === 'platform' || role === 'station') return 3
  if (role === 'other') return 2
  return 1
}

function splitLineTokens(raw: string, maxTokenLen?: number): string[] {
  const out: string[] = []
  for (const part of raw.split(/[;,]/)) {
    const token = part.trim()
    if (!token) continue
    if (maxTokenLen !== undefined && token.length > maxTokenLen) continue
    out.push(token)
  }
  return out
}

function extractPoiLines(tags: Record<string, string>, kind: GeoPoiKind): string[] | undefined {
  if (!TRANSIT_POI_KINDS.has(kind)) return undefined
  const seen = new Set<string>()
  const out: string[] = []
  const push = (tokens: readonly string[]) => {
    for (const token of tokens) {
      if (seen.has(token)) continue
      seen.add(token)
      out.push(token)
    }
  }

  if (tags.route_ref) push(splitLineTokens(tags.route_ref))
  if (tags.lines) push(splitLineTokens(tags.lines))

  if (out.length === 0 && tags.ref) {
    const trimmedRef = tags.ref.trim()
    if (trimmedRef.length > 0 && (trimmedRef.length <= 10 || /[;,]/.test(trimmedRef))) {
      push(splitLineTokens(trimmedRef, 10))
    }
  }

  return out.length ? out : undefined
}

function parseGaugeMm(raw?: string): number | undefined {
  if (typeof raw !== 'string') return undefined
  const first = raw.split(';')[0]?.trim()
  if (!first || !/^\d+$/.test(first)) return undefined
  const n = Number(first)
  return Number.isFinite(n) && n >= 200 && n <= 3000 ? n : undefined
}

function centroidMm(ring: readonly P2[]): P2 {
  const [x, y] = polygonCentroid(ring)
  return [roundMm(x), roundMm(y)]
}

function polylineMidpoint(line: readonly P2[]): P2 {
  if (line.length === 1) return [roundMm(line[0]![0]), roundMm(line[0]![1])]
  let total = 0
  for (let i = 1; i < line.length; i++) {
    total += dist(line[i - 1]!, line[i]!)
  }
  if (total < 1e-6) return [roundMm(line[0]![0]), roundMm(line[0]![1])]
  const halfLen = total / 2
  let walked = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!
    const b = line[i]!
    const seg = dist(a, b)
    if (walked + seg >= halfLen && seg > 1e-9) {
      const t = (halfLen - walked) / seg
      return [roundMm(a[0] + (b[0] - a[0]) * t), roundMm(a[1] + (b[1] - a[1]) * t)]
    }
    walked += seg
  }
  const last = line.at(-1)!
  return [roundMm(last[0]), roundMm(last[1])]
}

function mergeLines(a?: readonly string[], b?: readonly string[]): string[] | undefined {
  if (!a?.length && !b?.length) return undefined
  const seen = new Set<string>()
  const out: string[] = []
  for (const list of [a, b]) {
    if (!list) continue
    for (const item of list) {
      if (seen.has(item)) continue
      seen.add(item)
      out.push(item)
    }
  }
  return out.length ? out : undefined
}

function namesCompatible(a?: string, b?: string): boolean {
  if (!a || !b) return true
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

interface RawPoi {
  poi: GeoPoi
  role: PoiStopRole
  fromBuilding: boolean
  order: number
}

function findStopMatch(cand: RawPoi, kept: readonly RawPoi[]): RawPoi | undefined {
  let match: RawPoi | undefined
  let bestDist = Infinity
  let bestTier = Infinity

  for (const existing of kept) {
    if (existing.poi.kind !== cand.poi.kind) continue
    if (!namesCompatible(existing.poi.name, cand.poi.name)) continue

    let maxDist: number
    let tier = 0

    if (cand.role === 'stop_position') {
      if (existing.role === 'platform') {
        maxDist = STOP_DEDUP_RADIUS
        tier = 0
      } else if (existing.role === 'stop_position' || existing.role === 'station') {
        maxDist = STOP_DEDUP_RADIUS
        tier = 1
      } else {
        continue
      }
    } else if (cand.role === 'platform') {
      // Distinct opposite-direction platforms across a street must stay separate;
      // only merge duplicate representations of the same physical platform.
      maxDist = PLATFORM_EXACT_DEDUP_RADIUS
    } else if (cand.role === 'station') {
      if (existing.role === 'station') {
        maxDist = existing.fromBuilding !== cand.fromBuilding ? STATION_BUILDING_DEDUP_RADIUS : STOP_DEDUP_RADIUS
      } else if (existing.role === 'platform') {
        maxDist = PLATFORM_EXACT_DEDUP_RADIUS
      } else {
        maxDist = STOP_DEDUP_RADIUS
      }
    } else {
      maxDist = STOP_DEDUP_RADIUS
    }

    const d = dist(existing.poi.at, cand.poi.at)
    if (d > maxDist) continue
    if (tier < bestTier || (tier === bestTier && d < bestDist)) {
      bestTier = tier
      bestDist = d
      match = existing
    }
  }

  return match
}

function deduplicatePois(rawPois: readonly RawPoi[]): GeoPoi[] {
  // Process platforms and stations before stop_positions so stop_positions snap to their nearest platform.
  const ordered = [...rawPois].sort((a, b) => poiRolePriority(b.role) - poiRolePriority(a.role) || a.order - b.order)
  const kept: RawPoi[] = []

  for (const cand of ordered) {
    if (!DEDUP_TRANSIT_KINDS.has(cand.poi.kind)) {
      kept.push(cand)
      continue
    }

    const match = findStopMatch(cand, kept)
    if (!match) {
      kept.push({ ...cand, poi: { ...cand.poi } })
      continue
    }

    const mergedLines = mergeLines(match.poi.lines, cand.poi.lines)
    const name = match.poi.name ?? cand.poi.name
    const operator = match.poi.operator ?? cand.poi.operator
    const shelter = match.poi.shelter !== undefined ? match.poi.shelter : cand.poi.shelter
    const rotation = match.poi.rotation ?? cand.poi.rotation
    match.poi = {
      id: match.poi.id,
      kind: match.poi.kind,
      at: match.poi.at,
      ...(name ? { name } : {}),
      ...(mergedLines ? { lines: mergedLines } : {}),
      ...(operator ? { operator } : {}),
      ...(shelter !== undefined ? { shelter } : {}),
      ...(rotation !== undefined ? { rotation } : {}),
    }
    match.fromBuilding = match.fromBuilding || cand.fromBuilding
    match.order = Math.min(match.order, cand.order)
  }

  return kept.sort((a, b) => a.order - b.order).map((entry) => entry.poi)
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
  const tenants = new Map<string, GeoTenant>()
  const grounds: Grounds[] = []
  const fuel: FuelSite[] = []
  const pendingParts: PendingPart[] = []
  const ways: GeoWay[] = []
  const open: GeoOpen[] = []
  const canals: GeoCanal[] = []
  const rawPois: RawPoi[] = []
  const railways: GeoRailway[] = []
  const treePoints: GeoTree[] = []
  const waterWords: WaterWords = {}
  const coastlinePoints: P2[] = []
  let treeCount = 0

  // Track member ways already consumed by multipolygon relations of the same kind so we don't duplicate them.
  const consumedBuildingWays = new Set<number>()
  const consumedOpenWays = new Set<number>()
  const consumedWoodWays = new Set<number>()
  const consumedPoiWays = new Set<number>()

  const addPoi = (id: string, at: P2, tags: Record<string, string>, kind: GeoPoiKind, fromBuilding = false) => {
    const name = tags.name?.trim() || undefined
    const operator = tags.operator?.trim() || tags.network?.trim() || undefined
    const shelterRaw = tags.shelter?.trim().toLowerCase()
    const shelter = shelterRaw === 'yes' ? true : shelterRaw === 'no' ? false : undefined
    const lines = extractPoiLines(tags, kind)
    const rotation = parseOsmDirection(tags.direction)
    rawPois.push({
      poi: {
        id,
        kind,
        at,
        ...(name ? { name } : {}),
        ...(lines ? { lines } : {}),
        ...(operator ? { operator } : {}),
        ...(shelter !== undefined ? { shelter } : {}),
        ...(rotation !== undefined ? { rotation } : {}),
      },
      role: poiStopRole(tags),
      fromBuilding,
      order: rawPois.length,
    })
  }

  const wayPoiPosition = (coords: readonly GeoLonLat[], isClosed: boolean): P2 | undefined => {
    if (isClosed) {
      const ring = projectRing(coords)
      if (ring.length >= 3) return centroidMm(ring)
    }
    const line = projectLine(coords)
    return line.length ? polylineMidpoint(line) : undefined
  }

  const addBuilding = (id: string, ring: P2[], tags: Record<string, string>, holes?: P2[][]) => {
    if (ring.length < 3) return
    const attrs = parseBuildingAttrs(tags, ring, options)
    const ground = options.elevationAt ? roundCm(options.elevationAt(...polygonCentroid(ring))) : undefined
    buildings.push({
      id,
      footprint: ring,
      ...(holes?.length ? { holes } : {}),
      ...(attrs.name ? { name: attrs.name } : {}),
      ...(attrs.signName === false ? { signName: false } : {}),
      ...(ground !== undefined ? { ground } : {}),
      ...(attrs.height !== undefined ? { height: attrs.height } : {}),
      ...(attrs.eaves !== undefined ? { eaves: attrs.eaves } : {}),
      ...(attrs.floors !== undefined ? { floors: attrs.floors } : {}),
      ...(attrs.roof ? { roof: attrs.roof } : {}),
      ...(attrs.wallSurface ? { wallSurface: attrs.wallSurface } : {}),
      ...(attrs.roofSurface ? { roofSurface: attrs.roofSurface } : {}),
      ...(attrs.use ? { use: attrs.use } : {}),
      ...(attrs.shop ? { shop: attrs.shop } : {}),
    })
  }

  const addPart = (id: string, ring: P2[], tags: Record<string, string>) => {
    if (ring.length < 3) return
    pendingParts.push({
      id,
      footprint: ring,
      attrs: parseBuildingAttrs(tags, ring, options),
    })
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

  // First pass: relations (multipolygons and transit/POI relations).
  for (const el of elements) {
    if (el.type !== 'relation' || !el.tags) continue
    const tags = el.tags
    const rings = tags.type === 'multipolygon' ? resolveRelationOuterRings(el, wayMap, nodeMap) : []

    if (tags.type !== 'multipolygon' || !rings.length) {
      const poiKind = classifyPoi(tags)
      if (poiKind) {
        let at: P2 | undefined
        if (el.center && Number.isFinite(el.center.lon) && Number.isFinite(el.center.lat)) {
          at = wgs84ToLocal([el.center.lon, el.center.lat], origin)
        } else if (el.members?.length) {
          const pts: GeoLonLat[] = []
          for (const member of el.members) {
            if (member.type === 'node') {
              if (Number.isFinite(member.lon) && Number.isFinite(member.lat)) {
                pts.push([member.lon!, member.lat!])
              } else {
                const pt = nodeMap.get(member.ref)
                if (pt) pts.push(pt)
              }
            } else if (member.type === 'way') {
              pts.push(...resolveMemberCoords(member, wayMap, nodeMap))
            }
          }
          const avg = averageLonLat(pts)
          if (avg) at = wgs84ToLocal(avg, origin)
        }
        if (at) addPoi(`relation-${el.id}`, at, tags, poiKind)
      }
      continue
    }

    if (hasFuel(tags) && !isBuildingElement(tags)) {
      const holes = resolveRelationInnerRings(el, wayMap, nodeMap).map(projectRing)
      for (const outline of rings.map(projectRing))
        if (outline.length) fuel.push({ outline, holes, name: stationName(tags) })
    }

    const outerWayIds = (el.members ?? [])
      .filter((m) => m.type === 'way' && (!m.role || m.role === 'outer'))
      .map((m) => m.ref)

    if (isBuildingElement(tags)) {
      for (const id of outerWayIds) consumedBuildingWays.add(id)
      const innerRings = resolveRelationInnerRings(el, wayMap, nodeMap)
        .map(projectRing)
        .filter((r) => r.length >= 3)
      let firstRing: P2[] | undefined
      for (const [idx, ringCoords] of rings.entries()) {
        const ring = projectRing(ringCoords)
        if (!firstRing && ring.length >= 3) firstRing = ring
        const ringHoles =
          ring.length >= 3 && innerRings.length
            ? innerRings.filter((h) => pointInPolygon(polygonCentroid(h), ring))
            : undefined
        addBuilding(idx === 0 ? `relation-${el.id}` : `relation-${el.id}-${idx + 1}`, ring, tags, ringHoles)
      }
      const poiKind = classifyBuildingTransitPoi(tags)
      if (poiKind && firstRing) {
        for (const id of outerWayIds) consumedPoiWays.add(id)
        addPoi(`relation-${el.id}`, centroidMm(firstRing), tags, poiKind, true)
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

    const use = amenityArea(tags)
    if (use)
      grounds.push({
        use,
        name: tags.name?.trim(),
        outlines: rings.map(projectRing),
        holes: resolveRelationInnerRings(el, wayMap, nodeMap).map(projectRing),
      })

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

    const poiKind = classifyPoi(tags)
    if (poiKind) {
      const ring = projectRing(rings[0]!)
      if (ring.length >= 3) {
        for (const id of outerWayIds) consumedPoiWays.add(id)
        addPoi(`relation-${el.id}`, centroidMm(ring), tags, poiKind)
      }
    }
  }

  // Second pass: nodes (trees, POIs) and ways (buildings, parts, roads, railways, plazas/parks, waterways, woodland, POIs).
  for (const el of elements) {
    if (el.type === 'node') {
      if (!el.tags || !Number.isFinite(el.lon) || !Number.isFinite(el.lat)) continue
      const station = hasFuel(el.tags)
      if (station) fuel.push({ at: wgs84ToLocal([el.lon, el.lat], origin), name: stationName(el.tags) })
      const kind = station ? undefined : tenantKind(el.tags)
      if (kind && includesGround(el.tags.level)) {
        const name = el.tags.name?.trim()
        tenants.set(`node-${el.id}`, { kind, at: wgs84ToLocal([el.lon, el.lat], origin), ...(name ? { name } : {}) })
      }
      if (el.tags.natural?.trim().toLowerCase() === 'tree') {
        const [x, y] = wgs84ToLocal([el.lon, el.lat], origin)
        const at: P2 = [roundMm(x), roundMm(y)]
        const height = parseOsmLength(el.tags.height ?? el.tags.est_height)
        const species =
          el.tags.species?.trim() ||
          el.tags['species:en']?.trim() ||
          el.tags.genus?.trim() ||
          el.tags.leaf_type?.trim() ||
          undefined
        treePoints.push({
          at,
          ...(height !== undefined && height > 0 ? { height } : {}),
          ...(species ? { species } : {}),
        })
        if (Math.abs(x) <= half && Math.abs(y) <= half) treeCount += 1
      }
      const poiKind = classifyPoi(el.tags)
      if (poiKind) {
        addPoi(`node-${el.id}`, wgs84ToLocal([el.lon, el.lat], origin), el.tags, poiKind)
      }
      continue
    }

    if (el.type !== 'way' || !el.tags) continue
    const tags = el.tags
    const coords = resolveWayCoords(el, nodeMap)
    if (coords.length < 2) {
      const poiKind = classifyPoi(tags)
      if (
        poiKind &&
        !consumedPoiWays.has(el.id) &&
        el.center &&
        Number.isFinite(el.center.lon) &&
        Number.isFinite(el.center.lat)
      ) {
        addPoi(`way-${el.id}`, wgs84ToLocal([el.center.lon, el.center.lat], origin), tags, poiKind)
      }
      continue
    }

    const isClosed = coords.length >= 4 && coordsEqual(coords[0]!, coords.at(-1)!, CLOSE_EPS)

    if (isClosed && hasFuel(tags) && !isBuildingElement(tags))
      fuel.push({ outline: projectRing(coords), name: stationName(tags) })

    // Buildings & building parts.
    if (isBuildingElement(tags) && !consumedBuildingWays.has(el.id)) {
      if (isClosed) {
        const ring = projectRing(coords)
        addBuilding(`way-${el.id}`, ring, tags)
        const poiKind = classifyBuildingTransitPoi(tags)
        if (poiKind && !consumedPoiWays.has(el.id) && ring.length >= 3) {
          addPoi(`way-${el.id}`, centroidMm(ring), tags, poiKind, true)
        }
      }
      continue
    }
    if (isBuildingPartElement(tags)) {
      if (isClosed) addPart(`way-${el.id}`, projectRing(coords), tags)
      continue
    }

    const use = amenityArea(tags)
    if (use && isClosed) grounds.push({ use, name: tags.name?.trim(), outlines: [projectRing(coords)] })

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
        ...streetTags(tags, spec.kind, parseOsmLength),
      })
    }

    // Surface railways, trams, light rail, monorail and funicular lines.
    const railway = tags.railway?.trim().toLowerCase()
    if (
      railway &&
      RAILWAY_KINDS.has(railway as GeoRailwayKind) &&
      !isWayExcluded(tags) &&
      tags.covered?.trim().toLowerCase() !== 'yes'
    ) {
      const name = tags.name?.trim() || tags.ref?.trim() || undefined
      const gauge = parseGaugeMm(tags.gauge)
      const electrifiedRaw = tags.electrified?.trim().toLowerCase()
      const electrified = electrifiedRaw ? electrifiedRaw !== 'no' : undefined
      const overhead =
        electrifiedRaw === 'rail' ||
        electrifiedRaw === 'third_rail' ||
        electrifiedRaw === '4th_rail' ||
        electrifiedRaw === 'ground-level_power_supply'
          ? false
          : electrifiedRaw === 'contact_line' || electrifiedRaw === 'yes' || electrifiedRaw === 'overhead'
            ? true
            : undefined
      railways.push({
        id: `rail-${el.id}`,
        kind: railway as GeoRailwayKind,
        ...(name ? { name } : {}),
        line: projectLine(coords),
        ...(gauge !== undefined ? { gauge } : {}),
        ...(electrified !== undefined ? { electrified } : {}),
        ...(overhead !== undefined ? { overhead } : {}),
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

    // Way-mapped POIs (platforms, stop areas, stations, fountains, etc.).
    const poiKind = classifyPoi(tags)
    if (poiKind && !consumedPoiWays.has(el.id)) {
      const at = wayPoiPosition(coords, isClosed)
      if (at) addPoi(`way-${el.id}`, at, tags, poiKind)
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
        ...(part.attrs.signName === false ? { signName: false } : {}),
        ...(ground !== undefined ? { ground } : {}),
        ...(part.attrs.height !== undefined ? { height: part.attrs.height } : {}),
        ...(part.attrs.eaves !== undefined ? { eaves: part.attrs.eaves } : {}),
        ...(part.attrs.floors !== undefined ? { floors: part.attrs.floors } : {}),
        ...(part.attrs.roof ? { roof: part.attrs.roof } : {}),
        ...(part.attrs.wallSurface ? { wallSurface: part.attrs.wallSurface } : {}),
        ...(part.attrs.roofSurface ? { roofSurface: part.attrs.roofSurface } : {}),
        ...(part.attrs.use ? { use: part.attrs.use } : {}),
        ...(part.attrs.shop ? { shop: part.attrs.shop } : {}),
      })
    }
  }

  applyGrounds(buildings, grounds, ways)
  const indoors = new Set<string>()
  for (const [id, tenant] of tenants) {
    if (houseTenant(buildings, tenant) && tenant.kind === 'kiosk') indoors.add(id)
  }
  fuelStations(buildings, fuel)

  if (coastlinePoints.length) {
    waterWords.sea = detectSide(coastlinePoints)
  }
  const water: WaterSaid | undefined =
    waterWords.sea !== undefined || waterWords.river !== undefined || waterWords.lake !== undefined
      ? waterWords
      : undefined

  const pois = deduplicatePois(rawPois.filter(({ poi }) => poi.kind !== 'newsstand' || !indoors.has(poi.id)))

  return {
    origin,
    buildings,
    ways,
    open,
    ...(canals.length ? { canals } : {}),
    ...(pois.length ? { pois } : {}),
    ...(railways.length ? { railways } : {}),
    ...(treePoints.length ? { treePoints } : {}),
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

function linesIn([west, south, east, north]: GeoBbox, options: OverpassQueryOptions): string[] {
  const box = `(${fmtCoord(south)},${fmtCoord(west)},${fmtCoord(north)},${fmtCoord(east)})`
  const lines: string[] = []
  if (options.buildings !== false) {
    lines.push(`  way["building"]${box};`)
    lines.push(`  relation["building"]${box};`)
    lines.push(`  way["building:part"]${box};`)
    lines.push(`  relation["building:part"]${box};`)
    lines.push(`  wr["amenity"~"^(${groundUses.join('|')})$"][!"building"]${box};`)
    lines.push(`  nwr["amenity"="fuel"]${box};`)
    lines.push(`  node["tourism"~"^(${lodgings.join('|')})$"]${box};`)
    lines.push(`  node["shop"]${box};`)
    lines.push(`  node["amenity"~"^(${amenities.join('|')})$"]${box};`)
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
  if (options.transit !== false) {
    lines.push(`  nwr["highway"="bus_stop"]${box};`)
    lines.push(`  nwr["public_transport"~"^(platform|stop_position|station)$"]${box};`)
    lines.push(`  nwr["railway"~"^(station|halt|tram_stop|subway_entrance)$"]${box};`)
    lines.push(`  nwr["amenity"="bus_station"]${box};`)
    lines.push(`  nwr["amenity"="ferry_terminal"]${box};`)
    lines.push(`  way["railway"~"^(rail|tram|light_rail|subway|monorail|funicular)$"]${box};`)
  }
  if (options.pois !== false) {
    lines.push(`  nwr["amenity"="fountain"]${box};`)
    lines.push(`  node["amenity"="bench"]${box};`)
    lines.push(`  node["amenity"="post_box"]${box};`)
    lines.push(`  node["emergency"="fire_hydrant"]${box};`)
    lines.push(`  nwr["shop"~"^(newsagent|kiosk)$"]${box};`)
    lines.push(`  node["highway"="traffic_signals"]${box};`)
  }
  return lines
}

/**
 * Build an Overpass QL query string for a WGS84 bounding box `[west, south, east, north]`.
 * Automatically converts to Overpass `(south,west,north,east)` order. A box across the date line is asked for in two halves.
 */
export function overpassQuery(bbox: GeoBbox, options: OverpassQueryOptions = {}): string {
  const timeout = Math.max(1, Math.round(options.timeout ?? 25))
  const outputMode = options.outputMode ?? 'geom'
  const lines = boxesOf(bbox).flatMap((one) => linesIn(one, options))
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
