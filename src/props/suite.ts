/** Runs the file of a furniture suite: options, and a function that gives back things, minimum floor footprint and drop order. */
import { CodeError, fail, type Generator, generatorOf, type Help, NO_FUNCTION, type RunOptions } from 'madmanscript'
import type { OptionValues } from 'madmanscript/options'
import { isOurs } from '../sandbox/ours.js'
import type { Place } from '../house/place.js'
import type { PropFault } from '../house/props.js'
import { isRecord } from '../house/shapes.js'
import type { P2, Rect } from '../house/schema.js'
import { type Options, optionsIn } from '../sandbox/options.js'
import { got } from '../sandbox/words.js'
import { type About, aboutOf, NoTime, ONE, rounded } from './program.js'
import { type Listed, type ThingFields, wrongThing, type ZoneWall } from './room.js'

/** The functions there are in the file of a suite. */
export const HELPERS = ['thing'] as const

const LARGEST = 250_000
const MOST_THINGS = 40
const MOST_ARRANGEMENTS = 24

const REFUSE = {
  part: 'part() is for the file of a piece: a suite has thing("sofa", { from: "sofa", place: where.place ?? { against: "north" } })',
  put: 'put() is for what stands on a piece: a suite has thing("lamp", { from: "tablelamp", place: { on: "sidetable" } })',
  suite: 'suite() is for rooms: a suite returns its own things directly with thing(…)',
}
const LIKE = 'thing("table", { from: "table", place: where.place ?? { center: true } })'
const NO_SUITE = `there is no "export default function (where, dice, set)" that gives back { minSize: [w, d], things: [${LIKE}, …] }`

/** What the function of a suite hears of the rectangle/box it is placed into. */
export interface SuiteWhere {
  /** Target rectangle [west, south, east, north] in metres, when known. */
  rect?: Rect
  /** Available width (west-east) and depth (south-north) in metres. */
  size: P2
  /** Preferred anchor place from the caller (without `room`), when given. */
  place?: Place
  /** Ceiling height in metres. */
  high: number
  /** Walls bounding `rect`, longest free stretch first. */
  walls: ZoneWall[]
  /** Corners of `rect`, with the back to one wall or the other. */
  corners: Place[]
}

/** What came of a suite run; with an error there are no arrangements. */
export interface SuiteRun {
  /** Minimum floor footprint [width, depth] in metres needed for the core pieces + clearance. */
  minSize: P2
  /** Comfortable floor footprint [width, depth] in metres with optional pieces & full clearance. */
  idealSize?: P2
  /** Optional piece names in strict drop order: first dropped first, last kept longest. */
  drop: string[]
  /** At least one arrangement (best first), each with all its things. */
  arrangements: Listed[][]
  faults: PropFault[]
}

export interface SuiteProgram extends About {
  options: Options
  run(where: SuiteWhere, roll: (name: string) => number, set: OptionValues, limits: RunOptions): Promise<SuiteRun>
}

const error = (message: string, line?: number): PropFault => ({
  severity: 'error',
  message,
  ...(line !== undefined && { line }),
})
const broken = (...faults: PropFault[]): SuiteRun => ({ minSize: [0, 0], drop: [], arrangements: [], faults })

export async function suiteProgramOf(text: string, limits: RunOptions = {}): Promise<SuiteProgram | PropFault[]> {
  try {
    const generator = generatorOf(text, {
      trusted: isOurs(text),
      timeout: ONE,
      most: LARGEST,
      helpers: HELPERS,
      refuse: REFUSE,
    })
    const found = await generator.constants(['options', 'meta'], limits)
    const { options, wrong } = optionsIn(found.options)
    if (wrong.length)
      return wrong.map(({ message, name }) => error(`can't run: ${message}`, generator.lineOf('options', name)))
    return { options, ...aboutOf(generator, found.meta, 'suite'), run: (...given) => runOnce(generator, ...given) }
  } catch (problem) {
    return [faultOf(problem, limits)]
  }
}

function faultOf(problem: unknown, { signal, timeout = ONE }: RunOptions): PropFault {
  signal?.throwIfAborted()
  if (!(problem instanceof CodeError)) throw problem
  const { kind, line, message } = problem
  if (kind === 'endless' && timeout < ONE) throw new NoTime()
  if (kind === 'endless') return { ...error(`comes to no end: a run may take ${ONE / 1000} s`), endless: true }
  if (message === NO_FUNCTION) return error(`can't run: ${NO_SUITE}`)
  return error(`${kind === 'read' ? "can't run" : 'stopped'}: ${message.split('\n')[0]}`, line)
}

async function runOnce(
  generator: Generator,
  where: SuiteWhere,
  roll: (name: string) => number,
  set: OptionValues,
  limits: RunOptions,
): Promise<SuiteRun> {
  const made: Listed[] = []
  const help: Help = (_helper, name, fields, line) => {
    if (typeof name !== 'string' || !name.trim()) throw fail(`the name of a thing is missing: ${LIKE}`)
    if (!isRecord(fields)) throw fail(`thing("${name}", { … }): the fields are missing`)
    const plain = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
    const wrong = wrongThing(name, plain)
    if (wrong) throw fail(wrong)
    const call = made.push({ ...(rounded(plain) as ThingFields), id: name, line })
    return { ...plain, id: name, call }
  }
  let value: unknown
  try {
    value = await generator.make(where, roll, { settings: set, help, ...limits })
  } catch (problem) {
    return broken(faultOf(problem, limits))
  }
  return sorted(rounded(value), made)
}

const isFootprint = (v: unknown): v is P2 =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 100)

function sorted(value: unknown, made: Listed[]): SuiteRun {
  const like = `give back { minSize: [w, d], things: [${LIKE}, …] }`
  if (!isRecord(value)) return broken(error(`gives back ${got(value)}: ${like}`))
  const { minSize, idealSize, drop = [], things = [], arrangements = [], ...more } = value
  const [odd] = Object.keys(more)
  if (odd)
    return broken(error(`gives back "${odd}", but there is only minSize, idealSize, drop, things and arrangements`))
  if (!isFootprint(minSize))
    return broken(error(`minSize must be [width, depth] in positive metres, got ${got(minSize)}`))
  if (idealSize !== undefined && !isFootprint(idealSize))
    return broken(error(`idealSize must be [width, depth] in positive metres, got ${got(idealSize)}`))
  if (!Array.isArray(drop) || !drop.every((one) => typeof one === 'string' && one.trim().length > 0))
    return broken(error(`drop must be a list of thing names, got ${got(drop)}`))
  const uniqueDrop = [...new Set(drop as string[])]
  if (uniqueDrop.length !== drop.length) return broken(error('drop lists a thing name more than once'))
  if (!Array.isArray(things) || !Array.isArray(arrangements))
    return broken(error(`things and arrangements must be lists: ${like}`))
  const flat = (list: unknown) => ([list] as unknown[]).flat(Infinity).filter(Boolean)
  const all = (arrangements as unknown[]).filter(Boolean)
  if (all.length > MOST_ARRANGEMENTS)
    return broken(error(`gives back ${all.length} arrangements, at most ${MOST_ARRANGEMENTS} are tried`))
  const listed: Listed[][] = []
  for (const one of all.length ? all : [[]]) {
    const own: Listed[] = []
    for (const item of [...flat(one), ...flat(things)]) {
      const thing = isRecord(item) ? made[Number(item.call) - 1] : undefined
      if (!thing) return broken(error(`gives back something that no thing(…) made: ${got(item)}`))
      const { id, line } = thing
      if (own.some((existing) => existing.id === id))
        return broken(error(`there is more than one "${id}" in an arrangement: each has a name of its own`, line))
      own.push({ ...thing })
    }
    if (own.length > MOST_THINGS) return broken(error(`has ${own.length} things, at most ${MOST_THINGS}`))
    if (own.length) listed.push(own)
  }
  if (!listed.length) return broken(error(`makes no things: ${like}`))
  return {
    minSize,
    ...(idealSize !== undefined && { idealSize }),
    drop: uniqueDrop,
    arrangements: listed,
    faults: [],
  }
}
