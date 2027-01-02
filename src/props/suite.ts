/** Runs the file of a furniture suite: options, and a function that gives back things, minimum floor footprint and drop order. */
import { fail, type Generator, type Help, type RunOptions } from 'madmanscript'
import type { Place } from '../house/place.js'
import type { PropFault } from '../house/props.js'
import { boundedFlat, FlatLimitError, isRecord } from '../house/shapes.js'
import type { OptionValue, P2, Rect } from '../house/schema.js'
import type { Options } from '../sandbox/options.js'
import { got } from '../sandbox/words.js'
import { rounded } from '../house/text-utils.js'
import { type About, error, faultOf, readProp } from './read.js'
import { type Call, type Listed, thingBack, wrongThing, type ZoneWall } from './room.js'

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
  run(
    where: SuiteWhere,
    roll: (name: string) => number,
    set: Record<string, OptionValue>,
    limits: RunOptions,
  ): Promise<SuiteRun>
}

const broken = (...faults: PropFault[]): SuiteRun => ({ minSize: [0, 0], drop: [], arrangements: [], faults })

export async function suiteProgramOf(text: string, limits: RunOptions = {}): Promise<SuiteProgram | PropFault[]> {
  const settings = { most: LARGEST, helpers: HELPERS, refuse: REFUSE }
  const program = await readProp(text, 'suite', settings, limits, NO_SUITE)
  if (Array.isArray(program)) return program
  const { generator, ...about } = program
  return { ...about, run: (...given) => runOnce(generator, ...given) }
}

async function runOnce(
  generator: Generator,
  where: SuiteWhere,
  roll: (name: string) => number,
  set: Record<string, OptionValue>,
  limits: RunOptions,
): Promise<SuiteRun> {
  const made: Call[] = []
  const help: Help = (_helper, name, fields, line) => {
    if (typeof name !== 'string' || !name.trim()) throw fail(`the name of a thing is missing: ${LIKE}`)
    if (!isRecord(fields)) throw fail(`thing("${name}", { … }): the fields are missing`)
    const plain = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
    const wrong = wrongThing(name, plain)
    if (wrong) throw fail(wrong)
    const call = made.push({ helper: 'thing', line })
    return { ...plain, id: name, call }
  }
  let value: unknown
  try {
    value = await generator.make(where, roll, { settings: set, help, ...limits })
  } catch (problem) {
    return broken(faultOf(problem, limits, NO_SUITE))
  }
  return sorted(rounded(value), made)
}

const isFootprint = (v: unknown): v is P2 =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 100)

function sorted(value: unknown, made: Call[]): SuiteRun {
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
  const all = (arrangements as unknown[]).filter(Boolean)
  if (all.length > MOST_ARRANGEMENTS)
    return broken(error(`gives back ${all.length} arrangements, at most ${MOST_ARRANGEMENTS} are tried`))
  let shared: unknown[]
  try {
    shared = boundedFlat(things)
  } catch (problem) {
    if (problem instanceof FlatLimitError) return broken(error(problem.message))
    throw problem
  }
  const listed: Listed[][] = []
  for (const one of all.length ? all : [[]]) {
    const own: Listed[] = []
    let items: unknown[]
    try {
      items = [...boundedFlat(one), ...shared]
    } catch (problem) {
      if (problem instanceof FlatLimitError) return broken(error(problem.message))
      throw problem
    }
    for (const item of items) {
      const call = isRecord(item) ? made[Number(item.call) - 1] : undefined
      if (!isRecord(item) || !call) return broken(error(`gives back something that no thing(…) made: ${got(item)}`))
      const thing = thingBack(item, call.line)
      if (typeof thing === 'string') return broken(error(thing, call.line))
      const { id, line } = thing
      if (own.some((existing) => existing.id === id))
        return broken(error(`there is more than one "${id}" in an arrangement: each has a name of its own`, line))
      own.push(thing)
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
