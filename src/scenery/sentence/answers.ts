/** What a decision model has said about a sentence, for a place, a home and a room alike. */
import type { Look, Weights } from '../../house/schema.js'
import type { Signal } from '../../sandbox/code.js'
import { type DecisionQuestion, type PlaceQuestion, UNSAID } from './asked.js'

/** An `AbortSignal`, where there are types of one. */
export type Stop = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : Signal

/** An image passed alongside text to a multimodal decision model (subset of `DecisionAsset`). */
export interface PlaceAsset {
  type?: 'image'
  format: 'png' | 'jpg' | 'jpeg' | 'webp'
  data_base64: string
}

/** Any image or document asset accepted by OpenRouter Decisions API and acp-web's `client.decide`. */
export interface DecisionAsset {
  type?: 'image' | 'document'
  format: 'png' | 'jpg' | 'jpeg' | 'webp' | 'pdf'
  data_base64: string
}

/** Normalized 2D bounding box returned by a `box` question (fractions of image width/height in `[0, 1]`). */
export interface RawBox {
  top: number
  bottom: number
  left: number
  right: number
}

/** A distribution over numbers or ISO dates returned by `extract_estimate` and `extract_forecast` steps. */
export interface DecisionDistribution {
  value: number | string | null
  mean?: number | string
  median?: number | string
  p10?: number | string
  p90?: number | string
  /** How probable a value below `min` or above `max` is. */
  p_below?: number
  p_above?: number
  quantiles?: (number | string)[]
}

export interface NoulAnswer {
  type: 'noul'
  noul: number
  confidence?: number
}

export interface ChoiceAnswer<Option extends string = string> {
  type: 'choice'
  choice: Option
  probabilities?: Readonly<Partial<Record<Option, number | undefined>>>
  confidence?: number
}

export interface MultiChoiceAnswer<Option extends string = string> {
  type: 'multi_choice'
  choices: Option[]
  probabilities?: Readonly<Partial<Record<Option, number | undefined>>>
  confidence?: number
}

export interface ScoreAnswer {
  type: 'score'
  score: number
  probabilities?: Readonly<Record<string, number | undefined>>
  legend?: Record<string, unknown>
  confidence?: number
}

export interface BoxAnswer {
  type: 'box'
  box: RawBox
  confidence?: number
}

export interface ValueAnswerBase {
  confidence?: number
  /** How probable it is that the state does not contain the requested value. */
  p_null?: number
  source?: 'state' | 'image' | 'document'
  spell_confidence?: number
}

export interface ExtractAnswer<Type extends string = string, Value = string | number> extends ValueAnswerBase {
  type: Type
  value: Value | null
  guess?: Value
  span?: number[]
  unit?: string
}

export interface MultiExtractAnswer<Type extends string = string, Value = string | number> extends ValueAnswerBase {
  type: Type
  value: Value[] | null
  guess?: Value[]
  spans?: (number[] | null)[]
  confidences?: number[]
}

export interface EstimateAnswer extends ValueAnswerBase, DecisionDistribution {
  type: 'extract_estimate'
  guess?: number | string
}

export interface ForecastAnswer extends ValueAnswerBase {
  type: 'extract_forecast'
  value: (number | string)[] | null
  guess?: (number | string)[]
  mean?: (number | string)[]
  median?: (number | string)[]
  p10?: (number | string)[]
  p90?: (number | string)[]
  steps?: DecisionDistribution[]
}

/** The model declined this question. That is not a "no". */
export interface RefusalAnswer {
  type: 'refusal'
}

/** Strict union of every answer shape returned by OpenRouter Decisions API / acp-web. */
export type DecisionAnswer =
  | NoulAnswer
  | ChoiceAnswer
  | MultiChoiceAnswer
  | ScoreAnswer
  | BoxAnswer
  | ExtractAnswer<'extract_text' | 'extract_date' | 'extract_time' | 'extract_datetime', string>
  | ExtractAnswer<'extract_number' | 'extract_duration', number>
  | MultiExtractAnswer<'multi_extract_text' | 'multi_extract_date', string>
  | MultiExtractAnswer<'multi_extract_number', number>
  | EstimateAnswer
  | ForecastAnswer
  | RefusalAnswer

/**
 * Loose answer shape covering `PlaceQuestion` and all extended decision question types (for mocks and untyped hosts).
 * With none of it, as when the model declines (`refusal`), there is no answer.
 */
export interface PlaceAnswer {
  type?: string
  /** How probable it is that the statement is true, 0 to 1. */
  noul?: number
  choice?: string
  choices?: readonly string[]
  /** By option or level; together 1 for `choice`/`score`, independent for `multi_choice`. */
  probabilities?: Readonly<Record<string, number | undefined>>
  score?: number
  legend?: Record<string, unknown>
  box?: RawBox
  boxes?: readonly RawBox[]
  value?: string | number | readonly (string | number)[] | null
  guess?: string | number | readonly (string | number)[]
  p_null?: number
  mean?: number | string | readonly (number | string)[]
  median?: number | string | readonly (number | string)[]
  p10?: number | string | readonly (number | string)[]
  p90?: number | string | readonly (number | string)[]
  p_below?: number
  p_above?: number
  quantiles?: readonly (number | string)[]
  steps?: readonly DecisionDistribution[]
  unit?: string
  span?: readonly number[]
  spans?: readonly (readonly number[] | null)[]
  confidence?: number
  confidences?: readonly number[]
  source?: 'state' | 'image' | 'document'
  spell_confidence?: number
  evidence?: readonly unknown[]
}

/**
 * Has a decision model answer questions about a text (and optional images/documents). Wrap `acp-web`'s `AcpClient` as
 * `(req, opts) => client.decide(req, opts)` (or `client.decide.bind(client)`) so `this` stays bound. Defaults to
 * `Q = PlaceQuestion` for backwards compatibility with existing callers; pass `Decide<DecisionQuestion>` to handle
 * every question type.
 */
export type Decide<Q extends DecisionQuestion = PlaceQuestion> = (
  request: {
    state: string
    questions: Record<string, Q>
    assets?: Record<string, DecisionAsset>
    reference_date?: string
  },
  options: { signal?: Stop },
) => Promise<{ answers: Readonly<Record<string, PlaceAnswer | undefined>> }>

export interface PlaceOptions {
  /** Default 1. Another one is another one of the same kind, and needs no new answers: `{ ...scenery, seed: 2 }`. */
  seed?: number
  /** Stops it between two requests, and is handed to `decide`. */
  signal?: Stop
}

/** What is there less often than that is left out. */
const RARE = 0.05
/** From here on the sentence says it, and the word of a style's own default no longer counts. */
export const SURE = 0.6

type Fits = [option: string, probability: number][]

/** From 0 to 1, or nothing. */
const share = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1

/** All answers so far, and what they come to. */
export class Answers {
  readonly missing: string[] = []
  readonly #fits = new Map<string, Fits>()
  readonly #nouls = new Map<string, number>()
  readonly #said: Record<string, DecisionAnswer | PlaceAnswer | undefined> = {}

  readonly #state: string

  readonly #signal: Stop | undefined
  readonly seed: number

  /** `what` it is to be, with an example: a sentence is needed. Nothing is asked for a seed that no file takes. */
  constructor(
    sentence: string,
    private readonly decide: Decide,
    { seed = 1, signal }: PlaceOptions,
    private readonly what: string,
    example: string,
  ) {
    if (!Number.isSafeInteger(seed) || seed < 0)
      throw new Error(`seed must be a whole number like 7; another one is another ${what}, got ${seed}`)
    this.seed = seed
    this.#signal = signal
    this.#state = sentence.replace(/\s+/g, ' ').trim()
    if (!this.#state) throw new Error(`there is no sentence to make a ${what} of, such as "${example}"`)
  }

  async ask(questions: Record<string, PlaceQuestion>): Promise<void> {
    if (!Object.keys(questions).length) return
    this.#signal?.throwIfAborted()
    const { answers } = await this.decide({ state: this.#state, questions }, { signal: this.#signal })
    this.#signal?.throwIfAborted()
    for (const [key, question] of Object.entries(questions)) {
      const said = answers?.[key]
      this.#said[key] = said
      // Whatever else a refusal has in it is no answer.
      const answer = (said?.type === 'refusal' ? undefined : said) as PlaceAnswer | undefined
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

  /** What the sentence really says: nothing where it is less sure of it, or where it gives no hint. */
  sure(key: string): string | undefined {
    const [word, probability] = this.first(key) ?? [UNSAID, 0]
    return probability >= SURE && word !== UNSAID ? word : undefined
  }

  /** What fits best, and how well. */
  first(key: string): Fits[number] | undefined {
    return this.#fits.get(key)?.[0]
  }

  best<T extends string>(key: string): T | undefined {
    return this.first(key)?.[0] as T | undefined
  }

  /** The same for one there is nothing without. */
  needed(key: string, what: string): string {
    const best = this.best(key)
    if (best !== undefined) return best
    const said = this.#said[key]
    const why = said?.type === 'refusal' ? 'declines to say' : `doesn't say (${JSON.stringify(said) ?? 'no answer'})`
    throw new Error(`the model ${why} ${what}, and without that there is no ${this.what}: put the sentence another way`)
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
export const under = (questions: Record<string, PlaceQuestion>, prefix: string): [name: string, key: string][] =>
  Object.keys(questions).flatMap((key) => (key.startsWith(prefix) ? [[key.slice(prefix.length), key]] : []))

/** What a look says of them: one that is always there needs no weight. */
export function valuesOf(answers: Answers, questions: Record<string, PlaceQuestion>): NonNullable<Look['values']> {
  const said = (prefix: string, nameOf = (name: string) => name) =>
    under(questions, prefix).flatMap(([name, key]): [string, string | Weights][] => {
      const all = Object.entries(answers.weights(key)).map(([one, often]) => [nameOf(one), often] as const)
      if (!all.length) return []
      return [[name, all.length === 1 ? all[0]![0] : Object.fromEntries(all)]]
    })
  return Object.fromEntries([...said('taste_'), ...said('color_', (hex) => `#${hex}`)])
}
