/** Shared diagnosis helper for Critique-Guided Local Repair: turns `decide` calls into a typed, averaged `Diagnosis`. */
import type { Decide, PlaceAnswer, PlaceAsset, Stop } from '../sentence/answers.js'
import type { ChoiceQuestion } from '../sentence/asked.js'

/** Default parallel diagnosis calls averaged to dampen decision-model jitter. */
export const DEFAULT_DIAGNOSE_SAMPLES = 3

export interface Diagnosis<Issue extends string = string> {
  /** Single biggest actionable weakness identified, or `'none'` when no defect stands out. */
  issue: Issue | 'none'
  /** Probability of the diagnosed `issue` (0..1). */
  probability: number
  /** Overall defect probability (0..1, sum of non-`'none'` probabilities capped at 1). Lower is better. */
  defectScore: number
  /** Validated probabilities over all categories returned by the model. */
  probabilities: Readonly<Record<string, number | undefined>>
  /** True when the model refused or too few samples returned a usable answer. */
  missing?: boolean
  /** True when all valid samples returned only a discrete `choice` without calibrated `probabilities`. */
  choiceOnly?: boolean
}

const share = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 1

const round4 = (value: number) => Math.round(value * 10000) / 10000

const missingDiagnosis = <Issue extends string>(): Diagnosis<Issue> => ({
  issue: 'none',
  probability: 0,
  defectScore: 0,
  probabilities: {},
  missing: true,
})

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
  /**
   * Number of parallel `decide` calls averaged together to dampen stochastic model jitter.
   * Defaults to `3`. Fails safe to `missing: true` if fewer than half of the samples succeed.
   */
  samples?: number
  signal?: Stop
}

interface ParsedSample<Issue extends string> {
  probabilities: Record<string, number>
  choice?: Issue | 'none'
  choiceOnly: boolean
}

function parseSample<Issue extends string>(
  raw: PlaceAnswer | undefined,
  criteria: Record<Issue | 'none', string>,
): ParsedSample<Issue> | undefined {
  const answer = raw?.type === 'refusal' ? undefined : raw
  const isOption = (name: string | undefined): name is Issue | 'none' =>
    name !== undefined && Object.hasOwn(criteria, name)

  const probabilities: Record<string, number> = {}
  const rawProbs = answer?.probabilities
  const rawEntries = rawProbs ? Object.entries(rawProbs).filter(([, value]) => value !== undefined) : []
  let choiceOnly = false

  if (rawEntries.length) {
    let rawTotal = 0
    for (const [key, value] of rawEntries) {
      if (!isOption(key) || !share(value)) return undefined
      rawTotal += value
      probabilities[key] = value
    }
    // Reject malformed distributions with zero mass or totals far from 1.
    if (rawTotal <= 0 || rawTotal < 0.95 || rawTotal > 1.05) return undefined
  } else if (isOption(answer?.choice)) {
    probabilities[answer.choice] = 1
    choiceOnly = true
  }

  if (!Object.keys(probabilities).length) return undefined
  return { probabilities, choice: isOption(answer?.choice) ? answer.choice : undefined, choiceOnly }
}

/**
 * Ask a decision model for the single biggest actionable weakness in `state` (with optional rendered `image`).
 * Runs `samples` parallel calls (default `3`), averages valid probability distributions to suppress jitter,
 * and returns `missing: true` if fewer than half of the samples succeed.
 */
export async function diagnoseWithDecide<Issue extends string>({
  state,
  image,
  instructions,
  criteria,
  decide,
  samples = DEFAULT_DIAGNOSE_SAMPLES,
  signal,
}: DiagnoseOptions<Issue>): Promise<Diagnosis<Exclude<Issue, 'none'>>> {
  type Defect = Exclude<Issue, 'none'>
  if (!Number.isSafeInteger(samples) || samples < 1) {
    throw new RangeError(`samples must be a positive integer, got ${samples}`)
  }
  signal?.throwIfAborted()
  const question: ChoiceQuestion = { type: 'choice', instructions, criteria }
  const request = {
    state,
    questions: { defect: question },
    ...(image ? { assets: { view: assetOf(image) } } : {}),
  }

  const settled = await Promise.allSettled(Array.from({ length: samples }, () => decide(request, { signal })))
  signal?.throwIfAborted()

  const valid: ParsedSample<Issue>[] = []
  let fulfilledCount = 0
  let firstError: unknown
  let hasError = false
  for (const result of settled) {
    if (result.status === 'rejected') {
      if (!hasError) {
        firstError = result.reason
        hasError = true
      }
      continue
    }
    fulfilledCount++
    const parsed = parseSample<Issue>(result.value.answers?.defect, criteria)
    if (parsed) valid.push(parsed)
  }

  // Propagate transport/auth/abort failures when every sample rejected.
  if (fulfilledCount === 0 && hasError) throw firstError

  // Fail safe when fewer than half of the samples yielded a valid probability distribution.
  if (valid.length * 2 < samples) return missingDiagnosis<Defect>()

  const choiceOnly = valid.every((sample) => sample.choiceOnly)
  const sums = new Map<string, number>()
  const votes = new Map<string, number>()
  for (const sample of valid) {
    for (const [key, value] of Object.entries(sample.probabilities)) {
      sums.set(key, (sums.get(key) ?? 0) + value)
    }
    if (sample.choice) votes.set(sample.choice, (votes.get(sample.choice) ?? 0) + 1)
  }

  const averages = new Map<string, number>()
  const probabilities: Record<string, number> = {}
  for (const [key, sum] of sums) {
    const avg = sum / valid.length
    averages.set(key, avg)
    probabilities[key] = round4(avg)
  }

  const defects = [...averages.entries()]
    .filter(([key]) => key !== 'none')
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const noneAvg = averages.get('none') ?? 0
  const noneProb = probabilities.none ?? 0
  const defectScore = Math.min(1, round4(defects.reduce((sum, [, p]) => sum + p, 0)))
  const top = defects[0]

  const meta = choiceOnly ? { choiceOnly: true as const } : {}
  if (!top) return { issue: 'none', probability: noneProb, defectScore, probabilities, ...meta }

  const topProb = probabilities[top[0]] ?? 0
  const noneVotes = votes.get('none') ?? 0
  const topVotes = votes.get(top[0]) ?? 0
  if (noneAvg > top[1] || (noneProb === topProb && noneVotes > topVotes)) {
    return { issue: 'none', probability: noneProb, defectScore, probabilities, ...meta }
  }
  return { issue: top[0] as Defect, probability: topProb, defectScore, probabilities, ...meta }
}
