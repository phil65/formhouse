/** Shared diagnosis helper for Critique-Guided Local Repair (Pattern 4): turns one `decide` call into a typed `Diagnosis`. */
import type { Decide, PlaceAnswer, PlaceAsset, Stop } from '../sentence/answers.js'
import type { ChoiceQuestion } from '../sentence/asked.js'

export interface Diagnosis<Issue extends string = string> {
  /** Single biggest actionable weakness identified, or `'none'` when no defect stands out. */
  issue: Issue | 'none'
  /** Probability of the diagnosed `issue` (0..1). */
  probability: number
  /** Overall defect probability (0..1, sum of non-`'none'` probabilities capped at 1). Lower is better. */
  defectScore: number
  /** Validated probabilities over all categories returned by the model. */
  probabilities: Readonly<Record<string, number | undefined>>
  /** True when the model refused or returned no usable answer. */
  missing?: boolean
}

const share = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1

const round4 = (value: number) => Math.round(value * 10000) / 10000

/** Parse a data URL (`data:image/png;base64,...`) or bare base64 string into a `PlaceAsset`. */
export function assetOf(image: string): PlaceAsset {
  const trimmed = image.trim()
  const match = /^data:image\/(png|jpe?g|webp);base64,(.+)$/i.exec(trimmed)
  if (match) {
    const raw = match[1]!.toLowerCase()
    const format = (raw === 'jpg' ? 'jpg' : raw) as PlaceAsset['format']
    return { type: 'image', format, data_base64: match[2]! }
  }
  return { type: 'image', format: 'png', data_base64: trimmed }
}

export interface DiagnoseOptions<Issue extends string> {
  /** Text summary describing the current state (always sent, even when `image` is also supplied). */
  state: string
  /** Optional rendered image (data URL or base64 PNG) attached as `assets.view`. */
  image?: string
  /** Question instructions asking the model for the single biggest defect. */
  instructions: string
  /** Fixed set of defect categories plus `'none'`. */
  criteria: Record<Issue | 'none', string>
  decide: Decide
  signal?: Stop
}

/**
 * Ask a decision model for the single biggest actionable weakness in `state` (with optional rendered `image`).
 * Handles refusals, missing answers, and invalid probabilities gracefully (`missing: true`).
 */
export async function diagnoseWithDecide<Issue extends string>({
  state,
  image,
  instructions,
  criteria,
  decide,
  signal,
}: DiagnoseOptions<Issue>): Promise<Diagnosis<Issue>> {
  signal?.throwIfAborted()
  const question: ChoiceQuestion = { type: 'choice', instructions, criteria }
  const request = {
    state,
    questions: { defect: question },
    ...(image ? { assets: { view: assetOf(image) } } : {}),
  }
  const { answers } = await decide(request, { signal })
  signal?.throwIfAborted()

  const raw = answers?.defect
  const answer = (raw?.type === 'refusal' ? undefined : raw) as PlaceAnswer | undefined
  const isOption = (name: string | undefined): name is Issue | 'none' =>
    name !== undefined && Object.hasOwn(criteria, name)

  if (answer?.choice !== undefined && !isOption(answer.choice)) {
    return { issue: 'none', probability: 0, defectScore: 0, probabilities: {}, missing: true }
  }

  const probabilities: Record<string, number> = {}
  const rawProbs = answer?.probabilities
  const rawEntries = rawProbs ? Object.entries(rawProbs).filter(([, value]) => value !== undefined) : []

  if (rawEntries.length) {
    let rawTotal = 0
    for (const [key, value] of rawEntries) {
      if (!isOption(key) || !share(value)) {
        return { issue: 'none', probability: 0, defectScore: 0, probabilities: {}, missing: true }
      }
      rawTotal += value
      probabilities[key] = round4(value)
    }
    // Reject malformed distributions with zero mass or totals far from 1.
    if (rawTotal <= 0 || rawTotal < 0.95 || rawTotal > 1.05) {
      return { issue: 'none', probability: 0, defectScore: 0, probabilities: {}, missing: true }
    }
  } else if (isOption(answer?.choice)) {
    probabilities[answer.choice] = 1
  }

  if (!Object.keys(probabilities).length) {
    return { issue: 'none', probability: 0, defectScore: 0, probabilities: {}, missing: true }
  }

  const defects = Object.entries(probabilities)
    .filter(([key]) => key !== 'none')
    .sort((a, b) => b[1] - a[1])
  const noneProb = probabilities.none ?? 0
  const defectScore = Math.min(1, round4(defects.reduce((sum, [, p]) => sum + p, 0)))
  const top = defects[0]

  if (!top || noneProb > top[1] || (noneProb === top[1] && answer?.choice === 'none')) {
    return { issue: 'none', probability: noneProb, defectScore, probabilities }
  }
  return { issue: top[0] as Issue, probability: top[1], defectScore, probabilities }
}
