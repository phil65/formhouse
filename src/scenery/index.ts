/** A whole village from a small file, as plain data. Needs neither three.js nor a page. */
export { LAYOUTS, freezeLayout } from './layouts/index.js'
export type { Canal, PlacedThing, PlacedTree, RailTrack, Streets, Drawn, LayoutSaid } from './layouts/types.js'
export { blocksIn } from './layouts/network.js'
export { plotsBeside, type BesideOptions } from './layouts/plots.js'
export { checkScenery } from './check.js'
export { describeScenery } from './describe.js'
export {
  type PlaceKind,
  type PlaceNode,
  type SceneryKind,
  type SceneryTopology,
  sceneryTopology,
  type WaterSummary,
  type WayEdge,
  type WaySummary,
} from './topology.js'
export { sceneryDigest, type SceneryDigestOptions, sceneryMarkdown, type SceneryMarkdownOptions } from './digest.js'
export { sceneryMermaid, type SceneryMermaidOptions } from './mermaid.js'
export { sceneryCanvas, sceneryCanvasData, type SceneryCanvasOptions } from './canvas.js'
export { SCENERY_SCHEMA, STYLED_HOUSE_SCHEMA, STYLES } from './fields.js'
export { freezeScenery } from './freeze.js'
export { checkStyledHouse, growHouse, type HouseGrowth, houseProgramOptions, isStyledHouse } from './house.js'
export { isHouseProgram } from './grow.js'
export { growInsides, type InsideOptions } from './insides/grow.js'
export {
  checkLayout,
  drawPlan,
  growPlan,
  type PlanAssignment,
  type PlanDoor,
  type PlanFloor,
  type PlanGrowth,
  type PlanLayout,
  planLayout,
  type PlanOptions,
  type PlanRoom,
  planRooms,
  type PlanScore,
  type PlanSpace,
  type PlanWishes,
  scorePlan,
} from './plans/index.js'
// A trial: one storey of a school. Its wishes change with a second storey and a second kind of building.
export { growCorridors, type CorridorWishes, type CorridorGrowth } from './corridors/index.js'
export { heightAt } from './ground.js'
export { measureLayout, measureLine, type Measures } from './measure.js'
export { type GrowthStep, growthOrder } from './order.js'
export type { BuildStep } from '../house/order.js'
export { CLIMATES, type Climate } from './climate.js'
export {
  SPECIES,
  type Species,
  type SpeciesMix,
  type Brush,
  BRUSHES,
  HABITS,
  type Growth as TreeGrowth,
} from './species.js'
export type { Foliage, TreesSaid } from './foliage.js'
export { type Horizon, HORIZONS } from './horizon.js'
export { GROUND_KINDS, type GroundKind, groundSurfaces } from './kinds.js'
export {
  type GrowOptions,
  type Growth,
  growScenery,
  houseOf,
  lookOptions,
  plotAt,
  SceneryMemory,
  styleOptions,
  styleText,
} from './grow.js'
export {
  type Decide,
  type PlaceAnswer,
  type PlaceAsset,
  placeFrom,
  type PlaceFrom,
  type PlaceOptions,
} from './sentence/index.js'
export { homeFrom, type HomeFrom } from './sentence/home.js'
export { roomFrom, type RoomFrom } from './sentence/room.js'
export type { ChoiceQuestion, NoulQuestion, PlaceQuestion } from './sentence/asked.js'
export {
  assetOf,
  type CheckResult,
  DEFAULT_DIAGNOSE_SAMPLES,
  DEFAULT_MIN_DROP,
  describeRoomGeometry,
  type DiagnoseOptions,
  type Diagnosis,
  diagnoseWithDecide,
  type MutationCandidate,
  type RepairAttempt,
  repairLoop,
  type RepairLoopOptions,
  type RepairResult,
  repairRoom,
  type RepairRoomOptions,
  repairScenery,
  type RepairSceneryOptions,
  type RepairStep,
  ROOM_DEFECTS,
  type RoomDefect,
  SCENERY_DEFECTS,
  type SceneryDefect,
} from './repair/index.js'
export { STOCK } from './stock.js'
export { findInStock, type Meta, type StockItem, type StockWish } from '../meta.js'
export type { Dice } from '../sandbox/dice.js'
export type { Option as StyleOption, Options as StyleOptions, OptionsOf, OptionsSchema } from '../sandbox/options.js'
export { type StyleProblem, styleLines } from './reasons.js'
export { depthAt, standAt } from './stand.js'
export type { WaterSaid, WaterWords } from './water/words.js'
export type { OutsideWords } from './outside/words.js'
export type {
  Block,
  City,
  Deck,
  Field,
  Garden,
  Ground,
  Grown,
  GrownHouse,
  Outside,
  OutsideThing,
  Plot,
  PlotChange,
  Scenery,
  StyledHouse,
  Tree,
  Water,
  WaterKind,
  Waters,
  Way,
  Wishes,
} from './schema.js'
export type { Edge, Heard, Refusal, Room, StylePlot, StyleRoom } from './style.js'
