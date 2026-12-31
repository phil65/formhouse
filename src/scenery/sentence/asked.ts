/** The questions themselves, and those about taste and colors that a place, a home and a room have in common. */
import { TASTE } from '../../pieces/taste.js'

/** A text, or structured JSON guidance (matches acp-web's `DecisionText`). */
export type DecisionText = string | { readonly [key: string]: unknown } | readonly unknown[]

/** Which of these is it? Each with what it means. */
export interface ChoiceQuestion {
  type: 'choice'
  instructions: string
  criteria: Record<string, string>
}
/** Which of these apply? Each option is judged independently (possibly none). */
export interface MultiChoiceQuestion {
  type: 'multi_choice'
  instructions?: DecisionText | null
  criteria: Readonly<Record<string, DecisionText | null>>
}
/** Is that so? */
export interface NoulQuestion {
  type: 'noul'
  instructions: string
}
/** OpenRouter/acp-web alias for `noul` with optional explicit true/false criteria. */
export interface PredicateQuestion {
  type: 'predicate'
  instructions?: DecisionText | null
  criteria?: { readonly true?: DecisionText | null; readonly false?: DecisionText | null }
}
/** Where on this ordinal scale? Levels are ordered lowest first. */
export interface ScoreQuestion {
  type: 'score'
  instructions?: DecisionText | null
  criteria: readonly DecisionText[]
}
/** Where in the image? Returns normalized coordinates in `[0, 1]`. */
export interface BoxQuestion {
  type: 'box'
  instructions: DecisionText
}

/** Shared settings for value extraction questions (matches acp-web & OpenRouter Decisions API). */
export interface ValueSettings {
  /** What the value is in, e.g. `m`, `USD`. */
  readonly unit?: string
  /** `value` is `null` when it is more probable than this that the state doesn't have it. Default 0.5. */
  readonly null_threshold?: number
}
export interface NumberSettings extends ValueSettings {
  readonly integer?: boolean
  readonly decimals?: number
}
/** Range to spread an estimate over: numbers, or ISO dates. */
export interface EstimateSettings extends ValueSettings {
  readonly min: number | string
  readonly max: number | string
  readonly step?: number | 'month' | 'year'
  readonly scale?: 'linear' | 'log'
}
export interface ForecastSettings extends EstimateSettings {
  /** How many steps ahead. */
  readonly horizon: number
  readonly interval: 'step' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year'
}

export interface ExtractQuestion {
  type: 'extract_text' | 'extract_date' | 'extract_time' | 'extract_datetime'
  instructions?: string
  criteria?: ValueSettings
}
export interface ExtractNumberQuestion {
  type: 'extract_number' | 'extract_duration'
  instructions?: string
  criteria?: NumberSettings
}
export interface MultiExtractQuestion {
  type: 'multi_extract_text' | 'multi_extract_date'
  instructions?: string
  criteria?: ValueSettings
}
export interface MultiExtractNumberQuestion {
  type: 'multi_extract_number'
  instructions?: string
  criteria?: NumberSettings
}
export interface EstimateQuestion {
  type: 'extract_estimate'
  instructions?: string
  criteria: EstimateSettings
}
export interface ForecastQuestion {
  type: 'extract_forecast'
  instructions?: string
  criteria: ForecastSettings
}

/** Universal judgment questions used by `placeFrom`, `homeFrom`, `roomFrom`, compiled priors, and repair adapters. */
export type PlaceQuestion = ChoiceQuestion | NoulQuestion
/** All judgment questions supported by OpenRouter Decisions API / acp-web. */
export type JudgmentQuestion =
  | NoulQuestion
  | PredicateQuestion
  | ChoiceQuestion
  | MultiChoiceQuestion
  | ScoreQuestion
  | BoxQuestion
/** Value extraction, estimation, and forecasting questions (requires a value-capable model such as `liquid/d1.2`). */
export type ValueQuestion =
  | ExtractQuestion
  | ExtractNumberQuestion
  | MultiExtractQuestion
  | MultiExtractNumberQuestion
  | EstimateQuestion
  | ForecastQuestion
/** Every question type accepted by OpenRouter Decisions API and acp-web's `client.decide`. */
export type DecisionQuestion = JudgmentQuestion | ValueQuestion

/** Colors by what one calls them: a model knows words, not numbers. */
const COLORS: Record<string, [string, Record<string, string>]> = {
  wood: [
    'The wood of the furniture',
    {
      '#dcc39a': 'pale ash or birch', '#b8874f': 'honey oak or pine', '#8a5a34': 'warm walnut', '#5a3826': 'dark mahogany',
      '#3b2f2a': 'almost black, smoked or lacquered', '#a39a8c': 'grey and weathered', '#ece6da': 'painted white', '#7f9a8c': 'painted green or blue',
    },
  ],
  fabric: [
    'The cloth on sofas and chairs',
    {
      '#8c3b3b': 'deep red', '#c98a3a': 'mustard or ochre', '#5f7a55': 'moss green', '#3f5f7a': 'sea blue', '#d8cfbd': 'undyed linen',
      '#8a8a86': 'grey', '#c48a8a': 'dusty pink', '#7a5a42': 'brown leather or earth',
    },
  ],
  soft: [
    'Rugs, blankets and curtains',
    { '#ece2cf': 'cream', '#b5533c': 'brick red', '#4f6f8f': 'indigo', '#8a9a72': 'sage', '#c9a14a': 'straw yellow', '#6f6a66': 'charcoal' },
  ],
  accent: [
    'The one strong color, on cushions, awnings and signs',
    { '#c9402f': 'red', '#e0a030': 'golden yellow', '#2f6f73': 'teal', '#35518a': 'royal blue', '#6d8a3a': 'leaf green', '#d9772f': 'orange', '#8f8a80': 'none, all is faded' },
  ],
  metal: [
    'Metal on lamps, handles and rails',
    { '#2f2f31': 'black iron', '#b08d57': 'brass', '#c2c5c8': 'chrome or steel', '#8a5a44': 'copper or rust' },
  ],
} // prettier-ignore

/** `it`: what the sentence is about. */
export const choosing =
  (it: string) =>
  (what: string, criteria: Record<string, string>): ChoiceQuestion => ({
    type: 'choice',
    instructions: `${what}: which fits this ${it} best?`,
    criteria,
  })
export const noul = (instructions: string): NoulQuestion => ({ type: 'noul', instructions })
export const same = (names: readonly string[]) => Object.fromEntries(names.map((name) => [name, name]))

/** The same for each entry, under names that begin with a word of their own. */
export const each = <T>(prefix: string, all: Record<string, T>, ask: (one: T, name: string) => PlaceQuestion) =>
  Object.fromEntries(Object.entries(all).map(([name, one]) => [`${prefix}_${name}`, ask(one, name)]))

type Choosing = ReturnType<typeof choosing>
/** Its answer can't begin with a #. */
export const colorQuestions = (choice: Choosing): Record<string, PlaceQuestion> =>
  each('color', COLORS, ([what, all]) =>
    choice(what, Object.fromEntries(Object.entries(all).map(([hex, word]) => [hex.slice(1), word]))),
  )
export const tasteQuestions = (choice: Choosing): Record<string, PlaceQuestion> =>
  each('taste', TASTE, ({ about, names }) => choice(about, same(names)))

/** The option of a question to which the sentence has nothing to say. */
export const UNSAID = 'unsaid'
