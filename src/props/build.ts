/** Runs the program of a build, and puts what it makes into the house in the place of what it made before. */
import { fail, type Help, NO_FUNCTION, type RunOptions, type Signal } from 'madmanscript'
import { chance, optionFaults, type OptionValues, taken } from 'madmanscript/options'
import {
  BuildError,
  buildIn,
  byHand,
  placedBuild,
  type Rebuilt,
  thingsOfBuild,
  withBuild,
  wrongName,
} from '../house/builds.js'
import { settled } from '../house/edit.js'
import { entries } from '../house/find.js'
import { refuseFilled, type WrittenHouse } from '../house/props.js'
import { laidOver } from '../house/changes.js'
import type { Build, Changes, Control, House, HouseObject, P2 } from '../house/schema.js'
import { boundedFlat, FlatLimitError, isRecord } from '../house/shapes.js'
import { validateHouse, validateObject } from '../house/validate.js'
import { named } from '../house/workshop.js'
import { codeError, firstOf, readProgram } from '../sandbox/load.js'
import { got } from '../sandbox/words.js'
import { arc, arcPoints, offset } from './arc.js'
import { cutAll, wholeText } from './cut-all.js'
import { controlsOf } from './controls.js'
import { rounded } from '../house/text-utils.js'

/** Milliseconds for one run: a stadium of 1700 parts takes a tenth of a second. */
const ONE = 5000
/** Bytes of what it gives back. */
const LARGEST = 5_000_000
const MOST_THINGS = 500
const MOST_PARTS = 20_000

const LIKE = 'things: [thing("north", { at: [0, 40], parts: […] }), …]'
const NO_BUILD = `there is no "export default function (set, dice)" that gives back { ${LIKE} }`
const OUTSIDE =
  'is not there in the program of a build, which knows nothing of the house: thing(name, fields) makes what it gives back'
const REFUSE = Object.fromEntries(
  ['house', 'add', 'set', 'remove', 'edit', 'check', 'look', 'pattern', 'part', 'param'].flatMap((name) =>
    // `set` is what people call the options.
    name === 'set' ? [] : [[name, `${name} ${OUTSIDE}`]],
  ),
)

export interface BuildFields {
  /** The text of its program; needed for a new one. */
  code?: string
  /** For a new one instead of `code`: the program of another build, by its id, for a second one of the same. */
  like?: string
  /** One by one: the others stay as they are, null is again what the program says. */
  options?: Record<string, number | string | boolean | null>
  position?: P2
  rotation?: number
  floor?: string | null
  seed?: number | string | null
  /** Without what was changed by hand: as the program makes it. */
  fresh?: boolean
}
export interface BuildWork {
  signal?: Signal
  timeout?: number
}
export interface BuildResult extends Omit<Rebuilt, 'house' | 'faults'> {
  house: WrittenHouse
  /** Things of others that stood on it or were plugged in there, and went along or came down. */
  changed: string[]
  build: Build
  /** Things that somebody had moved and that went along with where the program puts them now, from where to where. */
  along: { id: string; from: P2; to: P2 }[]
  /** What the program or a change by hand does not do as it was meant. */
  problems: string[]
}

const FIELDS = ['code', 'like', 'options', 'position', 'rotation', 'floor', 'seed', 'fresh']

/** What a run makes, in the frame of the build. */
interface Run {
  things: HouseObject[]
  controls: Control[]
  /** Of what was set, what it has an option for. */
  options: OptionValues
  problems: string[]
}

async function run(
  text: string,
  { id, seed = id, options: set = {} }: Pick<Build, 'id' | 'seed' | 'options'>,
  /** Set just now: a mistake in these is one. Others may be from an earlier program. */
  meant: OptionValues,
  { signal, timeout = ONE }: BuildWork,
): Promise<Run> {
  const limits: RunOptions = { signal, timeout: Math.min(timeout, ONE) }
  try {
    const settings = {
      timeout: ONE,
      most: LARGEST,
      helpers: ['thing', 'arc', 'arcPoints', 'offset', 'cutAll'],
      yielding: ['arcPoints', 'offset', 'cutAll'],
      refuse: REFUSE,
    }
    const { generator, readOptions } = await readProgram(text, settings, limits, ['options'])
    const { options, wrong } = readOptions()
    if (wrong.length) throw at(wrong[0]!.message, wrong[0]!.line)
    const [fault] = optionFaults(options, meant)
    if (fault) throw new BuildError(`build "${id}" ${fault.message}`)
    const own = taken(options, set)
    const controls = controlsOf(options, own)
    const made = new Map<string, number | undefined>()
    const aside: string[] = []
    const help: Help = (helper, name, fields, line) => {
      if (helper === 'arc') return arc(name)
      if (helper === 'arcPoints') return arcPoints(name)
      if (helper === 'offset') return offset(name, fields)
      if (helper === 'cutAll') {
        const { parts, whole } = cutAll(name, fields)
        const text = wholeText(whole)
        if (text) aside.push(text)
        return parts.flat()
      }
      const [thing, problem] = thingOf(name, fields)
      if (problem !== undefined) throw fail(problem)
      if (made.has(thing.id)) throw fail(`there is a thing "${thing.id}" already: each has a name of its own`)
      made.set(thing.id, line)
      return thing
    }
    const all = Object.fromEntries(controls.map(({ name, value }) => [name, value]))
    const value = await generator.make(all, (name) => chance(String(seed), name), { help, ...limits })
    const things = listIn(rounded(value), made)
    const back = new Set(things.map((one) => one.id))
    const lost = [...made].filter(([name]) => !back.has(name))
    return {
      things,
      controls,
      options: own,
      problems: lost.length
        ? [
            ...aside,
            `thing "${lost[0]![0]}"${lost[0]![1] ? ` (line ${lost[0]![1]})` : ''}${lost.length > 1 ? ` and ${lost.length - 1} more are` : ' is'} made but not given back: put what thing(…) returns into things`,
          ]
        : aside,
    }
  } catch (problem) {
    const error = codeError(problem, limits)
    if (error.kind === 'endless') throw new BuildError(`the program comes to no end: it may take ${ONE / 1000} s`)
    if (error.message === NO_FUNCTION) throw new BuildError(`the program can't run: ${NO_BUILD}`)
    throw at(firstOf(error), error.line)
  }
}
const at = (message: string, line?: number) =>
  new BuildError(`the program${line === undefined ? '' : `, line ${line}`}: ${message}`)

const isPoint = (value: unknown): value is P2 =>
  Array.isArray(value) && value.length === 2 && value.every((one) => Number.isFinite(one))

/** With a problem the thing is none. */
function thingOf(name: unknown, fields: unknown): [HouseObject, undefined] | [HouseObject, string] {
  const none = {} as HouseObject
  if (typeof name !== 'string' || !/^[a-z0-9][\w-]*$/i.test(name))
    return [none, `thing(name, { … }): the name is letters, digits and "-", such as north-stand, got ${got(name)}`]
  const own = `thing "${name}"`
  if (!isRecord(fields)) return [none, `${own}: the fields are missing`]
  const {
    at: place = [0, 0],
    rotation = 0,
    id,
    position,
    floor,
    ...rest
  } = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
  if (id !== undefined || position !== undefined || floor !== undefined)
    return [none, `${own}: it has a name, at: [x, y] in the frame of the build, and stands on the floor of the build`]
  if (!isPoint(place))
    return [none, `${own}: at must be [x, y] in metres from the middle of the build, got ${got(place)}`]
  if (!Number.isFinite(rotation)) return [none, `${own}: rotation must be a number of degrees, got ${got(rotation)}`]
  const object = { type: 'custom', ...rest } as Omit<HouseObject, 'id' | 'position' | 'rotation'>
  const [first] = validateObject(object as unknown as Record<string, unknown>)
  if (first) return [none, first.replace(/^object "piece"/, own)]
  return [{ ...object, id: name, position: place, rotation: rotation as number }, undefined]
}

/** Why what the function gives back is no thing any more: it may have been changed since `thing(…)` checked it. */
function changedWrong(one: Record<string, unknown>): string | undefined {
  // Those name something of the house, which only the check of the whole house knows.
  const { position, rotation, floor: _, outlet: __, circuit: ___, ...rest } = one
  const own = `thing "${String(one.id)}", as it was changed after thing(…)`
  if (!isPoint(position)) return `${own}: position must be [x, y] in metres, got ${got(position)}`
  if (!Number.isFinite(rotation)) return `${own}: rotation must be a number of degrees, got ${got(rotation)}`
  return validateObject(rest)[0]?.replace(/^object "piece"/, own)
}

function listIn(value: unknown, made: Map<string, number | undefined>): HouseObject[] {
  const like = `give back { ${LIKE} }`
  if (!isRecord(value) || !Array.isArray(value.things)) throw at(`it gives back ${got(value)}: ${like}`)
  const [odd] = Object.keys(value).filter((key) => key !== 'things')
  if (odd) throw at(`it gives back "${odd}", but there is only things`)
  let all: unknown[]
  try {
    all = boundedFlat(value.things, { maxVisited: MOST_THINGS * 8 })
  } catch (problem) {
    if (problem instanceof FlatLimitError) throw at(problem.message)
    throw problem
  }
  if (!all.length) throw at(`it makes no things: ${like}`)
  if (all.length > MOST_THINGS) throw at(`it makes ${all.length} things, at most ${MOST_THINGS}`)
  const back = new Set<string>()
  const out: HouseObject[] = []
  let parts = 0
  for (const one of all) {
    if (!isRecord(one) || typeof one.id !== 'string' || !made.has(one.id))
      throw at(`it gives back something that no thing(…) made: ${got(one)}`)
    const line = made.get(one.id)
    if (back.has(one.id)) throw at(`it gives back "${one.id}" twice`, line)
    back.add(one.id)
    const wrong = changedWrong(one)
    if (wrong) throw at(wrong, line)
    const thing = one as unknown as HouseObject
    parts += thing.parts?.length ?? 0
    out.push(thing)
  }
  if (parts > MOST_PARTS)
    throw at(`it makes ${parts} parts, at most ${MOST_PARTS}: take repeat for what is there often`)
  // By their names changes find the parts again.
  return out.map((one) => (one.parts ? { ...one, parts: named(one.parts) } : one))
}

const without = <T extends object>(fields: T): T =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null)) as T

/**
 * Makes a build, or makes it again with something else set: another program, other options, another place. What was changed by
 * hand about its things stays. The house that is given stays as it is; throws a `BuildError` when it can't be done.
 */
export async function rebuild(
  house: WrittenHouse,
  id: string,
  fields: BuildFields = {},
  work: BuildWork = {},
): Promise<BuildResult> {
  refuseFilled(house)
  const odd = Object.keys(fields).find((key) => !FIELDS.includes(key))
  if (odd) throw new BuildError(`a build has no "${odd}": there are ${FIELDS.join(', ')}`)
  const { code, like, options = {}, fresh = false, ...place } = fields
  if (code !== undefined && (typeof code !== 'string' || !code.trim()))
    throw new BuildError('code: the text of the program')
  if (!isRecord(options)) throw new BuildError('options: values by their names, such as {rows: 40}')
  const old = buildIn(house, id)
  const model = like === undefined ? undefined : buildIn(house, like)
  if (!old) {
    const wrong = wrongName(house, id)
    if (wrong) throw new BuildError(wrong)
    if (code !== undefined && like !== undefined) throw new BuildError('give either code or like, not both')
    if (like !== undefined && !model) throw new BuildError(noBuild(house, like))
    if (code === undefined && !model) throw new BuildError(`${noBuild(house, id)}. A new one needs code`)
  } else if (like !== undefined) throw new BuildError(`"${id}" is there already: like is for a new build`)

  const from = old?.from ?? model?.from ?? freeName(house, id)
  const text = code ?? house.sources![from]!
  const meant = Object.fromEntries(Object.entries(options).filter(([, value]) => value !== null)) as OptionValues
  const set = Object.fromEntries(Object.entries({ ...(old ?? model)?.options, ...options }).filter(([, value]) => value !== null)) as OptionValues // prettier-ignore
  const next = without({ ...(old ?? { id, from, controls: [] }), ...place, options: set }) as Omit<Build, 'things'>
  // Others of the same program are as it is now, too.
  const others = code === undefined ? [] : (house.builds ?? []).filter((one) => one.from === from && one.id !== id)
  const all: Remade[] = []
  for (const one of [next, ...others])
    all.push(await remake(house, one, text, one === next ? meant : {}, { ...work, fresh, isAsked: one === next }))

  let done: WrittenHouse = { ...house, sources: { ...house.sources, [from]: text } }
  const lists = { things: [] as string[], gone: [] as string[], waiting: [] as string[] }
  const problems = all.flatMap((one) => one.problems)
  for (const { build, made, changes, before } of all) {
    const own = new Set(before)
    const clash = made.find(({ id: one }) => !own.has(one) && entries(done).some((item) => item.id === one))
    if (clash)
      throw new BuildError(
        `build "${build.id}" would make "${clash.id}", which is already in the house: rename or remove it first`,
      )
    const { house: after, faults, ...more } = withBuild(done, build, made, changes, before)
    done = after
    for (const key of ['things', 'gone', 'waiting'] as const) lists[key].push(...more[key])
    if (!more.things.length)
      throw new BuildError(
        `nothing of "${build.id}" would be left: all that it makes now was taken away by hand. fresh: true brings it back`,
      )
    for (const { change, message } of faults)
      problems.push(`the change by hand of ${change.join('.')} can't be done now and waits: ${message}`)
  }
  // Only now: what stands on one of them may be of another.
  const { house: after, changed, dropped } = settled(house, done, new Set(lists.things))
  for (const one of dropped)
    problems.push(`${one} stood on something that is not there any more: it stands on the floor now`)
  const [wrong] = validateHouse(after)
  if (wrong) throw new BuildError(wrong)
  return {
    ...lists,
    house: after,
    build: buildIn(after, id)!,
    changed,
    along: all.flatMap((one) => along(house, after, one)),
    problems,
  }
}

export const noBuild = (house: WrittenHouse, id: unknown): string => {
  const all = house.builds?.map((one) => one.id).join(', ')
  return `there is no build "${String(id)}"${all ? `; there is ${all}` : ''}`
}
function freeName({ sources = {} }: WrittenHouse, id: string): string {
  let name = `${id}.build.ts`
  for (let n = 2; Object.hasOwn(sources, name); n++) name = `${id}-${n}.build.ts`
  return name
}

interface Remade {
  build: Omit<Build, 'things' | 'changes'>
  /** What it makes now, in the house. */
  made: HouseObject[]
  /** By hand since it was made, and what waited. */
  changes: Changes
  /** The ids of what it made before. */
  before: string[]
  problems: string[]
  old?: Build
}

/** What a build is with this text and these settings, and what somebody has changed about what it was. */
async function remake(
  house: WrittenHouse,
  next: Omit<Build, 'things'>,
  text: string,
  meant: OptionValues,
  { fresh, isAsked, ...work }: BuildWork & { fresh: boolean; isAsked: boolean },
): Promise<Remade> {
  const now = await run(text, next, meant, work)
  const { options: _, changes: __, ...rest } = next
  const { things: ___, ...own } = rest as Omit<Build, 'options' | 'changes'>
  const build = { ...own, ...(Object.keys(now.options).length && { options: now.options }), controls: now.controls }
  const old = buildIn(house, next.id)
  const made = { build, made: placedBuild(build, now.things), problems: now.problems, ...(old && { old }) }
  if (!old) return { ...made, changes: {}, before: [] }
  const before = thingsOfBuild(house, old).map(({ id }) => id)
  if (fresh && isAsked) return { ...made, changes: {}, before }
  try {
    return { ...made, changes: await changesByHand(house, old.id, work), before }
  } catch (error) {
    if (!(error instanceof BuildError)) throw error
    if (fresh) return { ...made, changes: {}, before }
    throw new BuildError(
      `nobody can tell what was changed by hand in "${old.id}", for what made it does not run any more: ${error.message}. fresh: true makes it without these changes`,
    )
  }
}

/** Of those that somebody had moved. Whoever has moved the whole build knows that they go along. */
function along(before: House, after: House, { build, old, changes }: Remade): BuildResult['along'] {
  if (JSON.stringify([old?.position, old?.rotation]) !== JSON.stringify([build.position, build.rotation])) return []
  const [was, now] = [before, after].map(({ objects }) => new Map(objects.map(({ id, position }) => [id, position])))
  return Object.entries(changes).flatMap(([name, change]) => {
    const id = `${build.id}.${name}`
    const [from, to] = [was!.get(id), now!.get(id)]
    const isAlong =
      change !== 'none' && change.move && from && to && Math.hypot(to[0] - from[0], to[1] - from[1]) > 0.01
    return isAlong ? [{ id, from, to }] : []
  })
}

/**
 * What somebody has changed by hand about the things of a build, by their names: how far something was moved is `move`, how far
 * it was turned `rotate`, "none" was taken away. Its program runs once for that.
 */
export async function changesByHand(house: WrittenHouse, id: string, work: BuildWork = {}): Promise<Changes> {
  refuseFilled(house)
  const build = buildIn(house, id)
  if (!build) throw new BuildError(noBuild(house, id))
  const { things } = await run(house.sources![build.from]!, build, {}, work)
  return laidOver(build.changes ?? {}, byHand(house, build, placedBuild(build, things)))
}
