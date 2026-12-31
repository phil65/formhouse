/**
 * Pattern 4 (Critique-Guided Local Repair): level-agnostic targeted hill-climbing driven by a decision model.
 * Diagnoses the single biggest actionable weakness, proposes local mutations for that weakness, gates each candidate on
 * deterministic hard checks, and keeps a candidate only when it strictly lowers defect probability.
 */
import type { Stop } from '../sentence/answers.js'
import type { Diagnosis } from './diagnose.js'

export interface MutationCandidate<T> {
  /** Short human-readable description of the local edit for the repair trace. */
  label: string
  /** Candidate state (must not mutate the input state). */
  state: T
}

export interface CheckResult {
  ok: boolean
  reason?: string
}

export interface RepairAttempt<Issue extends string = string> {
  label: string
  accepted: boolean
  checkOk: boolean
  reason: string
  after?: Diagnosis<Issue>
}

export interface RepairStep<Issue extends string = string> {
  step: number
  before: Diagnosis<Issue>
  attempts: RepairAttempt<Issue>[]
  accepted?: {
    label: string
    after: Diagnosis<Issue>
  }
}

export interface RepairLoopOptions<T, Issue extends string = string> {
  initial: T
  diagnose: (state: T, options: { signal?: Stop }) => Promise<Diagnosis<Issue>>
  mutate: (
    state: T,
    issue: Issue,
    attempt: number,
  ) => MutationCandidate<T> | undefined | Promise<MutationCandidate<T> | undefined>
  check: (state: T, options: { signal?: Stop }) => boolean | CheckResult | Promise<boolean | CheckResult>
  /**
   * Custom acceptance gate. Default: accepts when `after.issue === 'none'` (strictly resolved), OR when the diagnosed
   * issue's probability drops by at least `minDrop` without increasing overall `defectScore`.
   */
  accept?: (before: Diagnosis<Issue>, after: Diagnosis<Issue>) => boolean
  /** Minimum probability drop required by the default `accept` rule. Default `0.02`. */
  minDrop?: number
  /** Maximum repair steps. Default `4`. */
  maxSteps?: number
  /** Maximum local mutation attempts per step before stopping on that issue. Default `3`. */
  maxAttempts?: number
  signal?: Stop
}

export interface RepairResult<T, Issue extends string = string> {
  state: T
  improved: boolean
  steps: number
  initialDiagnosis?: Diagnosis<Issue>
  finalDiagnosis?: Diagnosis<Issue>
  trace: RepairStep<Issue>[]
}

function defaultAccept<Issue extends string>(
  before: Diagnosis<Issue>,
  after: Diagnosis<Issue>,
  minDrop: number,
): boolean {
  if (after.missing) return false
  if (after.issue === 'none' && before.issue !== 'none') return true
  const beforeProb = before.probabilities[before.issue] ?? before.probability
  const afterProb = after.probabilities[before.issue] ?? (after.issue === before.issue ? after.probability : 0)
  return afterProb <= beforeProb - minDrop && after.defectScore <= before.defectScore + 1e-9
}

/**
 * Generic critique-guided local repair loop. Works on any state `T` (a room, house, floor plan, or scenery).
 * Never mutates `initial` (callers' `mutate` must return fresh candidate states).
 */
export async function repairLoop<T, Issue extends string = string>({
  initial,
  diagnose,
  mutate,
  check,
  accept,
  minDrop = 0.02,
  maxSteps = 4,
  maxAttempts = 3,
  signal,
}: RepairLoopOptions<T, Issue>): Promise<RepairResult<T, Issue>> {
  signal?.throwIfAborted()
  if (maxSteps <= 0) return { state: initial, improved: false, steps: 0, trace: [] }

  const shouldAccept = accept ?? ((before, after) => defaultAccept(before, after, minDrop))
  let current = initial
  let improved = false
  const trace: RepairStep<Issue>[] = []

  let currentDiag = await diagnose(current, { signal })
  const initialDiagnosis = currentDiag
  let finalDiagnosis = currentDiag

  for (let step = 1; step <= maxSteps; step++) {
    signal?.throwIfAborted()
    if (currentDiag.missing || currentDiag.issue === 'none') break

    const before = currentDiag
    const issue = before.issue as Issue
    const attempts: RepairAttempt<Issue>[] = []
    let accepted: RepairStep<Issue>['accepted']

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      signal?.throwIfAborted()
      const candidate = await mutate(current, issue, attempt)
      if (!candidate) break

      signal?.throwIfAborted()
      const rawCheck = await check(candidate.state, { signal })
      const checked: CheckResult = typeof rawCheck === 'boolean' ? { ok: rawCheck } : rawCheck
      if (!checked.ok) {
        attempts.push({
          label: candidate.label,
          accepted: false,
          checkOk: false,
          reason: checked.reason ?? 'failed hard check',
        })
        continue
      }

      signal?.throwIfAborted()
      const after = await diagnose(candidate.state, { signal })
      if (after.missing) {
        attempts.push({
          label: candidate.label,
          accepted: false,
          checkOk: true,
          reason: 'diagnosis missing or refused',
          after,
        })
        continue
      }

      if (shouldAccept(before, after)) {
        attempts.push({
          label: candidate.label,
          accepted: true,
          checkOk: true,
          reason: 'defect probability reduced',
          after,
        })
        current = candidate.state
        currentDiag = after
        finalDiagnosis = after
        improved = true
        accepted = { label: candidate.label, after }
        break
      }

      attempts.push({
        label: candidate.label,
        accepted: false,
        checkOk: true,
        reason: 'did not reduce defect probability',
        after,
      })
    }

    trace.push({ step, before, attempts, ...(accepted && { accepted }) })
    if (!accepted) break
  }

  return { state: current, improved, steps: trace.length, initialDiagnosis, finalDiagnosis, trace }
}
