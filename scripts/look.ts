#!/usr/bin/env bun
/**
 * Makes a place, a home or a room of a sentence, and the look it has, as two files one reads, changes and commits.
 *
 *   bun scripts/look.ts "A gold rush town in a desert, abandoned for ten years" -o out/gold-rush
 *   bun scripts/look.ts "A family house with three children" --as home -o out/family
 *   bun scripts/look.ts "A student's room" --as room --size 3.6x4.2 -o out/student
 *
 * `placeFrom`, `homeFrom` and `roomFrom` do the work; this has the command line, the files, and asks a decision model (OpenRouter,
 * `OPENROUTER_API_KEY`): see docs/weights.md. The sentence goes to OpenRouter and to who runs the model: nothing private. A home and a
 * room become the file of a house, the room by itself in one of this size.
 */
import { parseArgs } from 'node:util'
import type { Look, P2 } from '../src/house/schema'
import { shellHouse } from '../src/house/shell'
import { type Decide, growPlan, homeFrom, type PlaceAnswer, placeFrom, roomFrom } from '../src/scenery/index'

const { values: args, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    as: { type: 'string', default: 'place' },
    size: { type: 'string', default: '4.4x4.8' },
    seed: { type: 'string', default: '1' },
    model: { type: 'string', default: '~typesafe/jev-latest' },
  },
})
// One line, in a comment and in the look.
const sentence = positionals[0]?.replace(/\s+/g, ' ').trim()
if (!sentence || !args.out || !['place', 'home', 'room'].includes(args.as))
  throw new Error('bun scripts/look.ts "A quiet mountain village with an inn" [--as home|room] -o out/mountain')

const { out } = args
const options = { seed: Number(args.seed) }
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

const lookFile = `${out.split('/').at(-1)!}.look.json`
const writeLook = (look: Look) => {
  const about = sentence.length > 140 ? `${sentence.slice(0, 139)}…` : sentence
  return Bun.write(`${out}.look.json`, `${JSON.stringify({ meta: { about }, ...look }, null, 2)}\n`)
}
const writeHouse = (house: object) => Bun.write(`${out}.house.json`, `${JSON.stringify(house, null, 2)}\n`)

async function place() {
  const { scenery, look, weights, missing } = await placeFrom(sentence!, decide, options)
  const { style, layout, landmark } = weights
  const file = { ...scenery, look: lookFile }
  const yaml = `# ${sentence}\n# Made by scripts/look.ts of what ${args.model} said: all of it is there to be changed.\n${Bun.YAML.stringify(file, null, 2)}\n`
  await Bun.write(`${out}.scenery.yaml`, yaml)
  await writeLook(look)
  console.log(`${yaml}\n${JSON.stringify(look.values)}`)
  const outside = Object.entries(answers).flatMap(([key, { noul }]) =>
    key.startsWith('outside_') ? [[key.slice(8), noul]] : [],
  )
  console.log('outside', JSON.stringify(Object.fromEntries(outside)))
  console.log('styles', JSON.stringify(style), 'layouts', JSON.stringify(layout), 'landmarks', JSON.stringify(landmark))
  return missing
}

async function home() {
  const { wishes, look, weights, missing } = await homeFrom(sentence!, decide, options)
  const { house, problems } = growPlan(wishes)
  await writeHouse({ ...house, name: sentence, look: lookFile })
  await writeLook(look)
  for (const { message } of problems) console.log(message)
  console.log(
    `wishes ${JSON.stringify(wishes)}\nlook ${JSON.stringify(look.values)}\nweights ${JSON.stringify(weights)}`,
  )
  return missing
}

async function room() {
  const { room: made, weights, missing } = await roomFrom(sentence!, decide, options)
  const size = args.size.split('x').map(Number) as P2
  const house = shellHouse(sentence!, { size })
  const [floor] = house.floors
  const [, east, north] = floor!.walls
  const window = { type: 'window' as const, width: 1.2, height: 1.3, sill: 0.9 }
  north!.openings = (size[0] < 3.2 ? [0.5] : [0.3, 0.7]).map((share, i) => ({
    ...window,
    id: `window-${i + 1}`,
    at: size[0] * share,
  }))
  east!.openings = [{ ...window, id: 'window-3', at: size[1] * 0.6 }]
  Object.assign(floor!.rooms[0]!, { ...made, look: lookFile })
  await writeHouse(house)
  await writeLook(made.look)
  console.log(`room ${JSON.stringify(made)}\nweights ${JSON.stringify(weights)}`)
  return missing
}

const missing = await { place, home, room }[args.as as 'place']()
console.log(`${Object.keys(answers).length} questions, ${cost} dollars`)
if (missing.length) console.log('without an answer:', missing.join(', '))
