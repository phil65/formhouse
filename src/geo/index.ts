/**
 * Real-world 3D geographic importers for formhouse: German Open LoD2 (CityGML & CityJSON),
 * Overture Maps (GeoJSON), and OpenStreetMap Overpass. Pure data and query builders; needs
 * neither three.js, a page, nor network access.
 */

// Shared types and low-level conversion helpers
export type {
  BuildingOutcome,
  DropReason,
  GeoBbox,
  GeoBuilding,
  GeoBuildingPart,
  GeoCanal,
  GeoImportResult,
  GeoImportStats,
  GeoLonLat,
  GeoOpen,
  GeoOrigin,
  GeoPoi,
  GeoPoiKind,
  GeoRailway,
  GeoRailwayKind,
  GeoRoofShape,
  GeoRoofSpec,
  GeoScene,
  GeoTenant,
  GeoTree,
  GeoWalk,
  GeoWay,
  GeoWayKind,
  ImportedHouse,
  ImportOptions,
  RequestSpec,
} from './types.js'
export {
  bboxCenter,
  bboxFromCenter,
  localToWgs84,
  mapRoofShape,
  mapRoofType,
  metresPerDegree,
  normalizeSurface,
  utmToLocal,
  utmToWgs84,
  wgs84ToLocal,
  wgs84ToUtm,
} from './project.js'
export { buildGeoHouse, type BuildHouseContext } from './house.js'
export { guessStreets } from './streets.js'
export { guessStoreys } from './storeys.js'
export { guessRoofs, type UsualRoof } from './roofs.js'
export { buildGeoShell, type BuildShellContext, shellReason, shouldBeShell } from './shell.js'
export { buildGeoScenery } from './scenery.js'
export {
  cropGeoScene,
  type CropGeoSceneOptions,
  diffGeoScenes,
  type GeoMergeConflict,
  type GeoMergeConflictKind,
  importSingleHouse,
  mergeGeoScenes,
  type MergeGeoScenesOptions,
  reprojectGeoScene,
  type SingleHouseImportOptions,
} from './compose.js'
export {
  type DecodedTerrariumTile,
  decodeTerrariumPixel,
  lonLatToTileFraction,
  TERRARIUM_URL_TEMPLATE,
  terrariumSampler,
  type TerrariumSamplerOptions,
  type TerrariumSamplerResult,
  type TerrariumTileOptions,
  terrariumTilesFor,
  type TerrariumTileSpec,
  tileBbox,
} from './terrarium.js'

// German Open LoD2 (CityGML 1.0/2.0 & CityJSON 1.x/2.0)
export {
  ADV_BUILDING_FUNCTIONS,
  ADV_ROOF_TYPES,
  analyzeRoofSurfaces,
  type CityJsonDocument,
  type CityJsonGeometry,
  type CityJsonObject,
  type CityJsonSemantics,
  type CityJsonSemanticSurface,
  type CityJsonTransform,
  importLod2,
  LOD2_SOURCES,
  type Lod2ImportOptions,
  type Lod2SourceInfo,
  type Lod2State,
  lod2TileFor,
  type Lod2TileIndex,
  type Lod2TileInfo,
  mapAdvFunction,
  parseCityGml,
  parseCityJson,
  parseLod2,
  type RoofAnalysis,
  type RoofPlaneInfo,
} from './lod2.js'

// Overture Maps (buildings, transportation, base)
export {
  importOverture,
  OVERTURE_DEFAULT_RELEASE,
  OVERTURE_THEMES,
  overtureCliCommands,
  overtureDuckDbSql,
  type OvertureFeature,
  type OvertureFeatureCollection,
  type OvertureFeatureSource,
  type OvertureGeometry,
  type OvertureImportOptions,
  type OvertureInput,
  type OvertureLevelRule,
  type OvertureNames,
  type OvertureProperties,
  type OvertureQueryOptions,
  type OvertureRoadFlag,
  type OvertureThemeBundle,
  type OvertureThemeType,
  parseOverture,
} from './overture.js'

// OpenStreetMap Overpass
export {
  importOverpass,
  OVERPASS_DEFAULT_ENDPOINT,
  type OverpassCoord,
  type OverpassElement,
  type OverpassImportOptions,
  type OverpassNode,
  overpassQuery,
  type OverpassQueryOptions,
  type OverpassRelation,
  type OverpassRelationMember,
  overpassRequest,
  type OverpassResponse,
  type OverpassWay,
  parseOsmDirection,
  parseOsmLength,
  parseOverpass,
} from './overpass.js'
