/** Ordinal scoring (`score`) brick: rates a state or picture on a fixed ordered scale `0 .. levels.length - 1`. */
import { isRecord } from '../../house/shapes.js'
import { assetOf } from '../repair/diagnose.js'
import type { Decide, PlaceAnswer, Stop } from '../sentence/answers.js'
import type { ScoreQuestion } from '../sentence/asked.js'

const isShare = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1

const round4 = (value: number) => Math.round(value * 10000) / 10000

export interface RateOptions {
  state: string
  /** Optional rendered image (data URL or bare base64 PNG) attached as `assets.view`. */
  image?: string
  instructions: string
  /** Ordered rubric levels, lowest (`0`) to highest (`levels.length - 1`). At least 2 levels required. */
  levels: readonly string[]
  decide: Decide<ScoreQuestion>
  signal?: Stop
}

export interface RateResult {
  /** Expected level in `0 .. levels.length - 1` (may include fractions). Undefined when missing. */
  score?: number
  /** Normalized score in `[0, 1]` (`score / (levels.length - 1)`). Undefined when missing. */
  normalized?: number
  /** Nearest rubric level label (`levels[Math.round(score)]`). Undefined when missing. */
  level?: string
  levels: readonly string[]
  /** Validated probabilities keyed by level index (`"0"`, `"1"`, …). */
  probabilities: Readonly<Record<string, number>>
  confidence?: number
  missing?: boolean
}

/**
 * Ask a decision model one `score` question and validate bounds `0 .. levels.length - 1` plus optional per-level
 * probability distribution. Rejects refusals and out-of-range or malformed distributions as `missing: true`.
 */
export async function rate({ state, image, instructions, levels, decide, signal }: RateOptions): Promise<RateResult> {
  if (levels.length < 2) throw new RangeError(`rate requires at least 2 levels, got ${levels.length}`)
  signal?.throwIfAborted()
  const question: ScoreQuestion = { type: 'score', instructions, criteria: levels }
  const { answers } = await decide(
    {
      state,
      questions: { rating: question },
      ...(image ? { assets: { view: assetOf(image) } } : {}),
    },
    { signal },
  )
  signal?.throwIfAborted()

  const raw = answers?.rating as PlaceAnswer | undefined
  const max = levels.length - 1
  if (!raw || raw.type === 'refusal' || (raw.type !== undefined && raw.type !== 'score')) {
    return { levels, probabilities: {}, missing: true }
  }
  if (typeof raw.score !== 'number' || !Number.isFinite(raw.score) || raw.score < 0 || raw.score > max) {
    return { levels, probabilities: {}, missing: true }
  }
  if (raw.confidence !== undefined && !isShare(raw.confidence)) {
    return { levels, probabilities: {}, missing: true }
  }
  if (raw.probabilities !== undefined && !isRecord(raw.probabilities)) {
    return { levels, probabilities: {}, missing: true }
  }

  const probabilities: Record<string, number> = {}
  const rawEntries = raw.probabilities
    ? Object.entries(raw.probabilities).filter(([, value]) => value !== undefined)
    : []
  if (rawEntries.length) {
    let rawTotal = 0
    for (const [key, value] of rawEntries) {
      if (!/^(?:0|[1-9]\d*)$/.test(key)) return { levels, probabilities: {}, missing: true }
      const idx = Number(key)
      if (idx < 0 || idx > max || !isShare(value)) return { levels, probabilities: {}, missing: true }
      rawTotal += value
      probabilities[key] = round4(value)
    }
    if (rawTotal <= 0 || rawTotal < 0.95 || rawTotal > 1.05) {
      return { levels, probabilities: {}, missing: true }
    }
  }

  const score = round4(raw.score)
  const normalized = round4(raw.score / max)
  const level = levels[Math.round(raw.score)]!
  return {
    score,
    normalized,
    level,
    levels,
    probabilities,
    ...(raw.confidence !== undefined && { confidence: round4(raw.confidence) }),
  }
}
