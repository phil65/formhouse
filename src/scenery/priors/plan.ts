/**
 * Pattern 2 (Compiled Priors) for floor-plan scoring: ask a decision model once about a household or lifestyle brief to
 * synthesize plain-data adjacency, orientation, and size-emphasis priors, then feed them into `scorePlan` / `growPlan`
 * as pure additive deterministic weight terms.
 */
import type { Weights } from '../../house/schema.js'
import type { KindName } from '../homes/kinds.js'
import {
  ORIENTATION_SIDES,
  type OrientationSide,
  type PlanPriors,
  type RoomAdjacencyPrior,
  type RoomLightPrior,
} from '../plans/wishes.js'
import { Answers, type Decide } from '../sentence/answers.js'
import type { ChoiceQuestion, PlaceQuestion } from '../sentence/asked.js'
import type { CompilePriorsOptions } from './uses.js'

export { ORIENTATION_SIDES, type OrientationSide, type PlanPriors, type RoomAdjacencyPrior, type RoomLightPrior }

export interface CompiledPlanPriors {
  /** Plain JSON floor-plan priors for `growPlan({ ...wishes, priors })` and `scorePlan(..., { ...options, priors })`. */
  priors: PlanPriors
  /** Of 100 how well each choice option fit, best first, by question key. */
  weights: Record<string, Weights>
  /** Question keys the model refused or left unanswered. */
  missing: string[]
}

const ADJACENCY_PAIRS: readonly [key: string, pair: [KindName, KindName], label: string][] = [
  ['kitchen_living', ['kitchen', 'living'], 'kitchen and living room'],
  ['kitchen_dining', ['kitchen', 'dining'], 'kitchen and dining room'],
  ['living_dining', ['living', 'dining'], 'living room and dining room'],
  ['study_living', ['study', 'living'], 'study and living room'],
  ['study_bedroom', ['study', 'bedroom'], 'study and main bedroom'],
  ['bedroom_living', ['bedroom', 'living'], 'main bedroom and living room'],
  ['bedroom_bath', ['bedroom', 'bath'], 'main bedroom and bathroom'],
  ['children_bedroom', ['children', 'bedroom'], "children's room and main bedroom"],
]

const FOCUS_KINDS: readonly [kind: KindName, label: string][] = [
  ['living', 'living room'],
  ['kitchen', 'kitchen'],
  ['dining', 'dining room'],
  ['study', 'study or work room'],
  ['bedroom', 'main bedroom'],
]

const ADJACENCY_CRITERIA = {
  near: 'should touch or open directly into each other',
  neutral: 'no strong preference either way',
  away: 'should be kept apart for noise, privacy, or smells',
} as const

const ORIENTATION_CRITERIA = {
  garden: 'facing the quiet garden or rear side',
  sun: 'getting the most direct sunlight',
  street: 'facing the street or front entrance',
  any: 'no special orientation priority',
} as const

const SIZE_CRITERIA = {
  generous: 'deserves extra space and prominence for this household',
  usual: 'standard size is fine',
  compact: 'can stay compact to give space to other rooms',
} as const

/** Thresholds below which a weak preference is left out so priors stay clean and focused. */
const MIN_DELTA = 0.15
const MIN_ORIENT = 0.35

/** One batched set of questions (18 total) to compile household floor-plan priors. */
export function planPriorsQuestions(): Record<string, PlaceQuestion> {
  const questions: Record<string, PlaceQuestion> = {}
  for (const [key, , label] of ADJACENCY_PAIRS) {
    questions[`adj_${key}`] = {
      type: 'choice',
      instructions: `For this household, how should the ${label} be positioned relative to each other?`,
      criteria: ADJACENCY_CRITERIA,
    } satisfies ChoiceQuestion
  }
  for (const [kind, label] of FOCUS_KINDS) {
    questions[`orient_${kind}`] = {
      type: 'choice',
      instructions: `For this household, what window orientation matters most for the ${label}?`,
      criteria: ORIENTATION_CRITERIA,
    } satisfies ChoiceQuestion
    questions[`size_${kind}`] = {
      type: 'choice',
      instructions: `For this household, how much floor area should the ${label} be given compared to usual?`,
      criteria: SIZE_CRITERIA,
    } satisfies ChoiceQuestion
  }
  return questions
}

/** Read a choice option's probability (0..1) from `Answers.weights` (0..100). */
const probOf = (weights: Weights, option: string): number => (weights[option] ?? 0) / 100

/**
 * Compile floor-plan adjacency, daylight/orientation, and size-emphasis priors from a household brief in ONE batched
 * `decide` request. The returned `priors` are plain JSON data usable with `growPlan`, `planLayout`, and `scorePlan`.
 */
export async function compilePlanPriors(
  brief: string,
  decide: Decide,
  options: CompilePriorsOptions = {},
): Promise<CompiledPlanPriors> {
  const answers = new Answers(
    brief,
    decide,
    { signal: options.signal },
    'plan priors',
    'musician couple who cook and host dinners',
  )
  const questions = planPriorsQuestions()
  await answers.ask(questions)

  const adjacency: RoomAdjacencyPrior[] = []
  for (const [key, pair] of ADJACENCY_PAIRS) {
    const w = answers.weights(`adj_${key}`)
    if (!Object.keys(w).length) continue
    const delta = probOf(w, 'near') - probOf(w, 'away')
    if (Math.abs(delta) >= MIN_DELTA) {
      adjacency.push({ pair: [pair[0], pair[1]], weight: Math.round(delta * 100) })
    }
  }

  const orientation: RoomLightPrior[] = []
  const sizeEmphasis: Partial<Record<KindName, number>> = {}
  for (const [kind] of FOCUS_KINDS) {
    const ow = answers.weights(`orient_${kind}`)
    for (const side of ORIENTATION_SIDES) {
      const share = probOf(ow, side)
      if (share >= MIN_ORIENT) orientation.push({ kind, side, weight: Math.round(share * 100) })
    }
    const sw = answers.weights(`size_${kind}`)
    if (Object.keys(sw).length) {
      const delta = probOf(sw, 'generous') - probOf(sw, 'compact')
      if (Math.abs(delta) >= MIN_DELTA) {
        sizeEmphasis[kind] = Math.round((1 + delta * 0.25) * 100) / 100
      }
    }
  }

  const priors: PlanPriors = {
    ...(adjacency.length && { adjacency }),
    ...(orientation.length && { orientation }),
    ...(Object.keys(sizeEmphasis).length && { sizeEmphasis }),
  }
  return { priors, weights: answers.all(), missing: answers.missing }
}
