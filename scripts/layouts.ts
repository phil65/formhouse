/**
 * Street plans in numbers: a line for each seed of a scenery, to work on how places are laid out.
 *
 *   bun scripts/layouts.ts out/old.scenery.yaml --seeds 10 --keep out/before.json
 *   bun scripts/layouts.ts out/old.scenery.yaml --seeds 10 --against out/before.json
 *
 * What is kept has the ways and plots, too: formshot draws them under a map with `{view: layout, before: before.json}`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import type { P2 } from '../src/index.js'
import { growScenery, measureLayout, measureLine, type Measures, type Plot, type Way } from '../src/scenery/index.js'

type Kept = Record<string, { measures: Measures; ways: Pick<Way, 'id' | 'line'>[]; plots: Plot[] }>

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: { seeds: { type: 'string', default: '10' }, keep: { type: 'string' }, against: { type: 'string' } },
})
const [file] = positionals
if (!file) throw new Error('Name a scenery: bun scripts/layouts.ts out/old.scenery.yaml')
const scenery = Bun.YAML.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
const before: Kept = values.against ? JSON.parse(readFileSync(values.against, 'utf8')) : {}
const kept: Kept = {}

/** Numbers one after the other, `walk` has two. */
const numbersOf = (measures: Measures) =>
  Object.entries(measures).flatMap(([name, value]: [string, number | P2]) =>
    Array.isArray(value)
      ? value.map((one, i) => [`${name}${i ? ' most' : ''}`, one] as const)
      : [[name, value] as const],
  )

for (let seed = 1; seed <= Number(values.seeds); seed++) {
  const began = performance.now()
  const { grown, problems, used } = await growScenery({ ...scenery, seed }, { only: 'layout' })
  const took = Math.round(performance.now() - began)
  if (!grown) throw new Error(problems.map(({ message }) => message).join('\n'))
  const measures = measureLayout(grown, new Set(used))
  kept[seed] = { measures, ways: grown.ways.map(({ id, line }) => ({ id, line })), plots: grown.plots }
  console.log(`seed ${seed}: ${measureLine(measures)}; ${took} ms`)
  for (const { message } of problems) console.log(`  ${message}`)
  const old = before[seed]
  if (!old) continue
  const was = new Map(numbersOf(old.measures))
  const changed = numbersOf(measures).filter(([name, value]) => was.get(name) !== value)
  if (changed.length)
    console.log(`  before: ${changed.map(([name, value]) => `${name} ${was.get(name)} -> ${value}`).join(', ')}`)
}
const all = Object.values(kept).map(({ measures }) => numbersOf(measures))
const middle = all[0]!.map(([name], i) => {
  const list = all.map((one) => one[i]![1]).sort((a, b) => a - b)
  return `${name} ${list[Math.floor(list.length / 2)]} (${list[0]} to ${list.at(-1)})`
})
console.log(`all: ${middle.join(', ')}`)
if (values.keep) writeFileSync(values.keep, JSON.stringify(kept))
