/**
 * A place of a sentence: a decision model says how well each choice fits, and that is how often it is there. Who asks the
 * model is the caller: nothing here knows a network. See docs/weights.md.
 */
import type { Look, Weights } from '../../house/schema.js'
import { checkScenery } from '../check.js'
import type { Climate } from '../climate.js'
import type { TreesSaid } from '../foliage.js'
import type { Horizon } from '../horizon.js'
import type { GroundKind } from '../kinds.js'
import type { Scenery } from '../schema.js'
import { SHIPPED } from '../styles/index.js'
import type { WaterKind } from '../water/words.js'
import { Answers, type Decide, type PlaceOptions, SURE, under, valuesOf } from './answers.js'
import type { PlaceQuestion } from './asked.js'
import { type Laid, LAID, placeQuestions, styleQuestions } from './questions.js'

export type {
  BoxAnswer,
  ChoiceAnswer,
  Decide,
  DecisionAnswer,
  DecisionAsset,
  DecisionDistribution,
  EstimateAnswer,
  ExtractAnswer,
  ForecastAnswer,
  MultiChoiceAnswer,
  MultiExtractAnswer,
  NoulAnswer,
  PlaceAnswer,
  PlaceAsset,
  PlaceOptions,
  RawBox,
  RefusalAnswer,
  ScoreAnswer,
  ValueAnswerBase,
} from './answers.js'

export interface PlaceFrom {
  /** For `growScenery`, with the look in it. */
  scenery: Scenery & { look: Look }
  /** The look by itself, for a file of its own: `{ ...scenery, look: 'town.look.json' }`. */
  look: Look
  /** Of 100 how well each option fits, the best first, by question: `style`, `layout`, `landmark`, `ground` and so on. */
  weights: Record<string, Weights>
  /** Questions without an answer one can use. There the place has what is usual for its style. */
  missing: string[]
}

/** What is only said where it is known: a field without an answer is left to the style and the ground. */
function outsideOf(answers: Answers): NonNullable<Exclude<Scenery['outside'], 'none'>> {
  const [stalls, lamps, fields] = [
    answers.noul('outside_stalls'),
    answers.isSo('outside_lamps'),
    answers.isSo('outside_fields'),
  ]
  return {
    // Without cars there is nothing of what a street of today has.
    ...(answers.isSo('outside_cars') === false && { cars: 0, signals: false, pavements: false }),
    ...(stalls !== undefined && { stalls: Math.round(stalls * 4) }),
    ...(lamps !== undefined && { lamps }),
    ...(fields !== undefined && { fields }),
  }
}

/** The style has a default of its own: only what the sentence really says. */
function optionsOf(answers: Answers, style: string, questions: Record<string, PlaceQuestion>): Record<string, string> {
  return Object.fromEntries(
    under(questions, 'option_').flatMap(([name, key]) => {
      const [word, probability] = answers.first(key) ?? ['', 0]
      const isUsual = SHIPPED[style]!.options[name]!.default === word
      return probability >= SURE && !isUsual ? [[name, word]] : []
    }),
  )
}

/**
 * Not every layout has room for a lake, nor every village for so many houses beside the sea or a landmark: rather less of it
 * than no place. The sentence says nothing of how many houses there are, so these go first.
 */
function fit(scenery: Scenery): void {
  while (true) {
    const problems = checkScenery(scenery)
    const wrong =
      problems.find(({ severity }) => severity === 'error') ?? problems.find(({ path }) => path[0] === 'landmark')
    if (!wrong) return
    const { village, water } = scenery
    const [field] = wrong.path
    if (field === 'water' && water !== 'none') scenery.water = 'none'
    else if ((field === 'village' || field === 'landmark') && village && village.houses > 20) village.houses -= 5
    else if (field === 'landmark') delete scenery.landmark
    else throw new Error(`what came of the sentence is no scenery: ${wrong.message}`)
  }
}

/**
 * A scenery and its look from a sentence, as data to grow, to change or to write into files. It asks some 40 questions in one
 * request and in a second one what only the chosen style has to set. Of what isn't answered the place has what is usual, and
 * `missing` names it; water that the layout has no room for is left out, and so are houses and a landmark. Without a style it rejects, as it does with whatever
 * `decide` or `signal` rejects with.
 */
export async function placeFrom(sentence: string, decide: Decide, how: PlaceOptions = {}): Promise<PlaceFrom> {
  const answers = new Answers(sentence, decide, how, 'place', 'A quiet mountain village with an inn')
  const questions = placeQuestions()
  await answers.ask(questions)
  const style = answers.needed('style', 'what the houses look like')
  const settings = styleQuestions(style)
  await answers.ask(settings)

  const look: Look = { values: valuesOf(answers, questions) }
  const options = optionsOf(answers, style, settings)
  // The plainest of them, where nobody says.
  const [, plain, marked = plain]: Laid = LAID[answers.best<keyof typeof LAID>('layout') ?? 'village']
  const [landmark, horizon] = [answers.best('landmark'), answers.best<Horizon | 'none'>('horizon')]
  const isMarked = landmark !== undefined && landmark !== 'none'
  const [climate, season] = [answers.best<Climate>('climate'), answers.best<NonNullable<TreesSaid['season']>>('season')]
  const [kind, water] = [answers.best<GroundKind>('ground'), answers.best<WaterKind | 'none'>('water')]
  const uses = Object.fromEntries(
    under(questions, 'use_').flatMap(([name, key]) => {
      const often = Math.round((answers.noul(key) ?? 0) * 10)
      return often > 2 ? [[name, often]] : []
    }),
  )
  const scenery: PlaceFrom['scenery'] = {
    style,
    ...(Object.keys(options).length && { options }),
    seed: answers.seed,
    ...structuredClone(isMarked ? marked : plain),
    ...(isMarked && { landmark }),
    ...(climate && { climate }),
    ground: {
      ...(kind && { kind }),
      ...(answers.isSo('outside_unpaved') && { unpaved: true as const }),
      ...(horizon && horizon !== 'none' && { horizon }),
    },
    ...(water && { water }),
    ...(season && { trees: { season } }),
    ...(Object.keys(uses).length && { uses }),
    outside: outsideOf(answers),
    look,
  }
  fit(scenery)
  return { scenery, look, weights: answers.all(), missing: answers.missing }
}
