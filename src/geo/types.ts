/** Shared data types for importing real-world geographic data into formhouse. */
import type { House, P2, Roof, Side, Surface } from '../house/schema.js'
import type { Climate } from '../scenery/climate.js'
import type { GroundKind } from '../scenery/kinds.js'
import type { Pavement, Plot, Scenery } from '../scenery/schema.js'
import type { WaterSaid } from '../scenery/water/words.js'

/** A point in WGS84 degrees: [longitude, latitude]. */
export type GeoLonLat = [number, number]

/** A bounding box in WGS84 degrees: [west, south, east, north]. */
export type GeoBbox = [number, number, number, number]

/** Where local [0, 0] lies on Earth, and the ground elevation that corresponds to z = 0. */
export interface GeoOrigin {
  lon: number
  lat: number
  /** Reference ground elevation in metres above sea level (maps to local z = 0). */
  elevation: number
}

/** Finer roof shape when the source distinguishes them (used by shells; regular houses use `type`). */
export type GeoRoofShape = 'pyramidal' | 'dome' | 'onion' | 'cone' | 'round'

/** A measured or inferred roof shape on a building or building part. */
export interface GeoRoofSpec {
  type: Roof['type']
  /** The source says nothing of its kind, not even that it slopes (only a color, say): `type` is a guess. */
  guessed?: true
  /** Optional finer roof shape from the source (e.g. "dome", "onion", "cone", "pyramidal"). */
  shape?: GeoRoofShape
  /** Degrees; ignored for flat roofs. */
  pitch?: number
  /** Degrees counter-clockwise from east (world plan), or left out to follow the longer axis. */
  ridgeAngle?: number
  /** Eaves height above the building's base, in metres. */
  eaves?: number
  /** Ridge / top height above the building's base, in metres. */
  top?: number
  /** Direction of the low side for a shed roof, in world degrees (0 = south, 90 = east, 180 = north, 270 = west). */
  fallAngle?: number
  overhang?: number
  surface?: Surface
  /** Optional explicit lower steepness for mansard/gambrel roofs. */
  steep?: number
  kink?: number
}

/** One section of a multi-part building (for Overture building_part, OSM building:part, or LoD2 parts). */
export interface GeoBuildingPart {
  /** Outer footprint ring in local metres [east, north]. */
  footprint: P2[]
  /** Base height above the building's ground level, in metres. Default 0. */
  minHeight?: number
  /** Total height of this part above the building's ground level, in metres. */
  height?: number
  /** Floor count above minHeight. */
  floors?: number
  roof?: GeoRoofSpec
  wallSurface?: Surface
  roofSurface?: Surface
}

/** A shop or other business mapped as a point in local metres [east, north]. */
export interface GeoTenant {
  at: P2
  kind: string
  name?: string
}

/** One real-world building in local plan coordinates (metres, x = east, y = north). */
export interface GeoBuilding {
  id: string
  name?: string
  /** Defaults to name. An address used in place of a name has no lettering. */
  signName?: string | false
  /** Outer footprint ring in local metres [east, north]. */
  footprint: P2[]
  /** Optional interior courtyard holes in local metres [east, north] (from multipolygon inner rings). */
  holes?: P2[][]
  /** Ground elevation above the scene's origin elevation, in metres. Default 0. */
  ground?: number
  /** Total height from ground to roof top, in metres. */
  height?: number
  /** Eaves height from ground to roof underside, in metres. */
  eaves?: number
  /** Above-ground storey count. */
  floors?: number
  /** Inferred from the place by `guessStoreys`, never evidence for other houses. */
  floorsGuessed?: true
  /** Individual building parts, if the source describes them. */
  parts?: GeoBuildingPart[]
  roof?: GeoRoofSpec
  wallSurface?: Surface
  roofSurface?: Surface
  /** Building use or class (e.g. "residential", "commercial", "church", "garage"). */
  use?: string
  /** The shop tag of the whole building, independent of the building class used for roofs. */
  shop?: string
  tenants?: GeoTenant[]
  /** Optional explicit front direction in world degrees (0 = south, 90 = east, 180 = north, 270 = west). */
  frontAngle?: number
}

export type GeoWayKind = 'street' | 'lane' | 'alley' | 'footpath' | 'stairs'

export type GeoWalk = Pavement | true

/** One road, path or stair polyline in local plan coordinates. */
export interface GeoWay {
  surface?: Surface
  walk?: GeoWalk | [GeoWalk | undefined, GeoWalk | undefined]
  kerb?: number
  guessed?: true
  measured?: true
  id?: string
  name: string
  line: P2[]
  is?: GeoWayKind
  /** Carriageway width in metres. */
  wide?: number
  /** Ground elevation per point in metres above the scene's origin elevation. */
  levels?: number[]
}

/** A square, park, green or yard polygon in local plan coordinates. */
export interface GeoOpen {
  id?: string
  name?: string
  outline: P2[]
  is: 'square' | 'green' | 'yard'
}

/** A linear waterway (canal or narrow stream) in local plan coordinates. */
export interface GeoCanal {
  id?: string
  name?: string
  line: P2[]
  wide: number
}

export type GeoPoiKind =
  | 'bus_stop'
  | 'tram_stop'
  | 'train_station'
  | 'subway_entrance'
  | 'ferry_terminal'
  | 'bench'
  | 'fountain'
  | 'mailbox'
  | 'hydrant'
  | 'newsstand'
  | 'traffic_light'
  | 'cafe'
  | 'shop'
  | 'landmark'

/** A point of interest (transit stop, station, fountain, bench, etc.) in local metres [east, north]. */
export interface GeoPoi {
  id: string
  kind: GeoPoiKind
  at: P2
  name?: string
  /** Transit line refs or route numbers (e.g. ["1", "9", "153"]). */
  lines?: string[]
  /** Transit operator or network name (e.g. "KVB", "VRS"). */
  operator?: string
  /** Whether a transit stop has a shelter. */
  shelter?: boolean
  /** Optional facing direction in degrees CCW (0 = front faces south). */
  rotation?: number
}

export type GeoRailwayKind = 'rail' | 'tram' | 'light_rail' | 'subway' | 'monorail' | 'funicular'

/** A railway, tram or light-rail line in local plan coordinates. */
export interface GeoRailway {
  id: string
  kind: GeoRailwayKind
  name?: string
  line: P2[]
  /** Track gauge in millimetres (e.g. 1435). */
  gauge?: number
  /** True when electrified (overhead line or third rail). */
  electrified?: boolean
  /** True when electrified with overhead contact line; false for third-rail or ground-level power. */
  overhead?: boolean
  /** Ground elevation per point in metres above the scene's origin elevation. */
  levels?: number[]
}

/** An explicit individual tree in local plan coordinates (metres, x = east, y = north). */
export interface GeoTree {
  at: P2
  /** Tree height in metres (e.g. from OSM `height`). */
  height?: number
  /** Raw species, genus, or leaf_type tag (e.g. "Quercus", "oak", "needleleaved"). */
  species?: string
}

/** Normalized intermediate scene produced by each importer before emitting formhouse data. */
export interface GeoScene {
  origin: GeoOrigin
  buildings: GeoBuilding[]
  ways: GeoWay[]
  open: GeoOpen[]
  canals?: GeoCanal[]
  /** Points of interest, including public transport stops, stations, fountains and street furniture. */
  pois?: GeoPoi[]
  /** Surface railway, tram and light-rail tracks. */
  railways?: GeoRailway[]
  /** Explicit individual trees (e.g. OSM `natural=tree` nodes). */
  treePoints?: GeoTree[]
  water?: WaterSaid
  trees?: number
  warnings?: string[]
}

/** Common options accepted by every geo importer. */
export interface ImportOptions {
  /** Side length of the scenery square in metres (100 to 400; default 340). */
  size?: number
  /** Override the projection origin in WGS84 degrees. */
  origin?: Partial<GeoOrigin>
  /** Fallback scenery style (default "fachwerk"). */
  style?: string
  /** Ground kind of the scenery. */
  ground?: GroundKind
  /** Climate of the scenery. */
  climate?: Climate
  /** Default storey height in metres when only floor count is known (default 3.0). */
  storeyHeight?: number
  /** Exterior wall thickness in metres (default 0.3). */
  wallThickness?: number
  /** Default wall surface when the source has none (default "plaster:#ece6da"). */
  wallSurface?: Surface
  /** Default roof surface when the source has none (default "terracotta"). */
  roofSurface?: Surface
  /** Usual number of storeys at streets where no source gives a height. See `guessStoreys`. */
  usualStoreys?: number
  /** What roofs usually are in this place, for those no source names (default: what the named ones are). See `guessRoofs`. */
  usualRoof?: 'flat' | 'gable'
  /** Generate heuristic entrance doors and windows on exposed exterior walls (default true). */
  openings?: boolean
  /** Maximum number of houses embedded in scenery.changes (default 300). */
  maxHouses?: number
  /** Frontage hint for the scenery layout. */
  frontage?: 'garden' | 'row'
  /** Optional elevation sampler (east, north) => metres above origin elevation. */
  elevationAt?: (east: number, north: number) => number
  /**
   * When false (default), `buildGeoScenery` skips converting buildings lying wholly outside the
   * scenery square so large 1x1 km LoD2 tiles convert quickly. Set true to include all buildings in `houses`.
   */
  includeOutsideHouses?: boolean
}

/** One converted building, with both its standalone House and its placement in the scenery. */
export interface ImportedHouse {
  id: string
  sourceId: string
  name: string
  at: P2
  /** Degrees counter-clockwise; at 0 the house front faces south. */
  rotation: number
  /** Half width and half depth of the bounding box in local coordinates. */
  half: P2
  /** Ground height above the scenery plain, in metres. */
  height: number
  /** Validated standalone formhouse House. */
  house: House
  /** The plot in scenery.layout.plots, if the building fit inside the scenery bounds. */
  plot?: Plot
}

export interface GeoImportStats {
  sourceBuildings: number
  importedHouses: number
  placedInScenery: number
  skippedBuildings: number
  absorbedBuildings: number
  sourceWays: number
  importedWays: number
  openSpaces: number
  canals: number
  pois: number
  placedThings: number
  railways: number
  placedRails: number
  placedTrees: number
}

export type DropReason = 'no ground' | 'on a bridge' | 'beyond the edge' | 'could not be built' | 'house limit'

/** One per source, in input order. The id is reserved even when no plot could be made. */
export type BuildingOutcome = {
  sourceId: string
  id: string
  touches: boolean
} & (
  | { status: 'placed' }
  | { status: 'absorbed'; hostId: string }
  | { status: 'unplaced'; reason: DropReason; detail?: string; converted: boolean }
)

export interface GeoImportResult {
  buildings: BuildingOutcome[]
  /** Validated formhouse Scenery ready for checkScenery / growScenery. */
  scenery: Scenery
  /** All converted houses (including any that fell outside the scenery plot cap or extended over the edge). */
  houses: ImportedHouse[]
  /** Origin used for projecting coordinates to local metres. */
  origin: GeoOrigin
  /** Non-fatal conversion notes (dropped features, simplified roofs, clamped slopes). */
  warnings: string[]
  stats: GeoImportStats
}

/** Pure HTTP request description returned by query builders so hosts can execute requests with their own client. */
export interface RequestSpec {
  url: string
  method: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
}

export type { Side }

export interface BuildHouseContext {
  index: number
  allFootprints: readonly (readonly P2[])[]
  ways: readonly GeoWay[]
  options: ImportOptions
  /** Explain a rejected outline to the importer without changing the standalone result. */
  onFailure?: (reason: string) => void
}
