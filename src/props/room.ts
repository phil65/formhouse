/** Runs the file of a room: options, and a function that gives back things with a place in words. */
import { checkPlace, type Place, type Places, PlaceError } from '../house/place.js'
import type { PropFault } from '../house/props.js'
import { readLook } from '../house/look.js'
import { isRecord } from '../house/shapes.js'
import type { HouseObject, Look, P2, P3, Rect, Side, Surface } from '../house/schema.js'
import { validateObject } from '../house/validate.js'
import type { Access } from '../house/ways.js'
import { CodeError, fail, type RunOptions } from '../sandbox/code.js'
import { type Generator, generatorOf, type Help, NO_FUNCTION } from '../sandbox/generator.js'
import { type Options, optionsIn, type OptionValues } from '../sandbox/options.js'
import { roomAreas } from './room-areas.js'
import { roomGrid } from './room-grid.js'
import { suiteInfo, suiteThings } from './suites.js'
import { got } from '../sandbox/words.js'
import { type About, aboutOf, NoTime, ONE, rounded } from './program.js'

/** The functions there are in the file of a room. */
export const HELPERS = ['thing', 'roomGrid', 'roomAreas', 'suite', 'suiteInfo'] as const

const LARGEST = 500_000
/** Things of one arrangement. */
const MOST_THINGS = 80
const MOST_ARRANGEMENTS = 24

const REFUSE = {
  part: 'part() is for the file of a piece: a room has thing("sofa", { from: "sofa", place: { against: "north" } })',
  put: 'put() is for what stands on a piece: a room has thing("lamp", { from: "tablelamp", place: { on: "dresser" } })',
  addSuite: 'addSuite() is for programs of a house: a room has suite("seating", { place: { against: "north" } })',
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
  options?: OptionValues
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

/** What came of a run; with an error there are no arrangements. */
export interface RoomRun {
  walls?: Surface
  floor?: Surface
  look?: Look
  /** At least one: each with all its things, the one that is liked best first. */
  arrangements: Listed[][]
  faults: PropFault[]
}
export interface RoomProgram extends About {
  options: Options
  run(where: RoomWhere, roll: (name: string) => number, set: OptionValues, limits: RunOptions): Promise<RoomRun>
}

const error = (message: string, line?: number): PropFault => ({
  severity: 'error',
  message,
  ...(line !== undefined && { line }),
})
const broken = (...faults: PropFault[]): RoomRun => ({ arrangements: [], faults })

export async function roomProgramOf(text: string, limits: RunOptions = {}): Promise<RoomProgram | PropFault[]> {
  try {
    const generator = generatorOf(text, {
      timeout: ONE,
      most: LARGEST,
      helpers: HELPERS,
      refuse: REFUSE,
    })
    const found = await generator.constants(['options', 'meta'], limits)
    const { options, wrong } = optionsIn(found.options)
    if (wrong.length)
      return wrong.map(({ message, name }) => error(`can't run: ${message}`, generator.lineOf('options', name)))
    return { options, ...aboutOf(generator, found.meta, 'room'), run: (...given) => runOnce(generator, ...given) }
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
  if (message === NO_FUNCTION) return error(`can't run: ${NO_ROOM}`)
  return error(`${kind === 'read' ? "can't run" : 'stopped'}: ${message.split('\n')[0]}`, line)
}

async function runOnce(
  generator: Generator,
  where: RoomWhere,
  roll: (name: string) => number,
  set: OptionValues,
  limits: RunOptions,
): Promise<RoomRun> {
  /** By their calls, as they were checked: two arrangements may have a thing of the same name, each its own. */
  const made: Listed[] = []
  const help: Help = (helper, name, fields, line) => {
    if (helper === 'roomAreas') return roomAreas(where, name)
    if (helper === 'roomGrid') return roomGrid(name, fields)
    if (helper === 'suiteInfo') {
      try {
        return name === undefined ? suiteInfo() : suiteInfo(name as string, fields as OptionValues | undefined)
      } catch (error) {
        throw fail(error instanceof Error ? error.message : String(error))
      }
    }
    if (helper === 'suite') {
      try {
        const wish = isRecord(fields) ? { prefix: typeof name === 'string' ? name : '', ...fields } : fields
        const prefix = isRecord(wish) && typeof wish.prefix === 'string' ? wish.prefix : String(name ?? '')
        const list = suiteThings(name, wish, (key) => roll(`${prefix || String(name)}/${key}`))
        return list.map(({ id, ...rest }) => {
          const plain = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined))
          const call = made.push({ ...(rounded(plain) as ThingFields), id, line })
          return { ...plain, id, call }
        })
      } catch (error) {
        throw fail(error instanceof Error ? error.message : String(error))
      }
    }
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

const FIELDS = ['from', 'options', 'seed', 'type', 'size', 'surface', 'accent', 'lift', 'place', 'extra', 'access']
function wrongThing(name: string, fields: Record<string, unknown>): string | undefined {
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

function sorted(value: unknown, made: Listed[]): RoomRun {
  const like = `give back { things: [${LIKE}, …] }`
  if (!isRecord(value)) return broken(error(`gives back ${got(value)}: ${like}`))
  const { things = [], arrangements = [], walls, floor, look, ...more } = value
  const [odd] = Object.keys(more)
  if (odd) return broken(error(`gives back "${odd}", but there is only things, arrangements, look, walls and floor`))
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
      // Only what was checked counts, whatever has become of it since.
      const thing = isRecord(item) ? made[Number(item.call) - 1] : undefined
      if (!thing) return broken(error(`gives back something that no thing(…) made: ${got(item)}`))
      const { id, line } = thing
      if (own.some((one) => one.id === id))
        return broken(error(`there is more than one "${id}" in an arrangement: each has a name of its own`, line))
      own.push({ ...thing })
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
