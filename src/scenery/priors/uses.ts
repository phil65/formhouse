/**
 * Pattern 2 (Compiled Priors) for spatial building uses: ask a decision model once for a location-conditioned probability
 * matrix over `USES`, then run pure deterministic code across any number of plots with zero further model calls.
 */
import type { Weights } from '../../house/schema.js'
import { Answers, type Decide, type PlaceOptions } from '../sentence/answers.js'
import { type ChoiceQuestion, noul, type PlaceQuestion } from '../sentence/asked.js'
import {
  type ContextUsePrior,
  isUse,
  isUsePriors,
  PLOT_CONTEXTS,
  type PlotContext,
  plotContext,
  USE_NAMES,
  type UseName,
  type UsePriors,
  USES,
} from '../uses.js'

export { type ContextUsePrior, isUsePriors, PLOT_CONTEXTS, type PlotContext, plotContext, type UsePriors }

export interface CompilePriorsOptions {
  /** Stops the request before or during the `decide` call. */
  signal?: PlaceOptions['signal']
}

export interface CompiledUsePriors {
  /** Plain JSON spatial-use priors for `scenery.uses` and `usesAt`. */
  priors: UsePriors
  /** Of 100 how well each choice option fit, best first, by question key. */
  weights: Record<string, Weights>
  /** Question keys the model refused or left unanswered. */
  missing: string[]
}

const CONTEXT_ABOUT: Record<PlotContext, string> = {
  square: 'a plot facing the central square',
  water: 'a waterfront plot beside a river, canal, lake, or sea',
  corner: 'a corner plot where two streets meet',
  main: 'a plot along a busy central main street',
  lane: 'a plot along a quieter side lane',
  edge: 'a plot near the quiet outer edge of the settlement',
}

const USE_CRITERIA: Record<UseName, string> = Object.fromEntries(
  USE_NAMES.map((name) => [name, USES[name].name]),
) as Record<UseName, string>

const useChoice = (where: string): ChoiceQuestion => ({
  type: 'choice',
  instructions: `In this place, on ${where}, which shop, cafe, or trade fits best?`,
  criteria: USE_CRITERIA,
})

/** One batched set of questions (13 total) to compile spatial-use priors for every site context. */
export function usePriorsQuestions(): Record<string, PlaceQuestion> {
  const questions: Record<string, PlaceQuestion> = {
    use_fallback: useChoice('a typical commercial plot anywhere in the settlement'),
  }
  for (const ctx of PLOT_CONTEXTS) {
    const about = CONTEXT_ABOUT[ctx]
    questions[`busy_${ctx}`] = noul(
      `In this place, ${about} is likely to have a shop, cafe, or trade rather than only homes.`,
    )
    questions[`use_${ctx}`] = useChoice(about)
  }
  return questions
}

/** Turn raw choice weights into clean positive integer use weights, keeping at least the top answer when present. */
function useWeightsFrom(answers: Answers, key: string): Partial<Record<UseName, number>> | undefined {
  const raw = answers.weights(key)
  const kept: Partial<Record<UseName, number>> = {}
  for (const [name, weight] of Object.entries(raw)) {
    if (isUse(name) && weight > 0) kept[name] = weight
  }
  if (Object.keys(kept).length) return kept
  const best = answers.first(key)
  if (best && isUse(best[0])) return { [best[0]]: Math.max(1, Math.round(best[1] * 100)) }
  return undefined
}

const roundRate = (value: number) => Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000

/**
 * Compile a location-conditioned building-use prior matrix from a brief in ONE batched `decide` request.
 * The returned `priors` are plain JSON data that go straight into `scenery.uses` and evaluate deterministically with zero model calls.
 */
export async function compileUsePriors(
  brief: string,
  decide: Decide,
  options: CompilePriorsOptions = {},
): Promise<CompiledUsePriors> {
  const answers = new Answers(brief, decide, { signal: options.signal }, 'use priors', '1890s alpine spa town')
  const questions = usePriorsQuestions()
  await answers.ask(questions)

  const fallback = useWeightsFrom(answers, 'use_fallback')
  const contexts: UsePriors['contexts'] = {}
  for (const ctx of PLOT_CONTEXTS) {
    const busy = answers.noul(`busy_${ctx}`)
    const uses = useWeightsFrom(answers, `use_${ctx}`)
    if (busy !== undefined || uses !== undefined) {
      contexts[ctx] = {
        ...(busy !== undefined && { busy: roundRate(busy) }),
        uses: uses ?? fallback ?? {},
      }
    }
  }
  const priors: UsePriors = {
    contexts,
    ...(fallback && { fallback }),
  }
  return { priors, weights: answers.all(), missing: answers.missing }
}
