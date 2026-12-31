/** Single-label (`choice`) and multi-label (`multi_choice`) classification bricks with strict validation. */
import { isRecord } from '../../house/shapes.js'
import { assetOf } from '../repair/diagnose.js'
import type { Decide, PlaceAnswer, Stop } from '../sentence/answers.js'
import type { ChoiceQuestion, MultiChoiceQuestion } from '../sentence/asked.js'

const isShare = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1

const round4 = (value: number) => Math.round(value * 10000) / 10000

function everyDense<T>(value: unknown, pred: (item: unknown) => item is T): value is T[] {
  if (!Array.isArray(value)) return false
  for (let i = 0; i < value.length; i++) {
    if (!(i in value) || !pred(value[i])) return false
  }
  return true
}

export interface ClassifyOptions<Option extends string> {
  state: string
  /** Optional rendered image (data URL or bare base64 PNG) attached as `assets.view`. */
  image?: string
  instructions: string
  /** Fixed candidate options, each with its meaning. Must have at least one option. */
  criteria: Record<Option, string>
  decide: Decide<ChoiceQuestion>
  signal?: Stop
}

export interface ClassifyResult<Option extends string = string> {
  /** Winning option, or undefined when the model refused or returned a malformed answer. */
  choice?: Option
  /** Probability of `choice` in `[0, 1]`, or `0` when missing. */
  probability: number
  /** Validated probabilities by option (summing near 1). */
  probabilities: Readonly<Partial<Record<Option, number>>>
  confidence?: number
  missing?: boolean
}

/**
 * Ask a decision model one `choice` question and validate the returned probability distribution.
 * Rejects refusals and malformed distributions (negative/NaN/unknown keys or mass far from 1) as `missing: true`,
 * while preserving choice-only answers.
 */
export async function classify<Option extends string>({
  state,
  image,
  instructions,
  criteria,
  decide,
  signal,
}: ClassifyOptions<Option>): Promise<ClassifyResult<Option>> {
  if (!Object.keys(criteria).length) throw new RangeError('classify requires at least one option in criteria')
  signal?.throwIfAborted()
  const question: ChoiceQuestion = { type: 'choice', instructions, criteria }
  const { answers } = await decide(
    {
      state,
      questions: { label: question },
      ...(image ? { assets: { view: assetOf(image) } } : {}),
    },
    { signal },
  )
  signal?.throwIfAborted()

  const empty = (): ClassifyResult<Option> => ({
    probability: 0,
    probabilities: {} as Partial<Record<Option, number>>,
    missing: true,
  })
  const raw = answers?.label as PlaceAnswer | undefined
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== 'choice')) {
    return empty()
  }
  const isOption = (name: unknown): name is Option => typeof name === 'string' && Object.hasOwn(criteria, name)
  if (raw.choice !== undefined && !isOption(raw.choice)) {
    return empty()
  }
  if (raw.confidence !== undefined && !isShare(raw.confidence)) {
    return empty()
  }
  if (raw.probabilities !== undefined && !isRecord(raw.probabilities)) {
    return empty()
  }

  const probabilities = {} as Partial<Record<Option, number>>
  const rawScored: [Option, number][] = []
  const rawEntries = raw.probabilities
    ? Object.entries(raw.probabilities).filter(([, value]) => value !== undefined)
    : []

  if (rawEntries.length) {
    let rawTotal = 0
    for (const [key, value] of rawEntries) {
      if (!isOption(key) || !isShare(value)) return empty()
      rawTotal += value
      rawScored.push([key, value])
      probabilities[key] = round4(value)
    }
    if (rawTotal <= 0 || rawTotal < 0.95 || rawTotal > 1.05) {
      return empty()
    }
  } else if (isOption(raw.choice)) {
    rawScored.push([raw.choice, 1])
    probabilities[raw.choice] = 1
  }

  // Rank on unrounded probabilities so near-ties aren't flipped by rounding.
  const ranked = rawScored.sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1]
    if (a[0] === raw.choice) return -1
    if (b[0] === raw.choice) return 1
    return 0
  })
  const best = ranked[0]
  if (!best) return empty()

  return {
    choice: best[0],
    probability: probabilities[best[0]]!,
    probabilities,
    ...(raw.confidence !== undefined && { confidence: round4(raw.confidence) }),
  }
}

export interface MultiClassifyOptions<Option extends string> {
  state: string
  /** Optional rendered image (data URL or bare base64 PNG) attached as `assets.view`. */
  image?: string
  instructions: string
  /** Fixed candidate labels; each is judged independently (possibly none apply). */
  criteria: Record<Option, string>
  /**
   * Optional probability cutoff (`0..1`) applied to `probabilities` to derive `choices`. When omitted, uses the
   * model's returned `choices` (or `probabilities >= 0.5` if `choices` was omitted).
   */
  threshold?: number
  decide: Decide<MultiChoiceQuestion>
  signal?: Stop
}

export interface MultiClassifyResult<Option extends string = string> {
  /** Selected labels (may legitimately be empty when none apply). */
  choices: Option[]
  /** Independent per-label probabilities in `[0, 1]` (not constrained to sum to 1). */
  probabilities: Readonly<Partial<Record<Option, number>>>
  confidence?: number
  missing?: boolean
}

/**
 * Ask a decision model one `multi_choice` question (multi-label classification where each option is judged
 * independently). Preserves legitimate empty selections (`choices: []`) while rejecting malformed answers.
 */
export async function multiClassify<Option extends string>({
  state,
  image,
  instructions,
  criteria,
  threshold,
  decide,
  signal,
}: MultiClassifyOptions<Option>): Promise<MultiClassifyResult<Option>> {
  if (!Object.keys(criteria).length) throw new RangeError('multiClassify requires at least one option in criteria')
  if (threshold !== undefined && !isShare(threshold)) {
    throw new RangeError(`multiClassify threshold must be a number in 0..1, got ${threshold}`)
  }
  signal?.throwIfAborted()
  const question: MultiChoiceQuestion = { type: 'multi_choice', instructions, criteria }
  const { answers } = await decide(
    {
      state,
      questions: { labels: question },
      ...(image ? { assets: { view: assetOf(image) } } : {}),
    },
    { signal },
  )
  signal?.throwIfAborted()

  const empty = (): MultiClassifyResult<Option> => ({
    choices: [],
    probabilities: {} as Partial<Record<Option, number>>,
    missing: true,
  })
  const raw = answers?.labels as PlaceAnswer | undefined
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== 'multi_choice')) {
    return empty()
  }
  const isOption = (name: unknown): name is Option => typeof name === 'string' && Object.hasOwn(criteria, name)
  if (raw.confidence !== undefined && !isShare(raw.confidence)) {
    return empty()
  }
  if (raw.probabilities !== undefined && !isRecord(raw.probabilities)) {
    return empty()
  }
  if (raw.choices !== undefined && !everyDense(raw.choices, isOption)) {
    return empty()
  }

  const probabilities = {} as Partial<Record<Option, number>>
  const rawEntries = raw.probabilities
    ? Object.entries(raw.probabilities).filter(([, value]) => value !== undefined)
    : []
  for (const [key, value] of rawEntries) {
    if (!isOption(key) || !isShare(value)) return empty()
    probabilities[key] = round4(value)
  }

  const hasProbs = rawEntries.length > 0
  if (raw.choices === undefined && !hasProbs) {
    return empty()
  }
  if (threshold !== undefined && !hasProbs) {
    return empty()
  }

  let choices: Option[]
  if (threshold !== undefined) {
    choices = (rawEntries as [Option, number][])
      .filter(([, p]) => p + 1e-9 >= threshold)
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => key)
  } else if (raw.choices !== undefined) {
    choices = [...new Set(raw.choices as Option[])]
  } else {
    choices = (rawEntries as [Option, number][])
      .filter(([, p]) => p >= 0.5)
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => key)
  }

  return {
    choices,
    probabilities,
    ...(raw.confidence !== undefined && { confidence: round4(raw.confidence) }),
  }
}
