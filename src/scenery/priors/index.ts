/** Compiled Priors (Pattern 2): ask once with `decide`, then evaluate deterministically with zero model calls. */
export {
  type CompiledUsePriors,
  type CompilePriorsOptions,
  compileUsePriors,
  type ContextUsePrior,
  isUsePriors,
  PLOT_CONTEXTS,
  type PlotContext,
  plotContext,
  type UsePriors,
  usePriorsQuestions,
} from './uses.js'
export {
  type CompiledPlanPriors,
  compilePlanPriors,
  ORIENTATION_SIDES,
  type OrientationSide,
  type PlanPriors,
  planPriorsQuestions,
  type RoomAdjacencyPrior,
  type RoomLightPrior,
} from './plan.js'
