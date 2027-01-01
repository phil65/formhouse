#!/usr/bin/env bun
/**
 * Opt-in live no-op stability check for Critique-Guided Local Repair against OpenRouter (`~typesafe/jev-latest`).
 * Runs `repairLoop` with a strict no-op `mutate` (returning an identical copy) and verifies 0 false accepts.
 *
 *   OPENROUTER_API_KEY=... bun scripts/repair-noop.ts
 *   OPENROUTER_API_KEY=... bun scripts/repair-noop.ts --runs 12 --samples 3 --min-drop 0.1
 */
import { parseArgs } from 'node:util'
import {
  DEFAULT_DIAGNOSE_SAMPLES,
  DEFAULT_MIN_DROP,
  type Decide,
  diagnoseWithDecide,
  type PlaceAnswer,
  repairLoop,
} from '../src/scenery/index'

const { values: args } = parseArgs({
  args: Bun.argv.slice(2),
  options: {
    runs: { type: 'string', default: '12' },
    samples: { type: 'string', default: String(DEFAULT_DIAGNOSE_SAMPLES) },
    'min-drop': { type: 'string', default: String(DEFAULT_MIN_DROP) },
    'max-attempts': { type: 'string', default: '3' },
    model: { type: 'string', default: '~typesafe/jev-latest' },
  },
})

const apiKey = process.env.OPENROUTER_API_KEY
if (!apiKey) {
  throw new Error('OPENROUTER_API_KEY is required: OPENROUTER_API_KEY=... bun scripts/repair-noop.ts')
}

const runs = Number(args.runs)
const samples = Number(args.samples)
const minDrop = Number(args['min-drop'])
const maxAttempts = Number(args['max-attempts'])

const SAMPLE_STATE = [
  'A brownstone city with 20 houses, 2 avenues, 3 streets, no landmark, no trees, and no square furnishings.',
  'Layout measures: 20 houses across 4 blocks, 0 parks, 0 landmarks.',
].join('\n')

const CRITERIA = {
  bare_square: 'The central square feels bare or lifeless, lacking a focal feature, market activity, or lively fronts.',
  monotonous_street: 'The streets look repetitive or monotonous, with too many similar houses in a row.',
  weak_landmark: 'The place lacks a distinct landmark or focal building to anchor its skyline and orientation.',
  too_sparse: 'The settlement feels too sparse, empty, or scattered with too few houses or trees.',
  too_dense: 'The settlement feels overcrowded or overly dense with too little open space or breathing room.',
  none: 'No major urban or scenery defect stands out; the place feels balanced and varied.',
} as const

type Issue = Exclude<keyof typeof CRITERIA, 'none'>

let apiCalls = 0
let totalCost = 0
const observedProbs: number[] = []

const decide: Decide = async (request, { signal }) => {
  apiCalls++
  const response = await fetch('https://openrouter.ai/api/v1/decisions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: args.model, ...request }),
    signal: signal ?? AbortSignal.timeout(60_000),
  })
  if (!response.ok) throw new Error(`${response.status}: ${(await response.text()).slice(0, 600)}`)
  const said = (await response.json()) as { answers: Record<string, PlaceAnswer>; usage?: { cost?: number } }
  totalCost += said.usage?.cost ?? 0
  return said
}

let falseAccepts = 0
let maxObservedDrop = 0

for (let i = 1; i <= runs; i++) {
  const res = await repairLoop<{ state: string }, Issue>({
    initial: { state: SAMPLE_STATE },
    maxSteps: 1,
    maxAttempts,
    minDrop,
    diagnose: async (current, { signal }) => {
      const diag = await diagnoseWithDecide<Issue>({
        state: current.state,
        instructions:
          'Inspect this settlement. What is the single biggest scenery or urban composition defect, if any?',
        criteria: CRITERIA,
        decide,
        samples,
        signal,
      })
      if (!diag.missing) observedProbs.push(diag.probability)
      return diag
    },
    mutate: (current) => ({ label: 'no-op copy', state: { ...current } }),
    check: () => true,
  })

  const step = res.trace[0]
  if (step) {
    const issue = step.before.issue
    const beforeProb = step.before.probabilities[issue] ?? step.before.probability
    for (const attempt of step.attempts) {
      const afterProb = attempt.after?.probabilities[issue]
      if (afterProb !== undefined) maxObservedDrop = Math.max(maxObservedDrop, beforeProb - afterProb)
    }
  }
  if (res.improved) falseAccepts++
  console.log(
    `run ${i}/${runs}: initial=${res.initialDiagnosis?.issue}(${res.initialDiagnosis?.probability}) improved=${res.improved}`,
  )
}

const minP = observedProbs.length ? Math.min(...observedProbs) : 0
const maxP = observedProbs.length ? Math.max(...observedProbs) : 0
console.log(
  `\nSummary (${args.model}, samples=${samples}, minDrop=${minDrop}, maxAttempts=${maxAttempts}):\n` +
    `  false accepts: ${falseAccepts}/${runs}\n` +
    `  max observed no-op drop: ${Math.round(maxObservedDrop * 10000) / 10000}\n` +
    `  top-issue probability range: ${minP}..${maxP}\n` +
    `  API calls: ${apiCalls}, cost: $${totalCost.toFixed(6)}`,
)

if (falseAccepts > 0) process.exit(1)
