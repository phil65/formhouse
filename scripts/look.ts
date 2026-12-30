#!/usr/bin/env bun
/**
 * Makes a place of a sentence: a scenery and the look it has, as two files one reads, changes and commits.
 *
 *   bun scripts/look.ts "A gold rush town in a desert, abandoned for ten years" -o out/gold-rush
 *
 * `placeFrom` does the work; this has the command line, the files, and asks a decision model (OpenRouter,
 * `OPENROUTER_API_KEY`): see docs/weights.md. The sentence goes to OpenRouter and to who runs the model: nothing private.
 */
import { parseArgs } from 'node:util'
import { type Decide, type PlaceAnswer, placeFrom } from '../src/scenery/index'

const { values: args, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    seed: { type: 'string', default: '1' },
    model: { type: 'string', default: '~typesafe/jev-latest' },
  },
})
// One line, in a comment and in the look.
const sentence = positionals[0]?.replace(/\s+/g, ' ').trim()
if (!sentence || !args.out)
  throw new Error('bun scripts/look.ts "A quiet mountain village with an inn" -o out/mountain')

let cost = 0
const answers: Record<string, PlaceAnswer> = {}
const decide: Decide = async (request) => {
  const response = await fetch('https://openrouter.ai/api/v1/decisions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: args.model, ...request }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) throw new Error(`${response.status}: ${(await response.text()).slice(0, 600)}`)
  const said = (await response.json()) as { answers: Record<string, PlaceAnswer>; usage?: { cost?: number } }
  cost += said.usage?.cost ?? Number.NaN
  Object.assign(answers, said.answers)
  return said
}

const { scenery, look, weights, missing } = await placeFrom(sentence, decide, { seed: Number(args.seed) })
const { style, layout, landmark } = weights
const about = sentence.length > 140 ? `${sentence.slice(0, 139)}…` : sentence
const file = { ...scenery, look: `${args.out.split('/').at(-1)!}.look.json` }
const yaml = `# ${sentence}\n# Made by scripts/look.ts of what ${args.model} said: all of it is there to be changed.\n${Bun.YAML.stringify(file, null, 2)}\n`
await Bun.write(`${args.out}.scenery.yaml`, yaml)
await Bun.write(`${args.out}.look.json`, `${JSON.stringify({ meta: { about }, ...look }, null, 2)}\n`)
console.log(`${yaml}\n${JSON.stringify(look.values)}\n${Object.keys(answers).length} questions, ${cost} dollars`)
const outside = Object.entries(answers).flatMap(([key, { noul }]) =>
  key.startsWith('outside_') ? [[key.slice(8), noul]] : [],
)
console.log('outside', JSON.stringify(Object.fromEntries(outside)))
console.log('styles', JSON.stringify(style), 'layouts', JSON.stringify(layout), 'landmarks', JSON.stringify(landmark))
if (missing.length) console.log('without an answer:', missing.join(', '))
