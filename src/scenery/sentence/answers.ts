/** What a decision model has said about a sentence, for a place, a home and a room alike. */
import type { Look, Weights } from '../../house/schema.js'
import type { Signal } from '../../sandbox/code.js'
import { type PlaceQuestion, UNSAID } from './asked.js'

/** An `AbortSignal`, where there are types of one. */
export type Stop = typeof globalThis extends { AbortSignal: { prototype: infer S } } ? S : Signal

/** An image passed alongside text to a multimodal decision model (matches acp-web's `DecisionAsset`). */
export interface PlaceAsset {
  type?: 'image'
  format: 'png' | 'jpg' | 'jpeg' | 'webp'
  data_base64: string
}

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
 * Has a decision model answer questions about a text (and optional images): `client.decide` of acp-web is one. `answers`
 * have the names of the questions; one may be missing.
 */
export type Decide = (
  request: { state: string; questions: Record<string, PlaceQuestion>; assets?: Record<string, PlaceAsset> },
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
  readonly #said: Record<string, PlaceAnswer | undefined> = {}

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
