/**
 * A place of a sentence: a decision model says how well each choice fits, and that is how often it is there. Who asks the
 * model is the caller: nothing here knows a network. See docs/weights.md.
 */
import type { Look, Weights } from '../../house/schema.js'
import type { Signal } from '../../sandbox/code.js'
import { checkScenery } from '../check.js'
import type { Climate } from '../climate.js'
import type { TreesSaid } from '../foliage.js'
import type { Horizon } from '../horizon.js'
import type { GroundKind } from '../kinds.js'
import type { Scenery } from '../schema.js'
import { SHIPPED } from '../styles/index.js'
import type { WaterKind } from '../water/words.js'
import { LAID, type PlaceQuestion, placeQuestions, styleQuestions } from './questions.js'

/** An `AbortSignal`, where there are types of one. */
type Stop = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : Signal

/** What came to one question. With none of it, as when the model declines (`refusal`), there is no answer. */
export interface PlaceAnswer {
  type?: string
  /** How probable it is that the statement is true, 0 to 1. */
  noul?: number
  choice?: string
  /** By option; together 1. Without them `choice` alone counts. */
  probabilities?: Readonly<Record<string, number | undefined>>
}

/**
 * Has a decision model answer questions about a text: `client.decide` of acp-web is one. `answers` have the names of the
 * questions; one may be missing.
 */
export type Decide = (
  request: { state: string; questions: Record<string, PlaceQuestion> },
  options: { signal?: Stop },
) => Promise<{ answers: Readonly<Record<string, PlaceAnswer | undefined>> }>

export interface PlaceOptions {
  /** Of the scenery, default 1. Another one is another place of the same kind, and needs no new answers: `{ ...scenery, seed: 2 }`. */
  seed?: number
  /** Stops it between two requests, and is handed to `decide`. */
  signal?: Stop
}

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

/** What is there less often than that is left out. */
const RARE = 0.05
/** From here on the sentence says it, and the word of a style's own default no longer counts. */
const SURE = 0.6

type Fits = [option: string, probability: number][]

/** From 0 to 1, or nothing. */
const share = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1

/** All answers so far, and what they come to. */
class Answers {
  readonly missing: string[] = []
  readonly #fits = new Map<string, Fits>()
  readonly #nouls = new Map<string, number>()
  readonly #said: Record<string, PlaceAnswer | undefined> = {}

  constructor(
    private readonly state: string,
    private readonly decide: Decide,
    private readonly signal: Stop | undefined,
  ) {}

  async ask(questions: Record<string, PlaceQuestion>): Promise<void> {
    if (!Object.keys(questions).length) return
    this.signal?.throwIfAborted()
    const { answers } = await this.decide({ state: this.state, questions }, { signal: this.signal })
    this.signal?.throwIfAborted()
    for (const [key, question] of Object.entries(questions)) {
      const said = answers?.[key]
      this.#said[key] = said
      // Whatever else a refusal has in it is no answer.
      const answer = said?.type === 'refusal' ? undefined : said
      if (question.type === 'noul') {
        if (share(answer?.noul)) this.#nouls.set(key, answer.noul)
        else this.missing.push(key)
        continue
      }
      const choice = answer?.choice
      const isOption = (name: string | undefined): name is string =>
        name !== undefined && Object.hasOwn(question.criteria, name)
      const fits = Object.entries(answer?.probabilities ?? {}).filter(
        (one): one is [string, number] => isOption(one[0]) && share(one[1]) && one[1] > 0,
      )
      if (!fits.length && isOption(choice)) fits.push([choice, 1])
      if (fits.length)
        this.#fits.set(
          key,
          fits.sort((a, b) => b[1] - a[1]),
        )
      else this.missing.push(key)
    }
  }

  /** How probable a statement is. */
  noul(key: string): number | undefined {
    return this.#nouls.get(key)
  }

  isSo(key: string): boolean | undefined {
    const noul = this.#nouls.get(key)
    return noul === undefined ? undefined : noul >= 0.5
  }

  /** What fits best, and how well. */
  first(key: string): Fits[number] | undefined {
    return this.#fits.get(key)?.[0]
  }

  best<T extends string>(key: string): T | undefined {
    return this.first(key)?.[0] as T | undefined
  }

  /** The same for one the place can't do without. */
  needed(key: string, what: string): string {
    const best = this.best(key)
    if (best !== undefined) return best
    const said = this.#said[key]
    const why = said?.type === 'refusal' ? 'declines to say' : `doesn't say (${JSON.stringify(said) ?? 'no answer'})`
    throw new Error(`the model ${why} ${what}, and without that there is no place: put the sentence another way`)
  }

  weights(key: string): Weights {
    const often = (this.#fits.get(key) ?? []).filter(([, probability]) => probability >= RARE)
    return Object.fromEntries(often.map(([name, probability]) => [name, Math.round(probability * 100)]))
  }

  all(): Record<string, Weights> {
    return Object.fromEntries([...this.#fits.keys()].map((key) => [key, this.weights(key)]))
  }
}

/** Of all questions whose names begin with this word, by the rest of their names. */
const under = (questions: Record<string, PlaceQuestion>, prefix: string): [name: string, key: string][] =>
  Object.keys(questions).flatMap((key) => (key.startsWith(prefix) ? [[key.slice(prefix.length), key]] : []))

/** What a look says of them: one that is always there needs no weight. */
function valuesOf(answers: Answers, questions: Record<string, PlaceQuestion>): NonNullable<Look['values']> {
  const said = (prefix: string, nameOf = (name: string) => name) =>
    under(questions, prefix).flatMap(([name, key]): [string, string | Weights][] => {
      const all = Object.entries(answers.weights(key)).map(([one, often]) => [nameOf(one), often] as const)
      if (!all.length) return []
      return [[name, all.length === 1 ? all[0]![0] : Object.fromEntries(all)]]
    })
  return Object.fromEntries([...said('taste_'), ...said('color_', (hex) => `#${hex}`)])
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

/** Not every layout has room for a lake, nor every village by the sea for so many houses: rather less of it than no place. */
function fit(scenery: Scenery): void {
  while (true) {
    const wrong = checkScenery(scenery).find(({ severity }) => severity === 'error')
    if (!wrong) return
    const { village, water } = scenery
    if (wrong.path[0] === 'water' && water !== 'none') scenery.water = 'none'
    else if (wrong.path[0] === 'village' && village && village.houses > 20) village.houses -= 5
    else throw new Error(`what came of the sentence is no scenery: ${wrong.message}`)
  }
}

/**
 * A scenery and its look from a sentence, as data to grow, to change or to write into files. It asks some 40 questions in one
 * request and in a second one what only the chosen style has to set. Of what isn't answered the place has what is usual, and
 * `missing` names it; water that the layout has no room for is left out, and so are houses. Without a style it rejects, as it does with whatever
 * `decide` or `signal` rejects with.
 */
export async function placeFrom(
  sentence: string,
  decide: Decide,
  { seed = 1, signal }: PlaceOptions = {},
): Promise<PlaceFrom> {
  const state = sentence.replace(/\s+/g, ' ').trim()
  if (!state) throw new Error('there is no sentence to make a place of, such as "A quiet mountain village with an inn"')
  const answers = new Answers(state, decide, signal)
  const questions = placeQuestions()
  await answers.ask(questions)
  const style = answers.needed('style', 'what the houses look like')
  const settings = styleQuestions(style)
  await answers.ask(settings)

  const look: Look = { values: valuesOf(answers, questions) }
  const options = optionsOf(answers, style, settings)
  // The plainest of them, where nobody says.
  const laid: Pick<Scenery, 'village' | 'city' | 'layout'> =
    LAID[answers.best<keyof typeof LAID>('layout') ?? 'village'][1]
  const [landmark, horizon] = [answers.best('landmark'), answers.best<Horizon | 'none'>('horizon')]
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
    seed,
    ...structuredClone(laid),
    // Only a layout keeps a site for one.
    ...(typeof laid.layout === 'string' && landmark && landmark !== 'none' && { landmark }),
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
