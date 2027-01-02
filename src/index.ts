/** Houses as data: the format, its checks, and everything that works on it. Needs neither three.js nor a page. */

// The format
export * from './house/schema.js'
export { surfaceWarnings, validateHouse } from './house/validate.js'
export { type JsonSchema, MAX_POWER } from './house/shapes.js'
export { checkHouse, type CheckOptions } from './house/check.js'
export {
  MODEL_PROBLEMS,
  ModelError,
  type ModelProblem,
  type ModelProblemKind,
  type Problem,
  type Warning,
  WARNING_KINDS,
  type WarningKind,
  warningLines,
} from './house/problem.js'
export { houseSchema } from './house/json-schema.js'
export { FORMAT } from './house/format.js'
export { ATTIC, blankFlat, blankHouse } from './house/blank.js'
export { type Box, CATALOG, type CatalogEntry, objectSize, partBoxes, partSize, partsSize } from './house/catalog.js'
export { liftOf, readStands, type Rest, restNamed, restsOf, topOf } from './house/rests.js'
export { expanded } from './house/expand.js'
export {
  CSS_COLORS,
  cssColor,
  FINISHES,
  isPlainColor,
  MATERIAL_NAMES,
  splitSurface,
  type SurfaceInfo,
  TEXTURES,
} from './house/surface.js'

// Changing a house, and keeping it with its steps to undo
export {
  applyOps,
  brief,
  EditError,
  type EditOptions,
  type EditResult,
  type FindPiece,
  type Op,
  slug,
} from './house/edit.js'
export { type MovedWall, type MoveOptions, moveWall } from './house/move-wall.js'
export {
  addRoom,
  type Division,
  type DoorWish,
  joinRooms,
  type NewRoom,
  type RoomChange,
  splitRoom,
} from './house/room-ops.js'
export { addStorey, type NewStorey } from './house/storey.js'
export { growPlan, type PlanWishes, type PlanGrowth } from './scenery/plans/index.js'
export { outlineAround } from './house/walls.js'
export { closest, entries, find, type Found, type Kind } from './house/find.js'
export { HouseStore, type StoreOptions } from './house/store.js'
export { forgiving, freeName, type Keep, readObject } from './house/keep.js'
export {
  packHouse,
  type Parcel,
  PARCEL_EXTENSION,
  ParcelError,
  type ParcelProblem,
  unpackHouse,
  withoutUnused,
  withPictures,
} from './house/parcel.js'

// Rooms, walls and where things stand
export {
  area,
  bounds,
  clearArea,
  clearOutline,
  clearSize,
  type Corner,
  DIRECTION_VECTOR,
  floorElevation,
  groundsOf,
  groundFloor,
  houseBounds,
  middleIn,
  openingPoint,
  pointInPolygon,
  roomAt,
  SIDE_VECTOR,
  sideOf,
  wallDirection,
  wallLength,
  wallPoint,
} from './house/plan.js'
export { buildingRect, buildingTop, isUpstairs } from './house/building.js'
export {
  footprint,
  frontOf,
  middleOf,
  type Place,
  type Placeable,
  PlaceError,
  type Placement,
  type Places,
  placementWarnings,
  resolvePlace,
  restsOn,
  roomArea,
  slide,
  stairOpenings,
  standsOn,
} from './house/place.js'
export { canTurn, moveOps, removeOps, settledAngle, turnedTo, turnOps } from './house/move.js'
export { align, canStandOn, drag, type Guide, onTop, type Spot } from './house/snap.js'
export { atWalls, distance, straight } from './house/measure.js'
export { type Climb, climbOf } from './house/climb.js'
export {
  canMirror,
  type Flight,
  flightOf,
  isStairs,
  madeSize,
  riseOf,
  stairsGround,
  stairsToNowhere,
  turnOf,
  upStairs,
  wayUp,
} from './house/stairs.js'
export { roofHeight } from './house/roof.js'
export {
  type Areas,
  type Inside,
  type OpeningCount,
  type PieceCount,
  type Quantities,
  quantities,
  type RoomQuantities,
} from './house/quantities.js'
export { emptySpot, freeFloor, roomThrough, roomWindows } from './house/room-free.js'
export { type Mass, massOf } from './house/mass.js'
export { DENSITY } from './house/material.js'
export { dropAt, inFrontOf, standFor, standIn, standNear, startAt, step, type Walker } from './house/walk.js'
export { findWay, type NoWay, type Way, type WayEnd } from './house/route.js'
export { jointsOf } from './house/joints.js'
export { onOpenDoor, switched, switchOps } from './house/switch.js'
export { opensTo, type Reach } from './house/swing.js'
export { darkness, sunAt, timeOf } from './house/sun.js'
export { describeMark, describePatternMark, describePieceMark, type MarkedSpot, type PieceSpot } from './house/mark.js'

// Names, plans and colors
export { ENGLISH, type Words } from './house/words.js'
export { groupOf, GROUPS, names, type TypeGroup, typeName } from './house/names.js'
export { planSheet, type PlanSheet } from './house/floorplan.js'
export {
  type CircuitSummary,
  type CompassZone,
  type FloorSummary,
  type HouseTopology,
  houseTopology,
  type QuantitiesSummary,
  type RoofSummary,
  type RoomLink,
  type RoomLinkKind,
  type RoomSummary,
  type StairLink,
  type SystemsSummary,
  type TopologyOptions,
  type TypeCount,
} from './house/topology.js'
export { houseDigest, type HouseDigestOptions, houseMarkdown, type HouseMarkdownOptions } from './house/digest.js'
export { houseMermaid, type HouseMermaidOptions } from './house/mermaid.js'
export { houseCanvas, houseCanvasData, type HouseCanvasOptions } from './house/canvas.js'
export type {
  CanvasColor,
  CanvasDocument,
  CanvasEdge,
  CanvasGroupNode,
  CanvasNode,
  CanvasSide,
  CanvasTextNode,
} from './house/text-utils.js'
export {
  type Family,
  materialOf,
  MATERIALS,
  paintOps,
  recolored,
  type Slot,
  slotsOf,
  valueOf,
  withColor,
  withMaterial,
} from './house/colors.js'
export {
  bringOwn,
  bringPatterns,
  type ColorGroup,
  colorKey,
  elementColor,
  elementName,
  isPattern,
  ownOf,
  patternImage,
  patternsOf,
  recolor,
  recolorElement,
  svgColors,
  svgOf,
  svgProblem,
} from './house/pattern.js'
export {
  type MyPattern,
  MyPatterns,
  type MyPatternsOptions,
  onPatternBench,
  patternBench,
  withPattern,
} from './house/patterns.js'

// Files the house names, and plans to draw over
export {
  type FileContent,
  type FileKind,
  fileProblems,
  type Files,
  filesOf,
  type FileUse,
  type NamedFile,
  readFiles,
} from './house/files.js'
export { isModel, type ModelFacts, readModel } from './house/model.js'
export { type Fit, fitUnderlay, underlaySize } from './house/underlay.js'

// Pieces in files of their own
export type { FilledHouse, FindProp, NamedProp, Prop, PropFault, Props, WrittenHouse } from './house/props.js'
export {
  checkPattern,
  type PatternCheck,
  patternOptions,
  checkProp,
  checkRoom,
  checkSuite,
  fillModels,
  fillProps,
  freezeHouse,
  type PlacedSuite,
  placeSuite,
  type PropCheck,
  type PropCheckOptions,
  propOptions,
  type PropsOptions,
  type ReadProp,
  type RoomCheck,
  type RoomCheckOptions,
  roomOptions,
  settleRooms,
  type SuiteCheck,
  type SuiteCheckOptions,
  type SuiteInfo,
  suiteInfo,
  suiteOptions,
  type SuiteRequest,
} from './props/fill.js'
export { BuildError, thingsOfBuild } from './house/builds.js'
export { type BuildFields, type BuildResult, type BuildWork, changesByHand, rebuild } from './props/rebuild.js'
export { resizeObject } from './props/resize.js'
export { restyleObject } from './props/restyle.js'
export { editWithProps, type PropEditOptions } from './props/edit.js'
export type { Furnished } from './house/rooms.js'
export {
  STANDARD_PATTERNS,
  standardPattern,
  standardPatterns,
  STANDARD_PIECES,
  STANDARD_ROOMS,
  STANDARD_SUITES,
  type StandardPiece,
  standardPiece,
  standardPieces,
  standardRoom,
  standardRooms,
  standardSuite,
  standardSuites,
} from './props/standard.js'
export { findInStock, type Level, type Meta, ROLES, rolesOf, type StockItem, type StockWish, TAGS } from './meta.js'
export { stockItem } from './meta-file.js'
export type { Option, Options, OptionsSchema } from './sandbox/options.js'
export type { OptionsOf, OptionValues } from 'madmanscript/options'
export { type PropText, propText } from './props/text.js'

// Pieces of one's own, as parts
export {
  Furniture,
  isOutdoor,
  type Piece,
  pieceOf,
  placeInSight,
  type Sight,
  spotAt,
  type Template,
  thingOf,
} from './house/furniture.js'
export {
  bench,
  designProblems,
  forBench,
  forWorkshop,
  layOnBench,
  named,
  onBench,
  PIECE,
  rebuilt,
} from './house/workshop.js'

// Cables, pipes and circuits
export {
  anchorOf,
  besideIt,
  extend,
  fromCorner,
  hang,
  isOutlet,
  isPlug,
  levelOf,
  lineLength,
  type Measures,
  measuresAt,
  movePiece,
  nearestOn,
  onFloor,
  OUTLETS,
  route,
  type RouteOptions,
  routeStops,
  settleSpot,
  spotOn,
  tidyPath,
  type WallSpot,
} from './house/lines.js'
export {
  byRoom,
  capacity,
  type CircuitGroup,
  CORD,
  type Device,
  isBad,
  largestFuse,
  longest,
  mainOf,
  type Power,
  powerOf,
  roomOf,
  type Trouble,
  usualFuse,
  wattsOf,
  wireFor,
} from './house/power.js'

// Ways through the house
export {
  asideIn,
  checkMotion,
  type Finding,
  floorAt,
  floorsOf,
  heldSize,
  legsOf,
  lengthOf,
  type Motion,
  type Placed,
  placed,
  type Pose,
  poseAt,
  restingPose,
  shapeOf,
  type Station,
  stationTimes,
  type Track,
  wordsAt,
} from './house/motion.js'

// The order in which it would be built, for whoever shows it rising
export { type BuildStep, buildOrder, HOUSE_WORK, type HouseStep, partOrder } from './house/order.js'

// Films of the house
export { CURVES, type Film, fits, keyTimes, type Rehearsal, rehearse } from './house/film.js'
export { checkFilm, inTheWay, type Remark } from './house/film-check.js'
export { type CameraSample, checkWay, type Meanwhile } from './house/way-check.js'
