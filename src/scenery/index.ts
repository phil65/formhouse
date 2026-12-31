/** A whole village from a small file, as plain data. Needs neither three.js nor a page. */
export { LAYOUTS, freezeLayout } from './layouts/index.js'
export type { Canal, Streets, Drawn, LayoutSaid } from './layouts/types.js'
export { blocksIn } from './layouts/network.js'
export { plotsBeside, type BesideOptions } from './layouts/plots.js'
export { checkScenery } from './check.js'
export { describeScenery } from './describe.js'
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
  type BoxAnswer,
  type ChoiceAnswer,
  type Decide,
  type DecisionAnswer,
  type DecisionAsset,
  type DecisionDistribution,
  type EstimateAnswer,
  type ExtractAnswer,
  type ForecastAnswer,
  type MultiChoiceAnswer,
  type MultiExtractAnswer,
  type NoulAnswer,
  type PlaceAnswer,
  type PlaceAsset,
  placeFrom,
  type PlaceFrom,
  type PlaceOptions,
  type RawBox,
  type RefusalAnswer,
  type ScoreAnswer,
  type ValueAnswerBase,
} from './sentence/index.js'
export { homeFrom, type HomeFrom } from './sentence/home.js'
export { roomFrom, type RoomFrom } from './sentence/room.js'
export type {
  BoxQuestion,
  ChoiceQuestion,
  DecisionQuestion,
  DecisionText,
  EstimateQuestion,
  EstimateSettings,
  ExtractNumberQuestion,
  ExtractQuestion,
  ForecastQuestion,
  ForecastSettings,
  JudgmentQuestion,
  MultiChoiceQuestion,
  MultiExtractNumberQuestion,
  MultiExtractQuestion,
  NoulQuestion,
  NumberSettings,
  PlaceQuestion,
  PredicateQuestion,
  ScoreQuestion,
  ValueQuestion,
  ValueSettings,
} from './sentence/asked.js'
export {
  boxMetrics,
  classify,
  type ClassifyOptions,
  type ClassifyResult,
  estimate,
  type EstimateOptions,
  type EstimateResult,
  extract,
  type ExtractedValueOf,
  extractMany,
  type ExtractManyOptions,
  type ExtractManyResult,
  type ExtractNumberType,
  type ExtractOptions,
  type ExtractQuestionOf,
  type ExtractResult,
  type ExtractSettingsOf,
  type ExtractTextType,
  type ExtractType,
  forecast,
  type ForecastOptions,
  type ForecastResult,
  locate,
  type LocatedBox,
  type LocateOptions,
  type LocateResult,
  multiClassify,
  type MultiClassifyOptions,
  type MultiClassifyResult,
  type MultiExtractedValueOf,
  type MultiExtractQuestionOf,
  type MultiExtractType,
  rate,
  type RateOptions,
  type RateResult,
} from './bricks/index.js'
export {
  type CompiledPlanPriors,
  type CompiledUsePriors,
  compilePlanPriors,
  type CompilePriorsOptions,
  compileUsePriors,
  type ContextUsePrior,
  isUsePriors,
  ORIENTATION_SIDES,
  type OrientationSide,
  type PlanPriors,
  planPriorsQuestions,
  PLOT_CONTEXTS,
  type PlotContext,
  plotContext,
  type RoomAdjacencyPrior,
  type RoomLightPrior,
  type UsePriors,
  usePriorsQuestions,
} from './priors/index.js'
export {
  type CheckResult,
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
export { USE_NAMES, type UseName, USES, usesAt, type UsesSaid } from './uses.js'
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
