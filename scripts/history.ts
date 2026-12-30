/**
 * Lets a finished town age: rules in order, year by year, each of which sees what those before it did to the neighbours. What
 * comes out are ordinary `changes` by plot. See docs/generators.md.
 *
 *   bun scripts/history.ts examples/frontier.scenery.yaml -o out/old.scenery.yaml --years 30
 *   bun scripts/history.ts examples/frontier.scenery.yaml -o out/scattered.scenery.yaml --years 30 --scatter
 *
 * To compare, `--scatter` deals the same outcomes out to plots by chance, and `--graded` the worse ones further out, both without a
 * word about neighbours. Only for a style with a `condition`, such as `frontier`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { lookIn } from '../src/house/look.js'
import { corners, farFrom, meet, onPlan } from '../src/scenery/box.js'
import { chance, mm, reach } from '../src/scenery/dice.js'
import { lastOf, toldOf } from '../src/scenery/districts.js'
import { nearestOn } from '../src/scenery/ground.js'
import {
  type Grown,
  growScenery,
  type Plot,
  type PlotChange,
  type Scenery,
  styleOptions,
} from '../src/scenery/index.js'

const CONDITIONS = ['kept', 'weathered', 'abandoned'] as const
type Condition = (typeof CONDITIONS)[number]

interface Place {
  plot: Plot
  condition: Condition
  lived: boolean
  /** Years since somebody left or it last got worse. */
  since: number
  gone: boolean
  /** 0 at the square, 1 at the far end of the town. */
  far: number
  beside: Place[]
  /** The author has said how it looks, or it is of another style. */
  settled: boolean
  /** The author has said something about it, its way or its block: it is no gap. */
  stays: boolean
}

interface Rule {
  says: string
  /** The chance in a year where all speaks for it. */
  weight: number
  /** How much speaks for it at a place, from 0 to 1. */
  when(place: Place): number
  then(place: Place): void
}

const share = ({ beside }: Place, is: (other: Place) => boolean) =>
  beside.length ? beside.filter(is).length / beside.length : 0
const isEmpty = (place: Place) => !place.lived
const isRuin = ({ gone, condition }: Place) => gone || condition === 'abandoned'
const leave = (place: Place) => Object.assign(place, { lived: false, since: 0 })
const worse = (place: Place) => {
  place.condition = place.condition === 'kept' ? 'weathered' : 'abandoned'
  place.since = 0
}

const RULES: Rule[] = [
  {
    says: 'People leave the far ends of the town first.',
    weight: 0.08,
    when: ({ lived, far }) => (lived ? far * far : 0),
    then: leave,
  },
  {
    says: 'Nobody stays long beside an empty house.',
    weight: 0.12,
    when: (place) => (place.lived ? share(place, isEmpty) : 0),
    then: leave,
  },
  {
    says: 'Somebody always comes back to the square.',
    weight: 0.3,
    when: (place) => (isEmpty(place) && !isRuin(place) ? (1 - place.far) * share(place, ({ lived }) => lived) : 0),
    then: (place) => Object.assign(place, { lived: true, condition: 'kept' }),
  },
  {
    says: 'Empty houses lose their paint, and then their windows.',
    weight: 0.25,
    when: (place) => (isEmpty(place) && !isRuin(place) && place.since >= 2 ? 1 : 0),
    then: worse,
  },
  {
    says: 'Nobody paints a house beside a ruin.',
    weight: 0.2,
    when: (place) => (place.lived && place.condition === 'kept' ? share(place, isRuin) : 0),
    then: worse,
  },
  {
    says: 'Empty houses are left to fall down here.',
    weight: 0.1,
    when: (place) => (!place.stays && isRuin(place) && isEmpty(place) && place.since >= 5 ? 1 : 0),
    then: (place) => (place.gone = true),
  },
]

/** Next to it, across the way, or round the corner; not those behind it, whose fronts are far off. */
function isBeside(a: Plot, b: Plot): boolean {
  const [p, q] = [a, b].map((plot) => onPlan(plot, [0, -plot.half[1]])) as [Plot['at'], Plot['at']]
  if (reach(p[0] - q[0], p[1] - q[1]) < a.half[0] + b.half[0] + 8) return true
  const turn = Math.abs(a.rotation - b.rotation) % 180
  return turn > 45 && turn < 135 && meet(a, b, 4)
}

/** Nearer than this to the paving a plot is at the square: houses stand back a little, and not all the same. */
const AT_SQUARE = 3
/** How far a plot is from the edge of the square, 0 there. */
function awayFrom({ square }: Grown, plot: Plot): number {
  const rim = [...square, square[0]!]
  const far = [...corners(plot).map((p) => nearestOn(rim, p).far), ...square.map((p) => farFrom(plot, p))]
  return Math.max(0, Math.min(...far) - AT_SQUARE)
}

/** The town as it is before, with everybody at home. */
async function townOf(scenery: Scenery, read: (name: string) => string | null): Promise<Place[]> {
  const { schema } = await styleOptions(scenery.style)
  if (!schema?.properties.condition) throw new Error(`The style "${scenery.style}" has no option "condition"`)
  const start = (scenery.options?.condition ?? 'kept') as Condition
  if (start === 'abandoned') throw new Error('Everybody has left already: begin with options: { condition: kept }')
  // Only options are stronger than a look, and those written here would hide what it says.
  const inLook = ({ look }: Pick<Scenery, 'look'>) =>
    (typeof look === 'string' ? lookIn(read(look) ?? '{}').look : look)?.values?.condition !== undefined
  const { grown, problems, used = [] } = await growScenery(scenery, { only: 'layout', read })
  if (!grown) throw new Error(problems.map(({ message }) => message).join('\n'))
  for (const { message } of problems) console.log(`  ${message}`)
  const away = new Map(grown.plots.map((plot) => [plot.id, awayFrom(grown, plot)]))
  const furthest = Math.max(1, ...used.map((id) => away.get(id)!))
  const places = used.map((id): Place => {
    const plot = grown.plots.find((one) => one.id === id)!
    const told = toldOf(scenery, plot)
    const other = !!plot.site || !!lastOf(told, 'house') || (lastOf(told, 'from') ?? scenery.style) !== scenery.style
    if (!other && scenery.options?.condition === undefined && [scenery, ...told.map((one) => one.change)].some(inLook))
      throw new Error(`A look says the condition of ${id}: say it in options, there or for the whole place`)
    const said = told.findLast(({ change }) => change.options?.condition !== undefined)?.change.options?.condition
    const condition = (said ?? start) as Condition
    return {
      plot,
      condition,
      lived: condition !== 'abandoned',
      since: 0,
      gone: false,
      far: mm(away.get(id)! / furthest),
      beside: [],
      settled: other || said !== undefined,
      stays: other || told.length > 0,
    }
  })
  for (const place of places) place.beside = places.filter((one) => one !== place && isBeside(one.plot, place.plot))
  return places
}

function age(places: Place[], seed: number, years: number): void {
  for (let year = 1; year <= years; year++) {
    for (const place of places) place.since++
    for (const [i, { weight, when, then }] of RULES.entries())
      for (const place of places)
        if (!place.settled && !place.gone && chance(seed, 'history', year, i, place.plot.id) < weight * when(place))
          then(place)
  }
}

/** By chance alone, or by how far out they are with some chance in it. */
const DEALS = {
  scatter: (_: Place, die: number) => die,
  graded: ({ far }: Place, die: number) => far + 0.4 * die,
}

/**
 * The same outcomes on other plots, as many of each condition and as many gaps. Trades aren't counted: there may be a baker more or
 * less than in the history.
 */
function dealt(places: Place[], seed: number, how: keyof typeof DEALS): void {
  const inTurn = (list: Place[], what: string) =>
    list
      .map((place) => ({ place, at: DEALS[how](place, chance(seed, how, what, place.plot.id)) }))
      .sort((a, b) => a.at - b.at)
      .map(({ place }) => place)
  const free = places.filter(({ settled }) => !settled)
  const conditions = free.flatMap(({ gone, condition }) => (gone ? [] : [CONDITIONS.indexOf(condition)])).sort()
  const open = free.filter(({ stays }) => !stays)
  const standing = open.length - (free.length - conditions.length)
  for (const [i, place] of inTurn(open, 'gone').entries()) place.gone = i >= standing
  const left = free.filter(({ gone }) => !gone)
  for (const [i, place] of inTurn(left, 'condition').entries()) place.condition = CONDITIONS[conditions[i]!]!
}

/** What the author says is laid over it. */
function agedOf(scenery: Scenery, places: Place[]): Scenery {
  const start = scenery.options?.condition ?? 'kept'
  const changes = { ...scenery.changes }
  for (const { plot, condition, gone, settled } of places) {
    if (settled || (!gone && condition === start)) continue
    const own = changes[plot.id] as PlotChange | undefined
    changes[plot.id] = gone ? 'none' : { ...own, options: { condition, ...own?.options } }
  }
  if (Object.keys(changes).length > 200) throw new Error('More than 200 changes: take a smaller town')
  // Each `none` would bring one more house at the end of the town. A landmark isn't counted.
  const houses = places.filter(({ gone, plot }) => !gone && !plot.site).length
  const { changes: _, ...rest } = scenery
  const { layout, city, village } = rest
  return {
    ...rest,
    options: { ...scenery.options, condition: start },
    ...(layout && { layout: { ...(typeof layout === 'string' ? { kind: layout } : layout), houses } }),
    ...(city && { city: { ...city, houses } }),
    ...(village && { village: { ...village, houses } }),
    ...(Object.keys(changes).length && { changes }),
  }
}

const keyOf = (key: string) => (/^[a-z][\w-]*$/i.test(key) ? key : JSON.stringify(key))
const flow = (value: unknown): string =>
  Array.isArray(value)
    ? `[${value.map(flow).join(', ')}]`
    : value && typeof value === 'object'
      ? `{ ${Object.entries(value)
          .map(([key, one]) => `${keyOf(key)}: ${flow(one)}`)
          .join(', ')} }`
      : Bun.YAML.stringify(value)
const textOf = (scenery: Scenery) =>
  Object.entries(scenery)
    .map(([key, value]) =>
      key === 'changes' || key === 'layout'
        ? `${key}:\n${Object.entries(value as object)
            .map(([id, one]) =>
              id === 'ways' && Array.isArray(one)
                ? `  ${id}:\n${one.map((way) => `    - ${flow(way)}\n`).join('')}`
                : `  ${keyOf(id)}: ${flow(one)}\n`,
            )
            .join('')}`
        : `${key}: ${flow(value)}\n`,
    )
    .join('')

function measured(places: Place[]): string {
  const state = ({ gone, condition }: Place) => (gone ? 'gone' : condition)
  const counts = [...CONDITIONS, 'gone'].map((one) => `${places.filter((p) => state(p) === one).length} ${one}`)
  return counts.join(', ')
}

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    years: { type: 'string', default: '30' },
    seed: { type: 'string' },
    scatter: { type: 'boolean', default: false },
    graded: { type: 'boolean', default: false },
  },
})
const [file] = positionals
const years = Number(values.years)
if (!file || !values.out || !Number.isInteger(years) || years < 1 || years > 200)
  throw new Error(
    'bun scripts/history.ts town.scenery.yaml -o out/old.scenery.yaml [--years 1 to 200] [--seed 3] [--scatter | --graded]',
  )
if (values.scatter && values.graded) throw new Error('Take --scatter or --graded, not both')
if (values.seed !== undefined && !/^\d+$/.test(values.seed)) throw new Error('--seed is a whole number')
const written = Bun.YAML.parse(readFileSync(file, 'utf8')) as Scenery
const scenery = values.seed === undefined ? written : { ...written, seed: Number(values.seed) }
const { seed = 1 } = scenery
const places = await townOf(scenery, (name) => {
  const path = join(dirname(file), name)
  return existsSync(path) ? readFileSync(path, 'utf8') : null
})
age(places, seed, years)
const deal = values.scatter ? 'scatter' : values.graded ? 'graded' : undefined
if (deal) dealt(places, seed, deal)
const how = `scripts/history.ts ${file} --years ${years}${deal ? ` --${deal}` : ''}`
const aged = agedOf(scenery, places)
const text = `# Made by ${how}\n${textOf(aged)}`
if (!Bun.deepEquals(Bun.YAML.parse(text), aged)) throw new Error('What was written reads back as another scenery')
writeFileSync(values.out, text)
console.log(`seed ${seed}: ${places.length} houses, ${measured(places)}`)
