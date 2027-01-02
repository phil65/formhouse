/** Overture Maps GeoJSON importer (buildings, building parts, transportation, base, places) and pure query builders. */
import { pointInPolygon, sideOf } from '../house/plan.js'
import type { P2, Roof, Surface } from '../house/schema.js'
import type { WaterSaid, WaterWords } from '../scenery/water/words.js'
import { shopFront } from './facade.js'
import {
  bboxCenter,
  boxesOf,
  clamp,
  cleanPolygon,
  dist,
  lonNear,
  mapRoofShape,
  mapRoofType,
  normalizeAngle,
  normalizeSurface,
  pointsBounds,
  polygonArea,
  roundCm,
  wgs84ToLocal,
} from './project.js'
import { applyGrounds, type Grounds, groundUse } from './grounds.js'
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
  GeoWay,
  GeoWayKind,
  ImportOptions,
} from './types.js'

const DEG = Math.PI / 180
const RAD = 180 / Math.PI

/** Default Overture Maps monthly release tag used by query builders. */
export const OVERTURE_DEFAULT_RELEASE = '2026-12-16.0'

/** Overture Maps theme/type pairs imported into formhouse. */
export const OVERTURE_THEMES = [
  { theme: 'buildings', type: 'building' },
  { theme: 'buildings', type: 'building_part' },
  { theme: 'transportation', type: 'segment' },
  { theme: 'base', type: 'land_use' },
  { theme: 'base', type: 'land' },
  { theme: 'base', type: 'water' },
  { theme: 'places', type: 'place' },
] as const

export type OvertureThemeType = (typeof OVERTURE_THEMES)[number]['type']

const DEFAULT_QUERY_TYPES: readonly OvertureThemeType[] = [
  'building',
  'building_part',
  'segment',
  'land_use',
  'water',
  'place',
]

export type OvertureGeometry =
  | { type: 'Point'; coordinates: readonly number[] }
  | { type: 'MultiPoint'; coordinates: readonly (readonly number[])[] }
  | { type: 'LineString'; coordinates: readonly (readonly number[])[] }
  | { type: 'MultiLineString'; coordinates: readonly (readonly (readonly number[])[])[] }
  | { type: 'Polygon'; coordinates: readonly (readonly (readonly number[])[])[] }
  | { type: 'MultiPolygon'; coordinates: readonly (readonly (readonly (readonly number[])[])[])[] }
  | { type: 'GeometryCollection'; geometries: readonly OvertureGeometry[] }

export interface OvertureNames {
  primary?: string | null
  common?: Record<string, string> | null
  rules?: readonly unknown[] | null
}

export interface OvertureTaxonomy {
  primary?: string | null
  alternates?: readonly string[] | null
  hierarchy?: readonly string[] | null
}

export interface OvertureCategories {
  primary?: string | null
  alternate?: readonly string[] | null
}

export interface OvertureRoadFlag {
  values?: readonly string[] | null
  between?: readonly number[] | null
}

export interface OvertureLevelRule {
  value?: number | null
  between?: readonly number[] | null
}

export interface OvertureProperties {
  id?: string | number | null
  theme?: string | null
  type?: string | null
  subtype?: string | null
  class?: string | null
  names?: OvertureNames | string | null
  name?: string | null
  building_id?: string | number | null
  has_parts?: boolean | null
  is_underground?: boolean | null
  is_tunnel?: boolean | null
  is_covered?: boolean | null
  height?: number | string | null
  num_floors?: number | string | null
  num_floors_underground?: number | string | null
  min_height?: number | string | null
  min_floor?: number | string | null
  roof_shape?: string | null
  roof_height?: number | string | null
  roof_orientation?: string | null
  roof_direction?: number | string | null
  roof_color?: string | null
  roof_material?: string | null
  facade_color?: string | null
  facade_material?: string | null
  level?: number | string | null
  width?: number | string | null
  taxonomy?: OvertureTaxonomy | string | null
  basic_category?: string | null
  categories?: OvertureCategories | string | null
  road_flags?: readonly (string | OvertureRoadFlag)[] | string | null
  rail_flags?: readonly (string | OvertureRoadFlag)[] | string | null
  level_rules?: readonly OvertureLevelRule[] | string | null
  [key: string]: unknown
}

export interface OvertureFeature {
  type: 'Feature'
  id?: string | number | null
  geometry: OvertureGeometry | null
  properties?: OvertureProperties | null
  bbox?: readonly number[]
}

export interface OvertureFeatureCollection {
  type: 'FeatureCollection'
  features: readonly OvertureFeature[]
  bbox?: readonly number[]
}

export type OvertureFeatureSource = OvertureFeatureCollection | readonly OvertureFeature[]

export interface OvertureThemeBundle {
  buildings?: OvertureFeatureSource
  buildingParts?: OvertureFeatureSource
  segments?: OvertureFeatureSource
  landUse?: OvertureFeatureSource
  land?: OvertureFeatureSource
  landCover?: OvertureFeatureSource
  water?: OvertureFeatureSource
  places?: OvertureFeatureSource
}

export type OvertureInput = OvertureFeatureCollection | readonly OvertureFeature[] | OvertureThemeBundle

export interface OvertureQueryOptions {
  /** Overture Maps release identifier (default OVERTURE_DEFAULT_RELEASE). */
  release?: string
  /** Feature types to include (default: building, building_part, segment, land_use, water, place). */
  types?: readonly OvertureThemeType[]
  /** Output format for `overturemaps download` commands (default 'geojson'). */
  format?: 'geojson' | 'geojsonseq' | 'geoparquet'
  /** Output directory prefix for exported files (default '.'). */
  outputDir?: string
}

export interface OvertureImportOptions extends ImportOptions {
  /** Optional WGS84 bounding box [west, south, east, north] used as fallback origin center. */
  bbox?: GeoBbox
}

type FeatureKind = 'building' | 'building_part' | 'segment' | 'land_use' | 'land' | 'water' | 'place' | 'ignore'

const RAIL_CLASS_MAP: Record<string, GeoRailwayKind> = {
  standard_gauge: 'rail',
  narrow_gauge: 'rail',
  rail: 'rail',
  light_rail: 'light_rail',
  tram: 'tram',
  subway: 'subway',
  monorail: 'monorail',
  funicular: 'funicular',
}

const PLACE_CATEGORY_MAP: Record<string, GeoPoiKind> = {
  bus_stop: 'bus_stop',
  bus_station: 'bus_stop',
  public_transit_stop: 'bus_stop',
  tram_stop: 'tram_stop',
  tram_station: 'tram_stop',
  light_rail_station: 'tram_stop',
  train_station: 'train_station',
  railway_station: 'train_station',
  commuter_rail_station: 'train_station',
  subway_station: 'subway_entrance',
  metro_station: 'subway_entrance',
  subway_entrance: 'subway_entrance',
  ferry_terminal: 'ferry_terminal',
  ferry_port: 'ferry_terminal',
  fountain: 'fountain',
  cafe: 'cafe',
  coffee_shop: 'cafe',
  newsstand: 'newsstand',
  kiosk: 'newsstand',
  post_box: 'mailbox',
  landmark: 'landmark',
  monument: 'landmark',
}

const ROAD_CLASS_MAP: Record<string, { is: GeoWayKind; wide: number }> = {
  motorway: { is: 'street', wide: 12 },
  trunk: { is: 'street', wide: 10 },
  primary: { is: 'street', wide: 9 },
  secondary: { is: 'street', wide: 8 },
  tertiary: { is: 'street', wide: 7 },
  residential: { is: 'lane', wide: 5.5 },
  living_street: { is: 'lane', wide: 4.5 },
  unclassified: { is: 'lane', wide: 5 },
  service: { is: 'alley', wide: 3.5 },
  alley: { is: 'alley', wide: 3 },
  track: { is: 'alley', wide: 3 },
  pedestrian: { is: 'footpath', wide: 4 },
  footway: { is: 'footpath', wide: 2 },
  path: { is: 'footpath', wide: 1.8 },
  cycleway: { is: 'footpath', wide: 2.5 },
  steps: { is: 'stairs', wide: 2 },
}

const SQUARE_KINDS = new Set(['plaza', 'square', 'pedestrian', 'market', 'marketplace', 'piazza'])
const GREEN_KINDS = new Set([
  'park',
  'garden',
  'grass',
  'village_green',
  'recreation',
  'recreation_ground',
  'meadow',
  'lawn',
  'green',
  'playground',
  'botanical_garden',
  'dog_park',
  'heath',
])
const YARD_KINDS = new Set(['courtyard', 'schoolyard', 'yard', 'cemetery'])
const WOODLAND_KINDS = new Set([
  'forest',
  'wood',
  'woodland',
  'tree',
  'trees',
  'tree_row',
  'grove',
  'orchard',
  'shrub',
  'scrub',
])

const CANAL_WIDTHS: Record<string, number> = {
  canal: 8,
  stream: 4,
  brook: 4,
  creek: 4,
  drain: 3,
  ditch: 2.5,
  river: 12,
  waterway: 4,
}

const SEA_KINDS = new Set(['ocean', 'sea', 'bay', 'strait', 'lagoon'])
const RIVER_KINDS = new Set(['river'])
const LAKE_KINDS = new Set(['lake', 'pond', 'reservoir', 'basin', 'water'])

const BUILDING_SUBTYPES = new Set([
  'residential',
  'commercial',
  'industrial',
  'civic',
  'religious',
  'education',
  'medical',
  'transportation',
  'agricultural',
  'outbuilding',
  'entertainment',
  'service',
  'military',
])

const BUILDING_SIGNAL_KEYS = [
  'has_parts',
  'num_floors',
  'roof_shape',
  'roof_height',
  'roof_orientation',
  'roof_direction',
  'roof_material',
  'roof_color',
  'facade_color',
  'facade_material',
  'min_height',
  'min_floor',
  'height',
] as const

function str(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed || undefined
}

function num(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return undefined
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

function featureId(feature: OvertureFeature): string | undefined {
  const raw = feature.id ?? feature.properties?.id
  if (typeof raw === 'string') return raw.trim() || undefined
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw)
  return undefined
}

function extractName(props?: OvertureProperties | null): string | undefined {
  if (!props) return undefined
  const names = props.names
  if (names && typeof names === 'object') {
    const primary = str(names.primary)
    if (primary) return primary
    if (names.common && typeof names.common === 'object') {
      for (const val of Object.values(names.common)) {
        const candidate = str(val)
        if (candidate) return candidate
      }
    }
  } else if (typeof names === 'string') {
    const trimmed = names.trim()
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as OvertureNames
        const primary = str(parsed.primary)
        if (primary) return primary
      } catch {
        // Not JSON; fall through to flat name handling.
      }
    } else if (trimmed) {
      return trimmed
    }
  }
  return str(props.name)
}

function resolveRoofType(raw?: string | null): Roof['type'] | undefined {
  const text = str(raw)
  if (!text) return undefined
  const mapped = mapRoofType(text)
  if (mapped) return mapped
  switch (text.toLowerCase().replace(/[\s-]+/g, '_')) {
    case 'pitched':
    case 'round_gabled':
    case 'double_gable':
      return 'gable'
    case 'quadruple_saltbox':
    case 'cone':
    case 'conical':
    case 'pyramid':
      return 'hip'
    case 'flat_roof':
      return 'flat'
    case 'curved':
    case 'arched':
      return 'barrel'
    default:
      return undefined
  }
}

function isFeatureArray(value: unknown): value is readonly OvertureFeature[] {
  return Array.isArray(value)
}

function isFeatureCollection(input: OvertureInput): input is OvertureFeatureCollection {
  return (
    typeof input === 'object' &&
    input !== null &&
    !isFeatureArray(input) &&
    'type' in input &&
    input.type === 'FeatureCollection' &&
    Array.isArray(input.features)
  )
}

function unwrapSource(source?: OvertureFeatureSource): readonly OvertureFeature[] {
  if (!source) return []
  return isFeatureArray(source) ? source : source.features
}

function normalizeTag(value?: string | null): string | undefined {
  const text = str(value)
  return text ? text.toLowerCase().replace(/[\s-]+/g, '_') : undefined
}

function isWaterTag(tag?: string): boolean {
  return Boolean(tag && (tag in CANAL_WIDTHS || SEA_KINDS.has(tag) || RIVER_KINDS.has(tag) || LAKE_KINDS.has(tag)))
}

function isLandTag(tag?: string): boolean {
  return Boolean(
    tag && (SQUARE_KINDS.has(tag) || GREEN_KINDS.has(tag) || YARD_KINDS.has(tag) || WOODLAND_KINDS.has(tag)),
  )
}

function parseJsonObject<T extends object>(raw: unknown): T | undefined {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as T
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('{')) {
      try {
        const obj = JSON.parse(trimmed)
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj as T
      } catch {
        // Ignore malformed JSON string.
      }
    }
  }
  return undefined
}

function parseJsonArray<T>(raw: unknown): readonly T[] | undefined {
  if (Array.isArray(raw)) return raw as readonly T[]
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) return parsed as readonly T[]
      } catch {
        // Ignore malformed JSON string.
      }
    }
  }
  return undefined
}

function extractCategories(props?: OvertureProperties | null): string[] {
  if (!props) return []
  const out: string[] = []
  const seen = new Set<string>()
  const push = (value: unknown) => {
    const tag = normalizeTag(typeof value === 'string' ? value : undefined)
    if (tag && !seen.has(tag)) {
      seen.add(tag)
      out.push(tag)
    }
  }

  const taxonomy = parseJsonObject<OvertureTaxonomy>(props.taxonomy)
  if (taxonomy) {
    push(taxonomy.primary)
    if (Array.isArray(taxonomy.alternates)) {
      for (const alt of taxonomy.alternates) push(alt)
    }
    if (Array.isArray(taxonomy.hierarchy)) {
      for (let i = taxonomy.hierarchy.length - 1; i >= 0; i--) push(taxonomy.hierarchy[i])
    }
  } else if (typeof props.taxonomy === 'string' && !props.taxonomy.trim().startsWith('{')) {
    push(props.taxonomy)
  }

  push(props.basic_category)

  const categories = parseJsonObject<OvertureCategories>(props.categories)
  if (categories) {
    push(categories.primary)
    if (Array.isArray(categories.alternate)) {
      for (const alt of categories.alternate) push(alt)
    }
  } else if (typeof props.categories === 'string' && !props.categories.trim().startsWith('{')) {
    push(props.categories)
  }

  return out
}

function classifyPlaceKind(props: OvertureProperties): GeoPoiKind | undefined {
  for (const tag of extractCategories(props)) {
    const kind = PLACE_CATEGORY_MAP[tag]
    if (kind) return kind
  }
  for (const fallback of [normalizeTag(props.class), normalizeTag(props.subtype)]) {
    if (fallback && fallback in PLACE_CATEGORY_MAP) return PLACE_CATEGORY_MAP[fallback]
  }
  return undefined
}

function classifyFeature(feature: OvertureFeature, forced?: FeatureKind): FeatureKind {
  const props = feature.properties ?? {}
  const explicitType = normalizeTag(props.type)
  if (forced) {
    if (forced === 'building' && (explicitType === 'building_part' || props.building_id != null)) {
      return 'building_part'
    }
    return forced
  }

  if (explicitType === 'building') return 'building'
  if (explicitType === 'building_part') return 'building_part'
  if (explicitType === 'segment') return 'segment'
  if (explicitType === 'land_use') return 'land_use'
  if (explicitType === 'land' || explicitType === 'land_cover') return 'land'
  if (explicitType === 'water') return 'water'
  if (explicitType === 'place') return 'place'
  if (explicitType === 'connector') return 'ignore'

  const theme = normalizeTag(props.theme)
  const subtype = normalizeTag(props.subtype)
  const cls = normalizeTag(props.class)
  const geomType = feature.geometry?.type

  if (theme === 'buildings') return props.building_id != null ? 'building_part' : 'building'
  if (theme === 'transportation')
    return geomType === 'LineString' || geomType === 'MultiLineString' ? 'segment' : 'ignore'
  if (theme === 'base') {
    if (isWaterTag(cls) || isWaterTag(subtype)) return 'water'
    if (isLandTag(cls) || isLandTag(subtype)) return 'land_use'
    return 'land'
  }
  if (theme === 'places') return 'place'

  if (geomType === 'LineString' || geomType === 'MultiLineString') {
    if (
      subtype === 'road' ||
      subtype === 'rail' ||
      props.road_flags != null ||
      props.rail_flags != null ||
      (cls && (cls in ROAD_CLASS_MAP || cls in RAIL_CLASS_MAP))
    ) {
      return 'segment'
    }
    if (isWaterTag(cls) || isWaterTag(subtype)) return 'water'
    if (cls === 'tree_row' || subtype === 'tree_row') return 'land'
    return 'ignore'
  }

  if (geomType === 'Point' || geomType === 'MultiPoint') {
    if (WOODLAND_KINDS.has(cls ?? '') || WOODLAND_KINDS.has(subtype ?? '')) return 'land'
    if (props.taxonomy != null || props.basic_category != null || extractCategories(props).length > 0) return 'place'
    return 'ignore'
  }

  if (geomType === 'Polygon' || geomType === 'MultiPolygon') {
    if (props.building_id != null) return 'building_part'
    if (BUILDING_SIGNAL_KEYS.some((k) => props[k] != null)) return 'building'
    if (isWaterTag(cls) || isWaterTag(subtype)) return 'water'
    if (isLandTag(cls) || isLandTag(subtype)) return 'land_use'
    if (subtype && BUILDING_SUBTYPES.has(subtype)) return 'building'
  }

  return 'ignore'
}

function polygonRings(geom: OvertureGeometry | null): { outer: GeoLonLat[]; holes: GeoLonLat[][] }[] {
  if (!geom) return []
  if (geom.type === 'Polygon') {
    const outer = geom.coordinates[0]
    if (!outer?.length) return []
    const holes = geom.coordinates
      .slice(1)
      .map(toLonLats)
      .filter((h) => h.length >= 3)
    return [{ outer: toLonLats(outer), holes }]
  }
  if (geom.type === 'MultiPolygon') {
    const out: { outer: GeoLonLat[]; holes: GeoLonLat[][] }[] = []
    for (const poly of geom.coordinates) {
      const outer = poly[0]
      if (!outer?.length) continue
      const holes = poly
        .slice(1)
        .map(toLonLats)
        .filter((h) => h.length >= 3)
      out.push({ outer: toLonLats(outer), holes })
    }
    return out
  }
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(polygonRings)
  return []
}

function outerRings(geom: OvertureGeometry | null): GeoLonLat[][] {
  return polygonRings(geom).map((p) => p.outer)
}

function lineStrings(geom: OvertureGeometry | null): GeoLonLat[][] {
  if (!geom) return []
  if (geom.type === 'LineString') return geom.coordinates.length >= 2 ? [toLonLats(geom.coordinates)] : []
  if (geom.type === 'MultiLineString') {
    return geom.coordinates.filter((line) => line.length >= 2).map(toLonLats)
  }
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(lineStrings)
  return []
}

function pointCoords(geom: OvertureGeometry | null): GeoLonLat[] {
  if (!geom) return []
  if (geom.type === 'Point') return toLonLat(geom.coordinates) ? [toLonLat(geom.coordinates)!] : []
  if (geom.type === 'MultiPoint') return toLonLats(geom.coordinates)
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(pointCoords)
  return []
}

function toLonLat(coord: readonly number[]): GeoLonLat | undefined {
  const lon = coord[0]
  const lat = coord[1]
  return typeof lon === 'number' && typeof lat === 'number' && Number.isFinite(lon) && Number.isFinite(lat)
    ? [lon, lat]
    : undefined
}

function toLonLats(coords: readonly (readonly number[])[]): GeoLonLat[] {
  const out: GeoLonLat[] = []
  for (const c of coords) {
    const pt = toLonLat(c)
    if (pt) out.push(pt)
  }
  return out
}

function featureLonLatCenter(geom: OvertureGeometry | null): GeoLonLat | undefined {
  const pts = [...outerRings(geom).flat(), ...lineStrings(geom).flat(), ...pointCoords(geom)]
  if (!pts.length) return undefined
  let minLon = Infinity
  let maxLon = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity
  for (const [given, lat] of pts) {
    const lon = lonNear(given, pts[0]![0])
    if (lon < minLon) minLon = lon
    if (lon > maxLon) maxLon = lon
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  }
  return [(minLon + maxLon) / 2, (minLat + maxLat) / 2]
}

function resolveOrigin(
  items: readonly { feature: OvertureFeature; kind: FeatureKind }[],
  options?: OvertureImportOptions,
): GeoOrigin {
  const elevation = options?.origin?.elevation ?? 0
  if (options?.origin?.lon !== undefined && options?.origin?.lat !== undefined) {
    return { lon: options.origin.lon, lat: options.origin.lat, elevation }
  }

  let fallback: GeoLonLat = [0, 0]
  if (options?.bbox) {
    fallback = bboxCenter(options.bbox)
  } else {
    const primary = items.filter((item) => item.kind === 'building' || item.kind === 'building_part')
    const pool = primary.length ? primary : items
    let sumLon = 0
    let sumLat = 0
    let count = 0
    let first: number | undefined
    for (const { feature } of pool) {
      const c = featureLonLatCenter(feature.geometry)
      if (!c) continue
      first ??= c[0]
      sumLon += lonNear(c[0], first)
      sumLat += c[1]
      count++
    }
    if (count > 0) fallback = [lonNear(sumLon / count, 0), sumLat / count]
  }

  return {
    lon: options?.origin?.lon ?? fallback[0],
    lat: options?.origin?.lat ?? fallback[1],
    elevation,
  }
}

function rotatePoint([x, y]: P2, angleDeg: number): P2 {
  const rad = angleDeg * DEG
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [x * c - y * s, x * s + y * c]
}

/** World angle (degrees CCW from east) of the longer axis of a polygon's minimum-area bounding box. */
function longAxisAngle(ring: readonly P2[]): number {
  let bestAngle = 0
  let bestArea = Infinity
  let bestLong = 0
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
      bestLong = width >= depth ? angle : angle + 90
    }
  }
  return normalizeAngle(bestArea < Infinity ? bestLong : bestAngle)
}

function polygonCentroid(ring: readonly P2[]): P2 {
  let area2 = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]!
    const [x1, y1] = ring[(i + 1) % ring.length]!
    const cross = x0 * y1 - x1 * y0
    area2 += cross
    cx += (x0 + x1) * cross
    cy += (y0 + y1) * cross
  }
  if (Math.abs(area2) < 1e-6) {
    let sx = 0
    let sy = 0
    for (const [x, y] of ring) {
      sx += x
      sy += y
    }
    return [sx / ring.length, sy / ring.length]
  }
  return [cx / (3 * area2), cy / (3 * area2)]
}

/**
 * Convert Overture `roof_direction` (compass bearing clockwise from north, 0 = N, 90 = E, 180 = S, 270 = W)
 * into formhouse world `fallAngle` (degrees CCW from south: 0 = S, 90 = E, 180 = N, 270 = W).
 */
function bearingToFallAngle(bearingDeg: number): number {
  return roundCm((((180 - bearingDeg) % 360) + 360) % 360)
}

/**
 * Convert Overture `roof_direction` (ridge bearing clockwise from north: 0 = N-S, 90 = E-W)
 * into formhouse world `ridgeAngle` (degrees CCW from east: 0 = E-W, 90 = N-S).
 */
function bearingToRidgeAngle(bearingDeg: number): number {
  return normalizeAngle(90 - bearingDeg)
}

function buildRoofSpec(
  props: OvertureProperties,
  ring: readonly P2[],
  height: number | undefined,
  roofSurface: Surface | undefined,
): { roof?: GeoRoofSpec; eaves?: number } {
  const roofType = resolveRoofType(props.roof_shape)
  const roofShape = typeof props.roof_shape === 'string' ? mapRoofShape(props.roof_shape) : undefined
  const roofHeight = num(props.roof_height)
  const roofDirection = num(props.roof_direction)
  const roofOrientation = normalizeTag(props.roof_orientation)

  const inferredEaves =
    height !== undefined && roofHeight !== undefined && roofHeight >= 0 && height - roofHeight > 0.5
      ? roundCm(height - roofHeight)
      : undefined

  const hasExplicitRoof =
    roofType !== undefined ||
    roofShape !== undefined ||
    roofHeight !== undefined ||
    roofDirection !== undefined ||
    roofOrientation === 'along' ||
    roofOrientation === 'across'

  if (!hasExplicitRoof) return { eaves: inferredEaves }

  const type: Roof['type'] = roofType ?? (roofHeight !== undefined && roofHeight <= 0.1 ? 'flat' : 'gable')

  const spec: GeoRoofSpec = { type, ...(roofShape ? { shape: roofShape } : {}) }
  if (roofSurface) spec.surface = roofSurface

  if (type === 'flat') {
    if (height !== undefined && height > 0) {
      spec.eaves = roundCm(height)
      spec.top = roundCm(height)
    }
  } else {
    if (inferredEaves !== undefined) spec.eaves = inferredEaves
    if (height !== undefined && height > 0) spec.top = roundCm(height)

    if (roofDirection !== undefined) {
      if (type === 'shed') {
        spec.fallAngle = bearingToFallAngle(roofDirection)
      } else {
        spec.ridgeAngle = bearingToRidgeAngle(roofDirection)
      }
    } else if (roofOrientation === 'along' || roofOrientation === 'across') {
      if (type !== 'shed') {
        const axis = longAxisAngle(ring)
        spec.ridgeAngle = roofOrientation === 'across' ? normalizeAngle(axis + 90) : axis
      }
    }
  }

  return { roof: spec, eaves: inferredEaves }
}

function surfaceFromProps(material: unknown, color: unknown, fallback: Surface): Surface | undefined {
  const mat = str(material)
  const col = str(color)
  if (!mat && !col) return undefined
  return normalizeSurface(mat, col, fallback)
}

const UNDERGROUND_FLAGS = new Set(['is_tunnel', 'is_underground', 'is_covered'])

function mergedSpan(intervals: readonly [number, number][]): number {
  if (!intervals.length) return 0
  const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let total = 0
  let [curLo, curHi] = sorted[0]!
  for (let i = 1; i < sorted.length; i++) {
    const [lo, hi] = sorted[i]!
    if (lo <= curHi) {
      if (hi > curHi) curHi = hi
    } else {
      total += curHi - curLo
      curLo = lo
      curHi = hi
    }
  }
  total += curHi - curLo
  return total
}

function betweenInterval(between: readonly number[] | null | undefined): [number, number] | 'full' {
  if (!between || between.length < 2) return 'full'
  const a = num(between[0])
  const b = num(between[1])
  if (a === undefined || b === undefined) return 'full'
  const lo = clamp(Math.min(a, b), 0, 1)
  const hi = clamp(Math.max(a, b), 0, 1)
  return [lo, hi]
}

function hasUndergroundFlag(rawFlags: OvertureProperties['road_flags']): boolean {
  const flags = parseJsonArray<string | OvertureRoadFlag>(rawFlags)
  if (!flags) return false
  const intervals: [number, number][] = []
  for (const entry of flags) {
    if (typeof entry === 'string') {
      const tag = normalizeTag(entry)
      if (tag && UNDERGROUND_FLAGS.has(tag)) return true
    } else if (entry && typeof entry === 'object' && Array.isArray(entry.values)) {
      const hits = entry.values.some((v) => {
        const tag = normalizeTag(v)
        return Boolean(tag && UNDERGROUND_FLAGS.has(tag))
      })
      if (!hits) continue
      const span = betweenInterval(entry.between)
      if (span === 'full') return true
      if (span[1] > span[0]) intervals.push(span)
    }
  }
  return mergedSpan(intervals) >= 0.5 - 1e-9
}

function isUndergroundSegment(props: OvertureProperties): boolean {
  if (props.is_underground === true || props.is_tunnel === true || props.is_covered === true) return true
  const level = num(props.level)
  if (level !== undefined && level < 0) return true

  const levelRules = parseJsonArray<OvertureLevelRule>(props.level_rules)
  if (levelRules) {
    const intervals: [number, number][] = []
    for (const rule of levelRules) {
      const val = num(rule?.value)
      if (val === undefined || val >= 0) continue
      const span = betweenInterval(rule?.between)
      if (span === 'full') return true
      if (span[1] > span[0]) intervals.push(span)
    }
    if (mergedSpan(intervals) >= 0.5 - 1e-9) return true
  }

  return hasUndergroundFlag(props.road_flags) || hasUndergroundFlag(props.rail_flags)
}

function parseBuildings(
  buildingFeatures: readonly OvertureFeature[],
  partFeatures: readonly OvertureFeature[],
  origin: GeoOrigin,
  options: OvertureImportOptions | undefined,
): GeoBuilding[] {
  const buildings: GeoBuilding[] = []
  const bySourceId = new Map<string, GeoBuilding[]>()
  const wallFallback = options?.wallSurface ?? 'plaster'
  const roofFallback = options?.roofSurface ?? 'terracotta'

  for (const [idx, feature] of buildingFeatures.entries()) {
    const props = feature.properties ?? {}
    if (props.is_underground === true) continue
    const polys = polygonRings(feature.geometry)
    if (!polys.length) continue

    const rawId = featureId(feature) ?? `overture-building-${idx + 1}`
    const name = extractName(props)
    const height = num(props.height)
    const floors = num(props.num_floors)
    const wallSurface = surfaceFromProps(props.facade_material, props.facade_color, wallFallback)
    const roofSurface = surfaceFromProps(props.roof_material, props.roof_color, roofFallback)
    const use = str(props.class) ?? str(props.subtype)

    for (const [ringIdx, { outer: lonLats, holes: rawHoles }] of polys.entries()) {
      const local = cleanPolygon(
        lonLats.map((pt) => wgs84ToLocal(pt, origin)),
        0.2,
        0.04,
      )
      if (local.length < 3 || Math.abs(polygonArea(local)) < 2) continue
      const holes = rawHoles
        .map((h) =>
          cleanPolygon(
            h.map((pt) => wgs84ToLocal(pt, origin)),
            0.2,
            0.04,
          ),
        )
        .filter((h) => h.length >= 3 && Math.abs(polygonArea(h)) >= 1)

      const { roof, eaves } = buildRoofSpec(props, local, height, roofSurface)
      const centroid = polygonCentroid(local)
      const ground = options?.elevationAt ? roundCm(options.elevationAt(centroid[0], centroid[1])) : undefined

      const building: GeoBuilding = {
        id: polys.length === 1 ? rawId : `${rawId}-${ringIdx + 1}`,
        ...(name ? { name } : {}),
        footprint: local,
        ...(holes.length ? { holes } : {}),
        ...(ground !== undefined ? { ground } : {}),
        ...(height !== undefined && height > 0 ? { height: roundCm(height) } : {}),
        ...(eaves !== undefined ? { eaves } : {}),
        ...(floors !== undefined && floors >= 1 ? { floors: Math.round(floors) } : {}),
        ...(roof ? { roof } : {}),
        ...(wallSurface ? { wallSurface } : {}),
        ...(roofSurface ? { roofSurface } : {}),
        ...(use ? { use } : {}),
      }
      buildings.push(building)
      const list = bySourceId.get(rawId)
      if (list) list.push(building)
      else bySourceId.set(rawId, [building])
    }
  }

  for (const [idx, feature] of partFeatures.entries()) {
    const props = feature.properties ?? {}
    if (props.is_underground === true) continue
    const rings = outerRings(feature.geometry)
    if (!rings.length) continue

    const rawId = featureId(feature) ?? `overture-part-${idx + 1}`
    const rawParentId =
      typeof props.building_id === 'string'
        ? props.building_id.trim() || undefined
        : typeof props.building_id === 'number' && Number.isFinite(props.building_id)
          ? String(props.building_id)
          : undefined

    const height = num(props.height)
    const minHeight = num(props.min_height)
    const rawFloors = num(props.num_floors)
    const minFloor = num(props.min_floor)
    const floors =
      rawFloors !== undefined && rawFloors >= 1
        ? minFloor !== undefined && minFloor > 0 && rawFloors > minFloor
          ? Math.round(rawFloors - minFloor)
          : Math.round(rawFloors)
        : undefined
    const wallSurface = surfaceFromProps(props.facade_material, props.facade_color, wallFallback)
    const roofSurface = surfaceFromProps(props.roof_material, props.roof_color, roofFallback)
    const name = extractName(props)
    const use = str(props.class) ?? str(props.subtype)

    for (const [ringIdx, lonLats] of rings.entries()) {
      const local = cleanPolygon(
        lonLats.map((pt) => wgs84ToLocal(pt, origin)),
        0.2,
        0.04,
      )
      if (local.length < 3 || Math.abs(polygonArea(local)) < 1) continue

      const { roof, eaves } = buildRoofSpec(props, local, height, roofSurface)
      const centroid = polygonCentroid(local)

      let parent: GeoBuilding | undefined
      if (rawParentId) {
        const candidates = bySourceId.get(rawParentId)
        if (candidates?.length === 1) {
          parent = candidates[0]
        } else if (candidates && candidates.length > 1) {
          parent =
            candidates.find((c) => pointInPolygon(centroid, c.footprint)) ??
            candidates.reduce((best, cur) =>
              dist(centroid, polygonCentroid(cur.footprint)) < dist(centroid, polygonCentroid(best.footprint))
                ? cur
                : best,
            )
        }
      } else {
        let bestArea = Infinity
        for (const candidate of buildings) {
          if (!pointInPolygon(centroid, candidate.footprint)) continue
          const a = Math.abs(polygonArea(candidate.footprint))
          if (a < bestArea) {
            bestArea = a
            parent = candidate
          }
        }
      }

      if (parent) {
        const part: GeoBuildingPart = {
          footprint: local,
          ...(minHeight !== undefined && minHeight > 0 ? { minHeight: roundCm(minHeight) } : {}),
          ...(height !== undefined && height > 0 ? { height: roundCm(height) } : {}),
          ...(floors !== undefined ? { floors } : {}),
          ...(roof ? { roof } : {}),
          ...(wallSurface ? { wallSurface } : {}),
          ...(roofSurface ? { roofSurface } : {}),
        }
        parent.parts ??= []
        parent.parts.push(part)
      } else {
        // Promote orphan building_part with no parent building to a standalone GeoBuilding.
        const ground = options?.elevationAt ? roundCm(options.elevationAt(centroid[0], centroid[1])) : undefined
        buildings.push({
          id: rings.length === 1 ? rawId : `${rawId}-${ringIdx + 1}`,
          ...(name ? { name } : {}),
          footprint: local,
          ...(ground !== undefined ? { ground } : {}),
          ...(height !== undefined && height > 0 ? { height: roundCm(height) } : {}),
          ...(eaves !== undefined ? { eaves } : {}),
          ...(floors !== undefined ? { floors } : {}),
          ...(roof ? { roof } : {}),
          ...(wallSurface ? { wallSurface } : {}),
          ...(roofSurface ? { roofSurface } : {}),
          ...(use ? { use } : {}),
        })
      }
    }
  }

  // If a parent building omitted height/floors because heights live on its building_parts, inherit the tallest part.
  for (const building of buildings) {
    if (!building.parts?.length) continue
    if (building.height === undefined) {
      const heights = building.parts.map((p) => p.height).filter((h): h is number => h !== undefined && h > 0)
      if (heights.length) building.height = Math.max(...heights)
    }
    if (building.floors === undefined) {
      const partFloors = building.parts.map((p) => p.floors).filter((f): f is number => f !== undefined && f >= 1)
      if (partFloors.length) building.floors = Math.max(...partFloors)
    }
  }

  return buildings
}

function parseSegments(
  segmentFeatures: readonly OvertureFeature[],
  origin: GeoOrigin,
): { ways: GeoWay[]; railways: GeoRailway[] } {
  const ways: GeoWay[] = []
  const railways: GeoRailway[] = []

  for (const [idx, feature] of segmentFeatures.entries()) {
    const props = feature.properties ?? {}
    const subtype = normalizeTag(props.subtype)
    const cls = normalizeTag(props.class)
    if (isUndergroundSegment(props)) continue

    const isRail = subtype === 'rail' || (!subtype && Boolean(cls && cls in RAIL_CLASS_MAP))
    if (isRail) {
      const kind: GeoRailwayKind = (cls && RAIL_CLASS_MAP[cls]) || 'rail'
      const name = extractName(props)
      const rawId = featureId(feature) ?? `overture-rail-${idx + 1}`
      const lines = lineStrings(feature.geometry)

      for (const [lineIdx, lonLats] of lines.entries()) {
        const line = lonLats.map((pt) => wgs84ToLocal(pt, origin))
        if (line.length < 2) continue
        railways.push({
          id: lines.length === 1 ? rawId : `${rawId}-${lineIdx + 1}`,
          kind,
          ...(name ? { name } : {}),
          line,
        })
      }
      continue
    }

    if (subtype && subtype !== 'road') continue
    if (!subtype && (!cls || !(cls in ROAD_CLASS_MAP))) continue

    const mapped = (cls && ROAD_CLASS_MAP[cls]) || { is: 'lane' as GeoWayKind, wide: 5 }
    const explicitWidth = num(props.width)
    const wide = explicitWidth !== undefined && explicitWidth > 0 ? roundCm(explicitWidth) : mapped.wide
    const baseName = extractName(props) ?? `Road ${idx + 1}`
    const id = featureId(feature)
    const lines = lineStrings(feature.geometry)

    for (const [lineIdx, lonLats] of lines.entries()) {
      const line = lonLats.map((pt) => wgs84ToLocal(pt, origin))
      if (line.length < 2) continue
      ways.push({
        ...(id ? { id: lines.length === 1 ? id : `${id}-${lineIdx + 1}` } : {}),
        name: lines.length === 1 ? baseName : `${baseName} ${lineIdx + 1}`,
        line,
        is: mapped.is,
        wide,
        ...(explicitWidth !== undefined && explicitWidth > 0 && { measured: true }),
      })
    }
  }
  return { ways, railways }
}

function tenantKind(props: OvertureProperties): string | undefined {
  for (const category of extractCategories(props)) {
    if (category === 'guesthouse') return 'guest_house'
    if (category === 'newsstand') return 'kiosk'
    if (category === 'coffee_shop') return 'cafe'
    if (category === 'fast_food_restaurant') return 'fast_food'
    if (category === 'grocery_store') return 'supermarket'
    if (shopFront(category) || amenities.includes(category) || ['bakery', 'retail', 'shop'].includes(category))
      return category
  }
  return undefined
}

function parsePlaces(placeFeatures: readonly OvertureFeature[], origin: GeoOrigin, buildings: GeoBuilding[]): GeoPoi[] {
  const pois: GeoPoi[] = []
  for (const [idx, feature] of placeFeatures.entries()) {
    const props = feature.properties ?? {}
    const kind = classifyPlaceKind(props)
    const tenant = tenantKind(props)
    if (!kind && !tenant) continue

    const pts = pointCoords(feature.geometry)
    if (!pts.length) continue

    const rawId = featureId(feature) ?? `overture-place-${idx + 1}`
    const name = extractName(props)
    for (const [ptIdx, lonLat] of pts.entries()) {
      const at = wgs84ToLocal(lonLat, origin)
      const indoors = tenant && houseTenant(buildings, { kind: tenant, at, ...(name ? { name } : {}) })
      if (!kind || (kind === 'newsstand' && indoors)) continue
      pois.push({
        id: pts.length === 1 ? rawId : `${rawId}-${ptIdx + 1}`,
        kind,
        at,
        ...(name ? { name } : {}),
      })
    }
  }
  return pois
}

function openKindOf(cls?: string, subtype?: string): GeoOpen['is'] | undefined {
  for (const tag of [cls, subtype]) {
    if (!tag) continue
    if (SQUARE_KINDS.has(tag)) return 'square'
    if (GREEN_KINDS.has(tag)) return 'green'
    if (YARD_KINDS.has(tag)) return 'yard'
  }
  return undefined
}

function isWoodland(cls?: string, subtype?: string): boolean {
  return Boolean((cls && WOODLAND_KINDS.has(cls)) || (subtype && WOODLAND_KINDS.has(subtype)))
}

function parseLand(landFeatures: readonly OvertureFeature[], origin: GeoOrigin) {
  const grounds: Grounds[] = []
  const open: GeoOpen[] = []
  let trees = 0

  for (const [idx, feature] of landFeatures.entries()) {
    const props = feature.properties ?? {}
    const cls = normalizeTag(props.class)
    const subtype = normalizeTag(props.subtype)

    const use = groundUse(cls) ?? groundUse(subtype)
    if (use) {
      const polygons = polygonRings(feature.geometry)
      const project = (ring: GeoLonLat[]) => cleanPolygon(ring.map((point) => wgs84ToLocal(point, origin)))
      grounds.push({
        use,
        name: extractName(props),
        outlines: polygons.map((polygon) => project(polygon.outer)),
        holes: polygons.flatMap((polygon) => polygon.holes.map(project)),
      })
      continue
    }

    if (isWoodland(cls, subtype)) {
      const pts = pointCoords(feature.geometry)
      if (pts.length) trees += pts.length

      for (const line of lineStrings(feature.geometry)) {
        const local = line.map((pt) => wgs84ToLocal(pt, origin))
        let len = 0
        for (let i = 1; i < local.length; i++) len += dist(local[i - 1]!, local[i]!)
        if (len > 0) trees += Math.max(1, Math.round(len / 8))
      }

      for (const ring of outerRings(feature.geometry)) {
        const local = cleanPolygon(
          ring.map((pt) => wgs84ToLocal(pt, origin)),
          0.3,
          0.05,
        )
        const areaM2 = Math.abs(polygonArea(local))
        if (areaM2 > 1) trees += Math.max(3, Math.round(areaM2 / 80))
      }
      continue
    }

    const kind = openKindOf(cls, subtype)
    if (!kind) continue

    const name = extractName(props)
    const id = featureId(feature)
    const rings = outerRings(feature.geometry)
    for (const [ringIdx, lonLats] of rings.entries()) {
      const outline = cleanPolygon(
        lonLats.map((pt) => wgs84ToLocal(pt, origin)),
        0.25,
        0.04,
      )
      if (outline.length < 3 || Math.abs(polygonArea(outline)) < 4) continue
      open.push({
        ...(id ? { id: rings.length === 1 ? id : `${id}-${ringIdx + 1}` } : { id: `${kind}-${idx + 1}` }),
        ...(name ? { name } : {}),
        outline,
        is: kind,
      })
    }
  }

  return { open, trees: Math.min(400, trees), grounds }
}

function parseWater(
  waterFeatures: readonly OvertureFeature[],
  origin: GeoOrigin,
): { canals: GeoCanal[]; water?: WaterSaid } {
  const canals: GeoCanal[] = []
  const waterWords: WaterWords = {}

  for (const [idx, feature] of waterFeatures.entries()) {
    const props = feature.properties ?? {}
    const cls = normalizeTag(props.class)
    const subtype = normalizeTag(props.subtype)
    const name = extractName(props)
    const id = featureId(feature)
    const explicitWidth = num(props.width)

    const lines = lineStrings(feature.geometry)
    if (lines.length) {
      const defaultWide = (cls ? CANAL_WIDTHS[cls] : undefined) ?? (subtype ? CANAL_WIDTHS[subtype] : undefined) ?? 4
      const wide = explicitWidth !== undefined && explicitWidth > 0 ? roundCm(explicitWidth) : defaultWide
      for (const [lineIdx, lonLats] of lines.entries()) {
        const line = lonLats.map((pt) => wgs84ToLocal(pt, origin))
        if (line.length < 2) continue
        canals.push({
          id: id ? (lines.length === 1 ? id : `${id}-${lineIdx + 1}`) : `canal-${idx + 1}`,
          ...(name ? { name } : {}),
          line,
          wide,
        })
      }
      continue
    }

    const rings = outerRings(feature.geometry)
    if (!rings.length) continue
    const tag = cls ?? subtype
    const cleanName = name ? name.slice(0, 60).trim() : undefined

    if (tag && SEA_KINDS.has(tag)) {
      if (waterWords.sea === undefined) {
        const local = rings[0]!.map((pt) => wgs84ToLocal(pt, origin))
        const centroid = polygonCentroid(local)
        waterWords.sea = Math.abs(centroid[0]) + Math.abs(centroid[1]) > 1 ? sideOf(centroid) : true
      }
    } else if (tag && RIVER_KINDS.has(tag)) {
      if (waterWords.river === undefined) waterWords.river = cleanName || true
    } else if (tag && LAKE_KINDS.has(tag)) {
      if (waterWords.lake === undefined) waterWords.lake = cleanName || true
    }
  }

  const hasWater = waterWords.sea !== undefined || waterWords.river !== undefined || waterWords.lake !== undefined
  return { canals, ...(hasWater ? { water: waterWords } : {}) }
}

function collectInput(input: OvertureInput): { feature: OvertureFeature; kind: FeatureKind }[] {
  const out: { feature: OvertureFeature; kind: FeatureKind }[] = []

  if (isFeatureArray(input) || isFeatureCollection(input)) {
    const features = isFeatureArray(input) ? input : input.features
    for (const feature of features) {
      if (!feature || feature.type !== 'Feature') continue
      out.push({ feature, kind: classifyFeature(feature) })
    }
    return out
  }

  const pushBucket = (source: OvertureFeatureSource | undefined, forced: FeatureKind) => {
    for (const feature of unwrapSource(source)) {
      if (!feature || feature.type !== 'Feature') continue
      out.push({ feature, kind: classifyFeature(feature, forced) })
    }
  }

  pushBucket(input.buildings, 'building')
  pushBucket(input.buildingParts, 'building_part')
  pushBucket(input.segments, 'segment')
  pushBucket(input.landUse, 'land_use')
  pushBucket(input.land, 'land')
  pushBucket(input.landCover, 'land')
  pushBucket(input.water, 'water')
  pushBucket(input.places, 'place')
  return out
}

/** Parse Overture Maps GeoJSON (mixed FeatureCollection, feature array, or theme bundle) into a normalized GeoScene. */
export function parseOverture(input: OvertureInput, options?: OvertureImportOptions): GeoScene {
  const classified = collectInput(input)
  const origin = resolveOrigin(classified, options)

  const buildingFeatures: OvertureFeature[] = []
  const partFeatures: OvertureFeature[] = []
  const segmentFeatures: OvertureFeature[] = []
  const landFeatures: OvertureFeature[] = []
  const waterFeatures: OvertureFeature[] = []
  const placeFeatures: OvertureFeature[] = []

  for (const { feature, kind } of classified) {
    if (kind === 'building') buildingFeatures.push(feature)
    else if (kind === 'building_part') partFeatures.push(feature)
    else if (kind === 'segment') segmentFeatures.push(feature)
    else if (kind === 'land_use' || kind === 'land') landFeatures.push(feature)
    else if (kind === 'water') waterFeatures.push(feature)
    else if (kind === 'place') placeFeatures.push(feature)
  }

  const buildings = parseBuildings(buildingFeatures, partFeatures, origin, options)
  const { ways, railways } = parseSegments(segmentFeatures, origin)
  const { open, trees, grounds } = parseLand(landFeatures, origin)
  applyGrounds(buildings, grounds, ways)
  const { canals, water } = parseWater(waterFeatures, origin)
  const pois = parsePlaces(placeFeatures, origin, buildings)

  return {
    origin,
    buildings,
    ways,
    open,
    ...(canals.length ? { canals } : {}),
    ...(pois.length ? { pois } : {}),
    ...(railways.length ? { railways } : {}),
    ...(water ? { water } : {}),
    ...(trees > 0 ? { trees: clamp(trees, 0, 400) } : {}),
  }
}

/** Import Overture Maps GeoJSON into a validated formhouse Scenery and standalone ImportedHouse list. */
export function importOverture(input: OvertureInput, options?: OvertureImportOptions): GeoImportResult {
  const scene = parseOverture(input, options)
  return buildGeoScenery(scene, options)
}

const THEME_BY_TYPE: Record<OvertureThemeType, string> = {
  building: 'buildings',
  building_part: 'buildings',
  segment: 'transportation',
  land_use: 'base',
  land: 'base',
  water: 'base',
  place: 'places',
}

const DUCKDB_COLUMNS: Record<OvertureThemeType, string> = {
  building:
    "id, 'buildings' AS theme, 'building' AS type, names, subtype, class, height, num_floors, roof_shape, roof_height, roof_orientation, roof_direction, roof_color, roof_material, facade_color, facade_material, is_underground, has_parts, geometry",
  building_part:
    "id, 'buildings' AS theme, 'building_part' AS type, building_id, names, height, min_height, num_floors, min_floor, roof_shape, roof_height, roof_orientation, roof_direction, roof_color, roof_material, facade_color, facade_material, is_underground, geometry",
  segment:
    "id, 'transportation' AS theme, 'segment' AS type, names, subtype, class, road_flags, rail_flags, level_rules, geometry",
  land_use: "id, 'base' AS theme, 'land_use' AS type, names, subtype, class, geometry",
  land: "id, 'base' AS theme, 'land' AS type, names, subtype, class, geometry",
  water: "id, 'base' AS theme, 'water' AS type, names, subtype, class, geometry",
  place: "id, 'places' AS theme, 'place' AS type, names, taxonomy, basic_category, geometry",
}

function sanitizeSqlToken(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._/-]/g, '')
}

function formatCoord(n: number): string {
  return Number.isFinite(n) ? String(Math.round(n * 1e7) / 1e7) : '0'
}

/**
 * Generate ready-to-run DuckDB SQL querying public anonymous Overture Maps S3 Parquet with bbox pushdown,
 * exporting GeoJSON files for each requested Overture feature type.
 */
export function overtureDuckDbSql(bbox: GeoBbox, options?: OvertureQueryOptions): string {
  const [, south, , north] = bbox
  const release = sanitizeSqlToken(options?.release ?? OVERTURE_DEFAULT_RELEASE) || OVERTURE_DEFAULT_RELEASE
  const types = options?.types?.length ? options.types : DEFAULT_QUERY_TYPES
  const dir = sanitizeSqlToken(options?.outputDir ?? '.').replace(/\/+$/, '') || '.'

  const across = boxesOf(bbox)
    .map(([west, , east]) => `bbox.xmin <= ${formatCoord(east)} AND bbox.xmax >= ${formatCoord(west)}`)
    .join(' OR ')
  const s = formatCoord(south)
  const n = formatCoord(north)

  const header = [
    'INSTALL spatial;',
    'LOAD spatial;',
    'INSTALL httpfs;',
    'LOAD httpfs;',
    "SET s3_region = 'us-west-2';",
  ].join('\n')

  const queries = types.map((type) => {
    const theme = THEME_BY_TYPE[type]
    const cols = DUCKDB_COLUMNS[type]
    const path = `s3://overturemaps-us-west-2/release/${release}/theme=${theme}/type=${type}/*`
    const outFile = dir === '.' ? `${type}.geojson` : `${dir}/${type}.geojson`
    const extraWhere = type === 'segment' ? "\n    AND subtype IN ('road', 'rail')" : ''
    return [
      'COPY (',
      `  SELECT ${cols}`,
      `  FROM read_parquet('${path}', filename = true, hive_partitioning = 1)`,
      `  WHERE ${across.includes(' OR ') ? `(${across})` : across}`,
      `    AND bbox.ymin <= ${n} AND bbox.ymax >= ${s}${extraWhere}`,
      `) TO '${outFile}' WITH (FORMAT GDAL, DRIVER 'GeoJSON');`,
    ].join('\n')
  })

  return `${header}\n\n${queries.join('\n\n')}\n`
}

function shellQuote(arg: string): string {
  return /^[a-zA-Z0-9_./:=-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, "'\\''")}'`
}

/**
 * Generate ready-to-run `overturemaps download` CLI commands for each requested Overture theme/type.
 * For a box across the date line there are two of each, `building` and `building-2`, with a file each: hand in the features of both.
 */
export function overtureCliCommands(bbox: GeoBbox, options?: OvertureQueryOptions): Record<string, string> {
  const types = options?.types?.length ? options.types : DEFAULT_QUERY_TYPES
  const format = options?.format ?? 'geojson'
  const ext = format === 'geoparquet' ? 'parquet' : format
  const dir = (options?.outputDir ?? '.').replace(/\/+$/, '') || '.'
  const releaseFlag = options?.release ? ` --release=${shellQuote(sanitizeSqlToken(options.release))}` : ''

  const out: Record<string, string> = {}
  const all = types.flatMap((type) =>
    boxesOf(bbox).map((box, i) => ({ type, box, key: i ? `${type}-${i + 1}` : type })),
  )
  for (const { type, box, key } of all) {
    const file = dir === '.' ? `${key}.${ext}` : `${dir}/${key}.${ext}`
    out[key] =
      `overturemaps download --bbox=${box.map(formatCoord).join(',')} -f ${format} --type=${type}${releaseFlag} -o ${shellQuote(file)}`
  }
  return out
}
