#!/usr/bin/env bun
/**
 * Makes a place of a sentence: a scenery and the look it has, as two files one reads, changes and commits.
 *
 *   bun scripts/look.ts "A gold rush town in a desert, abandoned for ten years" -o out/gold-rush
 *
 * A decision model (OpenRouter, `OPENROUTER_API_KEY`) says how well each choice fits, and that is how often it is there: see
 * docs/weights.md. Only this script asks anybody. The sentence goes to OpenRouter and to who runs the model: nothing private.
 */
import { parseArgs } from 'node:util'
import { lookIn } from '../src/house/look'
import { standardPieces } from '../src/props/standard'
import { checkScenery } from '../src/scenery/check'
import { CLIMATES } from '../src/scenery/climate'
import { TREE_SEASONS } from '../src/scenery/foliage'
import { SHIPPED } from '../src/scenery/styles/index'
import { USE_NAMES, USES } from '../src/scenery/uses'

type Question =
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'noul'; instructions: string }
type Answer = { noul?: number; probabilities?: Record<string, number> }
type Weights = Record<string, number>

/** From here on the sentence says it, and the word of a style's own default no longer counts. */
const SURE = 0.6
/** Options that are a matter of taste; the others say what a thing does, and the rooms know that. */
const TASTE = ['era', 'cloth', 'cover', 'back', 'top', 'handles', 'foot', 'shadeShape', 'pot', 'pattern', 'motif']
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
/** A small square in the middle, the street through it, and two short ways that leave it. */
const MAIN_STREET = {
  frontage: 'row',
  square: [[-9, -7], [9, -7], [9, 7], [-9, 7]],
  ways: [
    { name: 'Main Street', is: 'street', wide: 13, line: [[-9, 0], [-88, 0]] },
    { name: 'East Main', is: 'street', wide: 13, line: [[9, 0], [88, 0]] },
    { name: 'Depot Road', wide: 7, line: [[-36, 0], [-36, 44]] },
    { name: 'Mill Lane', wide: 6, line: [[38, 0], [38, 46]] },
  ],
} // prettier-ignore
/** How a place can be laid out, and the field that says so. */
const LAYOUTS: Record<string, [string, Record<string, unknown>]> = {
  village: ['a village: houses around a square and along a few winding ways', { village: { houses: 45 } }],
  city: ['a city of blocks between straight streets', { city: {} }],
  'main-street': [
    'one long, wide main street with buildings on both sides, and hardly another way',
    { layout: MAIN_STREET },
  ],
  'old-town': ['a dense old town that has grown over centuries around a market', { layout: 'old-town' }],
  canals: ['a town of canals with quays and bridges', { layout: 'canals' }],
  'hill-town': ['a town on a steep hill, with a winding road and stairs', { layout: 'hill-town' }],
  medina: ['a dense maze of narrow lanes and blind alleys between houses', { layout: 'medina' }],
  'garden-suburb': ['a suburb of curved streets with gardens', { layout: 'garden-suburb' }],
}
const HORIZONS = { mountains: 'mountains', none: 'open land or the sea' }
const WATER = { none: 'no water', river: 'a river', sea: 'the sea', lake: 'a lake' }
const GROUND = { meadow: 'grass', beach: 'sand by the sea', heath: 'heath and moor', desert: 'desert', snow: 'snow' }

/** What stands outside goes by the time and by who is there. */
const OUTSIDE = {
  cars: 'Cars drive in these streets.',
  stalls: 'There is an open-air market with stalls.',
  lamps: 'Its streets are lit by lamps at night.',
  fields: 'Farmers here grow something in fields around the place.',
  unpaved: 'Its streets are of bare earth or sand, without any paving.',
}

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

const choice = (what: string, criteria: Record<string, string>): Question => ({
  type: 'choice',
  instructions: `${what}: which fits this place best?`,
  criteria,
})
const same = (names: readonly string[]) => Object.fromEntries(names.map((name) => [name, name]))

/** Each option of taste once, with all that pieces say about it. */
async function tasteQuestions(): Promise<Record<string, Question>> {
  const found = new Map<string, { names: string[]; about: string }>()
  for (const { about, options } of await standardPieces())
    for (const [name, one] of Object.entries(options.properties)) {
      const names = (one as { enum?: unknown[] }).enum?.filter((n) => typeof n === 'string' && n !== 'auto') as string[]
      if (!TASTE.includes(name) || !names?.length || found.has(name)) continue
      found.set(name, { names, about: `${about}. ${one.description ?? name}` })
    }
  return Object.fromEntries([...found].map(([name, { names, about }]) => [`taste_${name}`, choice(about, same(names))]))
}

const isLandmark = ([, { meta }]: [string, (typeof SHIPPED)[string]]) => meta.roles.includes('landmark')
const styles = Object.entries(SHIPPED).filter((one) => !isLandmark(one))
const landmarks = Object.entries(SHIPPED).filter(isLandmark)
const questions: Record<string, Question> = {
  style: choice('What the houses look like', Object.fromEntries(styles.map(([name, { meta }]) => [name, meta!.about!]))),
  layout: choice('How it is laid out', Object.fromEntries(Object.entries(LAYOUTS).map(([name, [about]]) => [name, about]))),
  landmark: choice('The one large building that everybody knows it by', { ...Object.fromEntries(landmarks.map(([name, { meta }]) => [name, meta.about])), none: 'no such building' }),
  climate: choice('The climate, and so what grows there', same(CLIMATES)),
  ground: choice('What the place lies on', GROUND),
  water: choice('The water beside it', WATER),
  horizon: choice('What one sees far away', HORIZONS),
  season: choice('The season', same(TREE_SEASONS)),
  ...Object.fromEntries(Object.entries(COLORS).map(([name, [what, all]]) => [`color_${name}`, choice(what, Object.fromEntries(Object.entries(all).map(([hex, word]) => [hex.slice(1), word])))])),
  ...Object.fromEntries(Object.entries(OUTSIDE).map(([name, instructions]) => [`outside_${name}`, { type: 'noul', instructions }])),
  ...(await tasteQuestions()),
  ...Object.fromEntries(USE_NAMES.map((name) => [`use_${name}`, { type: 'noul', instructions: `In this place there is a ${USES[name].name.toLowerCase()} that is open.` }])),
} // prettier-ignore

let cost = 0
/** What the model says to each question, or an error where one can't use it. */
async function asked(questions: Record<string, Question>): Promise<Record<string, Answer>> {
  const response = await fetch('https://openrouter.ai/api/v1/decisions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: args.model, state: sentence, questions }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) throw new Error(`${response.status}: ${(await response.text()).slice(0, 600)}`)
  const { answers, usage } = (await response.json()) as { answers: Record<string, Answer>; usage?: { cost?: number } }
  cost += usage?.cost ?? Number.NaN
  for (const [key, question] of Object.entries(questions)) {
    const { noul, probabilities = {} } = answers?.[key] ?? {}
    const isRight =
      question.type === 'noul'
        ? typeof noul === 'number' && noul >= 0 && noul <= 1
        : Object.entries(probabilities).some(([, p]) => p >= 0.05) &&
          Object.keys(probabilities).every((name) => Object.hasOwn(question.criteria, name))
    if (!isRight) throw new Error(`no answer to "${key}" one can use: ${JSON.stringify(answers?.[key])}`)
  }
  return answers
}
const answers = await asked(questions)

/** Of 100 how often each; what is there less often than once in 20 is left out. */
function weightsOf(key: string, nameOf = (name: string) => name): Weights {
  const all = Object.entries(answers[key]!.probabilities!).sort((a, b) => b[1] - a[1])
  return Object.fromEntries(all.filter(([, p]) => p >= 0.05).map(([name, p]) => [nameOf(name), Math.round(p * 100)]))
}
const best = (key: string) => Object.keys(weightsOf(key))[0]!
/** One that is always there needs no weight. */
const plain = (weights: Weights) => (Object.keys(weights).length === 1 ? Object.keys(weights)[0]! : weights)
const under = (prefix: string) => Object.keys(questions).filter((key) => key.startsWith(prefix))

const values = Object.fromEntries([
  ...under('taste_').map((key) => [key.slice(6), plain(weightsOf(key))]),
  ...under('color_').map((key) => [key.slice(6), plain(weightsOf(key, (hex) => `#${hex}`))]),
])
const uses = Object.fromEntries(
  under('use_').flatMap((key) => {
    const often = Math.round(answers[key]!.noul! * 10)
    return often > 2 ? [[key.slice(4), often]] : []
  }),
)
const isThere = (key: string) => answers[`outside_${key}`]!.noul! >= 0.5
const outside = {
  // Without cars there is nothing of what a street of today has.
  ...(!isThere('cars') && { cars: 0, signals: false, pavements: false }),
  stalls: Math.round(answers.outside_stalls!.noul! * 4),
  lamps: isThere('lamps'),
  fields: isThere('fields'),
}
const name = args.out.split('/').at(-1)!
const style = best('style')
/** What only this style has to set, in words: in what state its houses are, or how they stand. */
const settings = Object.fromEntries(
  Object.entries(SHIPPED[style]!.options as Record<string, { enum?: readonly string[]; description?: string }>).flatMap(
    ([key, { enum: words, description = key }]): [string, Question][] =>
      words ? [[`option_${key}`, choice(description, same(words))]] : [],
  ),
)
if (Object.keys(settings).length) Object.assign(answers, await asked(settings))
const options = Object.fromEntries(
  Object.keys(settings).flatMap((key) => {
    const { probabilities = {} } = answers[key]!
    const word = best(key)
    // The style has a default of its own: only what the sentence really says.
    const name = key.slice(7)
    const isUsual = SHIPPED[style]!.options[name]!.default === word
    return probabilities[word]! >= SURE && !isUsual ? [[name, word]] : []
  }),
)
const [water, horizon] = [best('water'), best('horizon')]
const laid = LAYOUTS[best('layout')]![1]
const scenery = {
  style,
  ...(Object.keys(options).length && { options }),
  seed: Number(args.seed),
  ...laid,
  // Only a layout keeps a site for one.
  ...(typeof laid.layout === 'string' && best('landmark') !== 'none' && { landmark: best('landmark') }),
  climate: best('climate'),
  ground: {
    kind: best('ground'),
    ...(isThere('unpaved') && { unpaved: true }),
    ...(horizon !== 'none' && { horizon }),
  },
  water,
  trees: { season: best('season') },
  ...(Object.keys(uses).length && { uses }),
  outside,
  look: `${name}.look.json`,
}
const [wrong] = checkScenery(scenery)
if (wrong) throw new Error(`what came of it is no scenery: ${wrong.message}`)
const about = sentence.length > 140 ? `${sentence.slice(0, 139)}…` : sentence
const look = `${JSON.stringify({ meta: { about }, values }, null, 2)}\n`
const [odd] = lookIn(look).wrong
if (odd) throw new Error(`what came of it is no look: ${odd.message}`)
const yaml = `# ${sentence}\n# Made by scripts/look.ts of what ${args.model} said: all of it is there to be changed.\n${Bun.YAML.stringify(scenery, null, 2)}\n`
await Bun.write(`${args.out}.scenery.yaml`, yaml)
await Bun.write(`${args.out}.look.json`, look)
console.log(`${yaml}\n${JSON.stringify(values)}\n${Object.keys(answers).length} questions, ${cost} dollars`)
console.log(
  'outside',
  JSON.stringify(Object.fromEntries(under('outside_').map((key) => [key.slice(8), answers[key]?.noul]))),
)
console.log(
  'styles',
  JSON.stringify(weightsOf('style')),
  'layouts',
  JSON.stringify(weightsOf('layout')),
  'landmarks',
  JSON.stringify(weightsOf('landmark')),
)
