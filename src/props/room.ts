/** Runs the file of a room: options, and a function that gives back things with a place in words. */
import { fail, type Generator, type Help, type RunOptions } from 'madmanscript'
import { checkPlace, type Place, type Places, PlaceError } from '../house/place.js'
import type { PropFault } from '../house/props.js'
import { readLook } from '../house/look.js'
import { boundedFlat, FlatLimitError, isRecord } from '../house/shapes.js'
import type { HouseObject, Look, OptionValue, P2, P3, Rect, Side, Surface } from '../house/schema.js'
import { validateObject } from '../house/validate.js'
import type { Access } from '../house/ways.js'
import type { Options } from '../sandbox/options.js'
import { got } from '../sandbox/words.js'
import { rounded } from '../house/text-utils.js'
import { type About, error, faultOf, readProp } from './read.js'
import { roomAreas } from './room-areas.js'
import { roomGrid } from './room-grid.js'

/** The functions there are in the file of a room. */
export const HELPERS = ['thing', 'suite', 'roomGrid', 'roomAreas'] as const
/** Helpers added after earlier room files may have used the same name locally. */
const LATER = ['suite'] as const

const LARGEST = 500_000
/** Things of one arrangement. */
const MOST_THINGS = 80
const MOST_ARRANGEMENTS = 24

const REFUSE = {
  part: 'part() is for the file of a piece: a room has thing("sofa", { from: "sofa", place: { against: "north" } })',
  put: 'put() is for what stands on a piece: a room has thing("lamp", { from: "tablelamp", place: { on: "dresser" } })',
}
const LIKE = 'thing("sofa", { from: "sofa", place: { against: "north" } })'
const NO_ROOM = `there is no "export default function (where, dice, set)" that gives back { things: [${LIKE}, …] }`

/** A wall as far as it belongs to a zone, read from west to east or from south to north. */
export interface ZoneWall {
  side: Side
  /** With the back to it, for `place`. */
  place: Place
  /** In metres. */
  length: number
  /** The longest stretch without a door or a window. */
  free: number
  /** The longest stretch without a door or anything lower than 0.8 m: for a sofa or a desk under a window. */
  low: number
  /** Their ids. */
  windows: string[]
  doors: string[]
}
/** A part of the room for one group of furniture: a room of usual size is one, a long one and an L have more. */
export interface Zone {
  /** [west, south, east, north] for `within`, from wall to wall. */
  rect: Rect
  /** From west to east, and from south to north. */
  size: P2
  /** The one with the longest free stretch first. */
  walls: ZoneWall[]
  /** Where two of them meet, with the back to one or the other. */
  corners: Place[]
}
export interface WhereDoor {
  id: string
  type: string
  width: number
  at: P2
}

/** What the function of a room hears of it. */
export interface RoomWhere {
  /** What people call it. */
  name: string
  high: number
  /** In square metres, from wall to wall. */
  area: number
  /** The largest first. */
  zones: Zone[]
  doors: WhereDoor[]
  windows: (WhereDoor & { sill: number; height: number })[]
  /** What somebody has put there already: all goes around it. */
  things: { id: string; type: string; from?: string; at: P2; size: P3; rotation: number }[]
}

/** Something in the room. */
export interface ThingFields {
  /** The name of a file, or a kind such as "sofa". */
  from?: string
  options?: Record<string, OptionValue>
  /** Without one it follows from that of the room and the name here. */
  seed?: number | string
  /** Something from the catalog instead: "tv", "kitchen". */
  type?: string
  size?: P3
  surface?: Surface
  accent?: Surface
  /** Its lower edge above the floor. */
  lift?: number
  /** Where it stands, in words; in a list the first place where nothing is in its way. An empty one: nowhere. */
  place: Places
  /** Nobody misses it: where there is no room for it nothing is said. */
  extra?: boolean
  /** Keep a way to a seat of any size, or to both sides of a counter looking towards a door. */
  access?: Access
}
export type Thing = ThingFields & { id: string }
/** With where the file says so. */
export type Listed = Thing & { line: number | undefined }

/** A furniture suite placed inside a room program. */
export interface SuiteFields {
  /** Where to put the suite: one place, or a list of places tried in order. */
  place?: Places
  /** Options for the suite file. */
  options?: Record<string, OptionValue>
  /** Seed for the suite and its pieces; without one it follows from that of the room. */
  seed?: number | string
  /** Prefix added before the names of its things: 'reading' -> 'reading-chair'. */
  prefix?: string
  /** Suffix added after the names of its things: '2' -> 'desk-2', 'chair-2'. */
  suffix?: string
  /** Optional group: if its core items don't fit, leave the whole suite out without warning. */
  extra?: boolean
}
export type SuiteCall = SuiteFields & { suite: string }
/** With where the file says so. */
export type ListedSuite = SuiteCall & { line: number | undefined }
export type RoomItem = Listed | ListedSuite
export const isListedSuite = (item: RoomItem): item is ListedSuite => 'suite' in item

/** What came of a run; with an error there are no arrangements. */
export interface RoomRun {
  walls?: Surface
  floor?: Surface
  look?: Look
  /** At least one: each with all its things and suites, the one that is liked best first. */
  arrangements: RoomItem[][]
  faults: PropFault[]
}
export interface RoomProgram extends About {
  options: Options
  run(
    where: RoomWhere,
    roll: (name: string) => number,
    set: Record<string, OptionValue>,
    limits: RunOptions,
  ): Promise<RoomRun>
}

const broken = (...faults: PropFault[]): RoomRun => ({ arrangements: [], faults })

export async function roomProgramOf(text: string, limits: RunOptions = {}): Promise<RoomProgram | PropFault[]> {
  const settings = { most: LARGEST, helpers: HELPERS, yielding: LATER, refuse: REFUSE }
  const program = await readProp(text, 'room', settings, limits, NO_ROOM)
  if (Array.isArray(program)) return program
  const { generator, ...about } = program
  return { ...about, run: (...given) => runOnce(generator, ...given) }
}

async function runOnce(
  generator: Generator,
  where: RoomWhere,
  roll: (name: string) => number,
  set: Record<string, OptionValue>,
  limits: RunOptions,
): Promise<RoomRun> {
  /** By their calls: two arrangements may have a thing of the same name, each its own. */
  const made: Call[] = []
  const help: Help = (helper, name, fields, line) => {
    if (helper === 'roomAreas') return roomAreas(where, name)
    if (helper === 'roomGrid') return roomGrid(name, fields)
    if (helper === 'suite') {
      if (typeof name !== 'string' || !name.trim())
        throw fail('the name of a suite is missing: suite("seating", { place: { against: "north" } })')
      const given = fields === undefined ? {} : fields
      if (!isRecord(given)) throw fail(`suite("${name}", { … }): the fields must be an object`)
      const plain = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined))
      const wrong = wrongSuiteCall(name, plain)
      if (wrong) throw fail(wrong)
      const call = made.push({ helper, line })
      return { ...plain, suite: name, call }
    }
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
    return broken(faultOf(problem, limits, NO_ROOM))
  }
  return sorted(rounded(value), made)
}

const FIELDS = ['from', 'options', 'seed', 'type', 'size', 'surface', 'accent', 'lift', 'place', 'extra', 'access']
export function wrongThing(name: string, fields: Record<string, unknown>): string | undefined {
  const own = `thing "${name}"`
  if (!/^[a-z0-9][\w-]*$/i.test(name)) return `${own}: its name must be letters, digits and "-", such as chair-left`
  const odd = Object.keys(fields).find((key) => !FIELDS.includes(key))
  if (odd) return `${own} has no field "${odd}": there are ${FIELDS.join(', ')}`
  const { place, extra, access, ...object } = fields
  if (access !== undefined && access !== 'seat' && access !== 'counter')
    return `${own}: access must be "seat" or "counter", got ${got(access)}`
  if (object.from === undefined && object.type === undefined)
    return `${own} needs from, the name of a file or a kind such as "sofa", or a type of the catalog`
  if (place === undefined) return `${own} needs a place: ${LIKE}`
  if (extra !== undefined && typeof extra !== 'boolean') return `${own}: extra must be true or false, got ${got(extra)}`
  try {
    for (const one of [place].flat()) checkPlace(one as Place)
  } catch (problem) {
    if (problem instanceof PlaceError) return `${own}: ${problem.message}`
    throw problem
  }
  const [first] = validateObject({ type: 'custom', ...object })
  return first?.replace(/^object "piece"/, own)
}

/** A call of `thing` or `suite` in the file. */
export interface Call {
  helper: 'thing' | 'suite'
  line: number | undefined
}
const defined = (fields: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
const CHANGED = 'gives back what is wrong since it was changed after the call'

/** A thing as it is given back: it may have been changed since `thing(…)` checked it. A text says what is wrong. */
export function thingBack({ id, call: _, ...given }: Record<string, unknown>, line: Call['line']): Listed | string {
  const fields = defined(given)
  const name = typeof id === 'string' ? id : ''
  const wrong = wrongThing(name, fields)
  return wrong ? `${CHANGED}: ${wrong}` : { ...(fields as unknown as ThingFields), id: name, line }
}
function suiteBack({ suite, call: _, ...given }: Record<string, unknown>, line: Call['line']): ListedSuite | string {
  const fields = defined(given)
  const wrong =
    typeof suite === 'string' && suite.trim()
      ? wrongSuiteCall(suite, fields)
      : `the name of a suite is missing, got ${got(suite)}`
  return wrong ? `${CHANGED}: ${wrong}` : { ...(fields as SuiteFields), suite: suite as string, line }
}

const SUITE_FIELDS = ['place', 'options', 'seed', 'prefix', 'suffix', 'extra']
function wrongSuiteCall(name: string, fields: Record<string, unknown>): string | undefined {
  const own = `suite "${name}"`
  const odd = Object.keys(fields).find((key) => !SUITE_FIELDS.includes(key))
  if (odd) return `${own} has no field "${odd}": there are ${SUITE_FIELDS.join(', ')}`
  const { place, options, seed, prefix, suffix, extra } = fields
  if (place !== undefined) {
    try {
      for (const one of [place].flat()) checkPlace(one as Place)
    } catch (problem) {
      if (problem instanceof PlaceError) return `${own}: ${problem.message}`
      throw problem
    }
  }
  if (options !== undefined && !isRecord(options)) return `${own}: options must be an object, got ${got(options)}`
  if (seed !== undefined && typeof seed !== 'string' && !(typeof seed === 'number' && Number.isFinite(seed)))
    return `${own}: seed must be a number or text, got ${got(seed)}`
  if (prefix !== undefined && (typeof prefix !== 'string' || !/^[a-z0-9][\w-]*$/i.test(prefix)))
    return `${own}: prefix must be letters, digits and "-", such as "reading"`
  if (suffix !== undefined && (typeof suffix !== 'string' || !/^[a-z0-9][\w-]*$/i.test(suffix)))
    return `${own}: suffix must be letters, digits and "-", such as "2"`
  if (extra !== undefined && typeof extra !== 'boolean') return `${own}: extra must be true or false, got ${got(extra)}`
  return undefined
}

function sorted(value: unknown, made: Call[]): RoomRun {
  const like = `give back { things: [${LIKE}, …] }`
  if (!isRecord(value)) return broken(error(`gives back ${got(value)}: ${like}`))
  const { things = [], arrangements = [], walls, floor, look, ...more } = value
  const [odd] = Object.keys(more)
  if (odd) return broken(error(`gives back "${odd}", but there is only things, arrangements, look, walls and floor`))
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
  const listed: RoomItem[][] = []
  for (const one of all.length ? all : [[]]) {
    const own: RoomItem[] = []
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
      const entry = call.helper === 'suite' ? suiteBack(item, call.line) : thingBack(item, call.line)
      if (typeof entry === 'string') return broken(error(entry, call.line))
      if (!isListedSuite(entry)) {
        const { id, line } = entry
        if (own.some((existing) => !isListedSuite(existing) && existing.id === id))
          return broken(error(`there is more than one "${id}" in an arrangement: each has a name of its own`, line))
      }
      own.push(entry)
    }
    if (own.length > MOST_THINGS) return broken(error(`has ${own.length} things, at most ${MOST_THINGS}`))
    // One that is empty would have nothing left out, and be better than any other.
    if (own.length) listed.push(own)
  }
  if (!listed.length) return broken(error(`makes no things: ${like}`))
  const wrong = wrongPaint({ walls, floor })
  if (wrong) return broken(error(`gives back ${wrong}`))
  const faults = (look ? readLook(look).wrong : []).map(({ message }): PropFault => {
    return { ...error(`gives back a look of which something does nothing: ${message}`), severity: 'warning' }
  })
  return {
    arrangements: listed,
    ...(typeof walls === 'string' && { walls }),
    ...(typeof floor === 'string' && { floor }),
    ...(isRecord(look) && { look: look as Look }),
    faults,
  }
}

function wrongPaint(fields: Record<string, unknown>): string | undefined {
  for (const [key, surface] of Object.entries(fields)) {
    if (surface === undefined) continue
    const [first] = validateObject({ type: 'box', surface } as Partial<HouseObject>)
    const wrong = first && /surface must be .*/.exec(first)?.[0]
    if (wrong) return wrong.replace('surface', key)
  }
  return undefined
}
