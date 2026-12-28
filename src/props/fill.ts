/**
 * Pieces in files of their own: runs the programs a house names and puts their parts into it. The files are read by the
 * host. What runs them is only loaded when there is one to run.
 */
import { partsSize } from '../house/catalog.js'
import { changed, changedParts, gone } from '../house/changes.js'
import { type FileContent, type Files, filesOf, isNone, lookFaults, textIn, wrongInLook } from '../house/files.js'
import {
  changesFault,
  type LookField,
  lookIn,
  looksOf,
  overlaid,
  readLook,
  type Rolled,
  rolled,
  withKind,
} from '../house/look.js'
import { problemsIn } from '../house/problem.js'
import {
  errorsIn,
  filled,
  type FindProp,
  type NamedProp,
  namesProps,
  type Prop,
  propFaults,
  type PropFault,
  type Props,
  refuseFilled,
  type WrittenHouse,
} from '../house/props.js'
import type { Change, Changes, House, HouseObject, P3 } from '../house/schema.js'
import { validateObject } from '../house/validate.js'
import { designProblems, named } from '../house/workshop.js'
import type { Signal } from '../sandbox/code.js'
import { chance } from '../sandbox/dice.js'
import { heard, optionFaults, type OptionsSchema, schemaOf, taken, valuesOf } from '../sandbox/options.js'
import { onto } from './onto.js'
import { standardPiece } from './standard.js'
import type { Placed, PropProgram } from './program.js'

/** Milliseconds for all props of a house, however many there are; one run may take 3000. */
export const ALL = 15_000
/** More than any piece of furniture has, with all that is on it. */
const MOST_PARTS = 2000
/** Things on a piece, and on those. */
const MOST_PUTS = 100
/** A tray on a table, a cup on the tray, a spoon on the cup. */
const DEEPEST = 3
/** Metres, where nobody knows the floor. */
export const USUAL_HIGH = 2.5

/** Reads the file of a prop by the name the house has for it. */
export type ReadProp = (name: string) => FileContent | Promise<FileContent>

export interface PropsOptions {
  /** Milliseconds for all of them; default 15000. Those there is no time for have an error that says so. */
  timeout?: number
  /** An `AbortSignal`: rejects when it says so. */
  signal?: Signal
  /** What came out the last time: only files, options and seeds that are new are run. */
  before?: Pick<Props, 'of'>
  /**
   * Reads the files that props put on themselves, and those a look has for a kind: nobody knows them before. Without it
   * `puts` says which ones there are; those that are not in `files` are an error until they are.
   */
  read?: ReadProp
}

/** What a thing hears of where it stands. */
export interface Around {
  high: number
  /** From the outside in, with its own. */
  looks: LookField[]
  /** What one of a list in a look is taken by: the same for a whole house. */
  roll: string
  /** Before its id, where that alone is its seed: ids are the same in many houses. */
  seed?: string
}
export type Surroundings = (thing: NamedProp) => Around
/** Of a house by itself. It has no seed: a list in its look always gives the same one. */
export const aroundIn =
  (house: Pick<House, 'floors' | 'look'>): Surroundings =>
  (thing) => ({
    high: house.floors.find(({ id }) => id === thing.floor)?.height ?? USUAL_HIGH,
    looks: looksOf(house, thing),
    roll: 'house',
  })

type Values = NonNullable<HouseObject['options']>
interface Asked extends Pick<Around, 'high' | 'looks' | 'roll'> {
  from: string
  options: Values
  /** Meant for another file: only those that fit this one count. */
  wishes: Values
  seed: number | string
  changes: Changes
}
interface Entry {
  prop: Prop
  /** Of the files it came out of, by their names; or why there is none. */
  texts: Map<string, string>
  /** Things on it, and on those. */
  count: number
  /** How many stand on each other on it. */
  deep: number
  /** Another seed gives another piece. */
  rolled?: true
  /** There was no time for all of it: the next time there may be. */
  late?: true
  /** It is so only on what it stands on: nothing may stand on itself. */
  only?: true
}
type Made = Map<string, Entry>
const known = new WeakMap<FindProp, Made>()

/** The same for the same file and options, in whatever order those are. */
const keyOf = ({ from, options, wishes, high, looks, roll, changes }: Asked) => {
  const sorted = (values: Values) => Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1))
  const more = looks.length || Object.keys(changes).length ? [looks, roll, changes] : []
  return JSON.stringify([from, high, sorted(options), sorted(wishes), ...more])
}
/** Those without dice are the same with every seed. */
const findIn = (made: Made | undefined, asked: Asked) =>
  made?.get(keyOf(asked)) ?? made?.get(`${keyOf(asked)} ${asked.seed}`)
const keep = (made: Made, asked: Asked, entry: Entry) =>
  void made.set(entry.rolled ? `${keyOf(asked)} ${asked.seed}` : keyOf(asked), entry)

const contentIn = ({ text, problem }: ReturnType<typeof textIn>) => text ?? problem
const failed = (message: string, more: Omit<PropFault, 'severity' | 'message'> = {}): PropFault => ({
  severity: 'error',
  message,
  ...more,
})
const noTime = (timeout: number) =>
  failed(`had no time left: all props of a house may take ${timeout / 1000} s`, { endless: true })
const behind = (file: string, { line, message }: PropFault) =>
  `the file "${file}"${line === undefined ? '' : `, line ${line},`} ${message}`

/** With what somebody has changed about it, and as it was before that. */
type ChangedPut = Placed & { by?: Change; was?: Placed }
export type Text = ReturnType<typeof textIn>
/** What is in the files, each read once. */
export function reader(files: Files, read: ReadProp | undefined): (name: string) => Promise<Text> {
  const texts = new Map<string, Promise<Text>>()
  const readOne = async (name: string) =>
    textIn(Object.hasOwn(files, name) || !read ? files : { [name]: await contentOf(read, name) }, name)
  return (name) => {
    const text = texts.get(name) ?? readOne(name)
    texts.set(name, text)
    return text
  }
}
/** The program of a piece: a kind the host has no file for is the one that comes along. */
const programIn =
  (textOf: ReturnType<typeof reader>) =>
  async (name: string): Promise<Text> => {
    const found = await textOf(name)
    const standard = found.problem !== undefined && isNone(found.problem) && (await standardPiece(name))
    return standard ? { text: standard.text } : found
  }

/** Runs what these things name, each file once for the same options, and for each seed when it has dice. */
export async function runProps(
  things: readonly NamedProp[],
  files: Files,
  {
    timeout = ALL,
    signal,
    before,
    read,
    around = aroundIn({ floors: [] }),
    textOf = reader(files, read),
  }: PropsOptions & { around?: Surroundings; textOf?: ReturnType<typeof reader> } = {},
): Promise<FindProp> {
  const end = performance.now() + timeout
  const old = before && known.get(before.of)
  const programText = programIn(textOf)
  const made: Made = new Map()
  const programs = new Map<string, PropProgram | PropFault[]>()
  const asked = (thing: NamedProp): Asked => {
    const { from = '', options, seed, id = '', changes } = thing
    const { high, looks, roll, seed: outer } = around(thing)
    return {
      from,
      options: options ?? {},
      wishes: {},
      seed: seed ?? (outer === undefined ? id : `${outer}/${id}`),
      high,
      looks,
      roll,
      // The check of the house says what is wrong with them.
      changes: changes && !changesFault(changes) ? changes : {},
    }
  }
  /** The look it all comes to, and which files that came from. */
  async function lookOf({ looks, roll }: Pick<Asked, 'looks' | 'roll'>) {
    const read = new Map<string, string>()
    const all = []
    for (const one of looks) {
      if (typeof one !== 'string') all.push(readLook(one).look)
      else {
        const file = await textOf(one)
        read.set(one, contentIn(file))
        if (file.text !== undefined) all.push(lookIn(file.text).look)
      }
    }
    return { look: rolled(overlaid(all), roll), read }
  }
  const fileOf = (from: string, { kinds }: Rolled) => (Object.hasOwn(kinds, from) ? kinds[from]! : from)
  async function isSame({ texts, late }: Entry) {
    if (late) return false
    // By name alone nobody knows whether it was one of a look.
    for (const [name, text] of texts)
      if (contentIn(await textOf(name)) !== text && contentIn(await programText(name)) !== text) return false
    return true
  }
  /** Where it stands on others, less may be on it than where it stands by itself. */
  const fits = ({ only, deep, texts }: Entry, below: readonly string[]) =>
    !below.length || (!only && below.length + deep <= DEEPEST && !below.some((name) => texts.has(name)))
  async function make(one: Asked, below: readonly string[] = []): Promise<Entry> {
    const before = findIn(made, one) ?? findIn(old, one)
    const entry = before && fits(before, below) && (await isSame(before)) ? before : await run(one, below)
    if (!entry.only || !below.length) keep(made, one, entry)
    return entry
  }

  async function run(one: Asked, below: readonly string[]): Promise<Entry> {
    const { seed, high } = one
    signal?.throwIfAborted()
    const { controlsOf, NoTime, ONE, programOf } = await import('./program.js')
    const { look, read: looks } = await lookOf(one)
    const from = fileOf(one.from, look)
    // What was asked of a kind may be more than this file has.
    const [options, wishes] = from === one.from ? [one.options, one.wishes] : [{}, { ...one.wishes, ...one.options }]
    const read = await programText(from)
    const { text, problem } = read
    const hasLook = [look.values, look.kinds].some((some) => Object.keys(some).length)
    const entry = (prop: Partial<Prop>, more: Partial<Entry> = {}): Entry => ({
      prop: {
        controls: [],
        faults: [],
        ...(from !== one.from && { file: from, puts: [from] }),
        ...(hasLook && { look }),
        ...prop,
      },
      texts: new Map([...looks, [from, contentIn(read)]]),
      count: 0,
      deep: 0,
      ...more,
    })
    if (text === undefined) return entry({ faults: [failed(withKind(from, problem))] })
    const limits = () => {
      const left = Math.min(ONE, end - performance.now())
      if (left <= 0) throw new NoTime()
      return { timeout: left, signal }
    }
    let rolled = false
    try {
      const program = programs.get(text) ?? (await programOf(text, limits()))
      programs.set(text, program)
      if (Array.isArray(program)) return entry({ faults: program })
      const wrong = optionFaults(program.options, options)
      const fine = {
        ...heard(program.options, look.values),
        ...taken(program.options, wishes),
        ...taken(program.options, options),
      }
      const controls = controlsOf(program.options, fine)
      if (wrong.length)
        return entry({ controls, faults: wrong.map(({ key, message }) => failed(message, { option: key })) })
      const roll = (name: string) => ((rolled = true), chance(seed, name))
      const { puts, ...own } = await program.run({ high }, roll, valuesOf(program.options, fine), limits())
      // With other options it would take as long.
      if (own.faults.some(({ endless }) => endless)) programs.set(text, own.faults)
      const lost = optionFaults(program.options, wishes).map(({ message }): PropFault => {
        return { severity: 'warning', message: `${message}: that falls away` }
      })
      const whole = entry({ ...own, controls, faults: [...own.faults, ...lost] }, rolled ? { rolled } : {})
      if (errorsIn(own.faults).length) delete whole.prop.parts
      else await fit(whole, await changedBy(one.changes, whole, puts), one, [...below, from])
      return whole
    } catch (error) {
      if (!(error instanceof NoTime)) throw error
      return entry({ faults: [noTime(timeout)] }, { late: true })
    }
  }

  /** Its parts and what is to stand on it, as somebody has changed them by hand. */
  async function changedBy(changes: Changes, { prop }: Entry, puts: Placed[]): Promise<ChangedPut[]> {
    const { wrongPut } = await import('./program.js')
    let all: ChangedPut[] = puts
    for (const [id, change] of Object.entries(changes)) {
      const say = (message: string, severity: PropFault['severity'] = 'error') =>
        void prop.faults.push({ severity, message, change: [id] })
      const put = all.find((one) => one.id === id)
      if (!put) {
        const parts = changedParts(prop.parts!, id, change)
        if (!parts) say(gone([...prop.parts!.map(({ name }) => name!), ...all.map((one) => one.id)]), 'warning')
        else if ('wrong' in parts) say(parts.wrong)
        else prop.parts = parts
      } else if (change === 'none') all = all.filter((one) => one !== put)
      else {
        const { look, changes: within, ...fields } = change
        const { line, ...own } = put
        const next = changed(own, fields)
        const wrong = next.id === id ? wrongPut({ ...next }) : 'its id stays: changes find it by that'
        if (wrong) say(wrong.replace(`put "${id}": `, ''))
        else
          all = all.map((one) =>
            one === put ? { ...next, line, by: { ...change, look, changes: within }, was: put } : one,
          )
      }
    }
    return all
  }

  /** Puts the other pieces on it. One that fails is left out, and that is told; the rest is there. */
  async function fit(entry: Entry, puts: ChangedPut[], one: Asked, chain: string[]) {
    const { prop, texts } = entry
    const names = new Set<string>(prop.puts)
    const left = [...puts]
    for (let put = left.shift(); put; put = left.shift()) {
      const { id, from: kind, line, options = {}, seed = `${one.seed}/${id}`, by, was } = put
      // Somebody may have taken them away by hand.
      const { at = [0, 0, 0], turn = 0 } = put as Partial<Placed>
      const say = (message: string, { endless, option }: Partial<PropFault> = {}) => {
        // What somebody has changed isn't the fault of the file.
        const isMine =
          by && (by.from !== undefined || (option !== undefined && Object.hasOwn(by.options ?? {}, option)))
        const where = isMine ? { change: [id] } : { line }
        prop.faults.push(
          failed(isMine ? message : `put "${id}": ${message}`, { ...where, ...(endless && { endless }) }),
        )
      }
      const child: Asked = {
        ...one,
        from: kind,
        // Those the program gave were for the file it named.
        ...(by?.from === undefined ? { options, wishes: {} } : { options: by.options ?? {}, wishes: options }),
        seed,
        looks: by?.look === undefined ? one.looks : [...one.looks, by.look],
        changes: by?.changes ?? {},
      }
      const { look, read } = await lookOf(child)
      const from = fileOf(kind, look)
      for (const [name, text] of read) texts.set(name, text)
      if (typeof by?.look === 'string') {
        names.add(by.look)
        for (const message of wrongInLook(by.look, await textOf(by.look)))
          prop.faults.push({ severity: 'warning', message: `look: ${message}`, change: [id] })
      }
      names.add(from)
      if (chain.includes(from) || chain.length > DEEPEST) {
        entry.only = true
        say(
          chain.includes(from)
            ? `the file "${from}" would stand on itself`
            : `at most ${DEEPEST} pieces can stand on each other`,
        )
        if (was) left.unshift(was)
        continue
      }
      const made = await make(child, chain)
      entry.count += 1 + made.count
      entry.deep = Math.max(entry.deep, 1 + made.deep)
      if (made.late) entry.late = true
      if (made.only) entry.only = true
      if (made.rolled) entry.rolled = true
      for (const [name, text] of made.texts) texts.set(name, text)
      for (const name of made.prop.puts ?? []) names.add(name)
      for (const fault of made.prop.faults) {
        if (fault.change) prop.faults.push({ ...fault, change: [id, ...fault.change] })
        else if (fault.severity === 'error') say(behind(from, fault), fault)
      }
      if (entry.count > MOST_PUTS) {
        say(`at most ${MOST_PUTS} things can stand on a piece, with those on them`)
        break
      }
      // A change with which it can't be made leaves it as it was.
      if (!made.prop.parts && was) left.unshift(was)
      else prop.parts = [...prop.parts!, ...onto(made.prop.parts ?? [], { id, at, turn })]
    }
    if (names.size) {
      prop.puts = [...names]
      prop.parts = named(prop.parts!)
    }
    const count = prop.parts!.length
    // Moved and turned, a part may be where none can be.
    const [wrong] = names.size && count ? validateObject({ type: 'custom', parts: prop.parts }) : []
    if (count > MOST_PARTS) prop.faults.push(failed(`makes ${count} parts, at most ${MOST_PARTS}`))
    else if (wrong)
      prop.faults.push(failed(`is no piece with all that is on it: ${wrong.replace(/^object "piece", /, '')}`))
    else if (!count && Object.keys(one.changes).length) prop.faults.push(failed('has nothing left with these changes'))
    // All that was to be on it failed, and there was nothing else.
    if (!count || count > MOST_PARTS || wrong) delete prop.parts
  }

  for (const thing of things) if (thing.from !== undefined) await make(asked(thing))
  const of: FindProp = (object) => (object.from === undefined ? undefined : findIn(made, asked(object))?.prop)
  known.set(of, made)
  return of
}

async function contentOf(read: ReadProp, name: string): Promise<FileContent> {
  try {
    return await read(name)
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  }
}

/**
 * Runs the programs of the props a house names, with what the host has read (`readFiles`), and gives the house with their
 * parts in it: to draw it, to measure it, to read it. The house stays as it is, and that one is changed, kept and checked
 * (`checkHouse` with `props: of`).
 */
export async function fillProps(house: WrittenHouse, files: Files, options?: PropsOptions): Promise<Props> {
  refuseFilled(house)
  const textOf = reader(files, options?.read)
  const of = await runProps(house.objects, files, { ...options, around: aroundIn(house), textOf })
  const looks = new Map<string, Text>()
  for (const { name, kind } of filesOf(house)) if (kind === 'look') looks.set(name, await textOf(name))
  return {
    house: filled(house, of),
    problems: [
      ...problemsIn(house, propFaults(house, of), 'error'),
      ...problemsIn(
        house,
        [...propFaults(house, of, 'warning'), ...lookFaults(house, (name) => looks.get(name)!)],
        'warning',
      ),
    ],
    of,
    puts: [...new Set(house.objects.flatMap((object) => of(object)?.puts ?? []))],
  }
}

/**
 * The house with what its props are now in the place of their names, so that no other file and no later release changes
 * them: for a finished film, for somebody else, or to change one of them by hand (`ids`). They keep their sliders, their
 * seed, their look and their changes. What `problems` is about still names its file.
 */
export async function freezeHouse(
  house: WrittenHouse,
  files: Files,
  { ids, read, ...options }: PropsOptions & { ids?: string[] } = {},
): Promise<{ house: WrittenHouse; problems: Props['problems'] }> {
  refuseFilled(house)
  const meant = house.objects.filter(({ id, from }) => from !== undefined && (!ids || ids.includes(id)))
  const around = aroundIn(house)
  const textOf = reader(files, read)
  const of = await runProps(meant, files, { ...options, around, textOf })
  const texts = new Map<string, string>()
  const programText = programIn(textOf)
  for (const object of meant)
    for (const name of [of(object)?.file ?? object.from!, ...(of(object)?.puts ?? [])])
      texts.set(name, (await programText(name)).text ?? '')
  const objects = house.objects.map((object) => {
    const { from, options: values = {}, seed = object.id, look: _, changes, ...own } = object
    const prop = meant.includes(object) ? of(object) : undefined
    if (!prop?.parts || errorsIn(prop.faults).length) return object
    const { parts, controls, name, lift, puts, file = from!, look } = prop
    const others = puts?.filter((one) => one !== file)
    // Of a kind more may have been asked than its file has.
    const known = Object.entries(values).filter(([option]) => controls.some((one) => one.name === option))
    return {
      ...own,
      ...(own.name === undefined && name !== undefined && { name }),
      ...(own.lift === undefined && lift !== undefined && { lift }),
      parts: structuredClone(parts),
      recipe: {
        steps: [texts.get(file)!],
        controls: structuredClone(controls),
        values: Object.fromEntries(known),
        file: {
          seed,
          high: around(object).high,
          // What it puts on itself goes along.
          ...(others?.length && { files: Object.fromEntries(others.map((one) => [one, texts.get(one)!])) }),
          ...(look && { look: structuredClone(look) }),
          ...(changes && { changes: structuredClone(changes) }),
        },
      },
    }
  })
  const faults = propFaults(house, (object) => (meant.includes(object as HouseObject) ? of(object) : undefined))
  const next = { ...house, objects }
  return { house: namesProps(next) ? next : withoutLooks(next), problems: problemsIn(house, faults, 'error') }
}

/** Nothing in it hears one any more, and the file of one may not be there. */
function withoutLooks({ look: _, ...house }: WrittenHouse): WrittenHouse {
  if (!house.floors.some(({ rooms }) => rooms.some((room) => room.look !== undefined))) return house
  const floors = house.floors.map(({ rooms, ...floor }) => {
    return { ...floor, rooms: rooms.map(({ look: _, ...room }) => room) }
  })
  return { ...house, floors }
}

/** What a file of a piece can be set to, as one JSON Schema, without making the piece; or why it can't be used. */
export async function propOptions(
  text: string,
  { timeout = ALL, signal }: Pick<PropsOptions, 'timeout' | 'signal'> = {},
): Promise<{ schema?: OptionsSchema; problems: PropFault[] }> {
  const { NoTime, ONE, programOf } = await import('./program.js')
  const program = await programOf(text, { timeout: Math.min(ONE, timeout), signal }).catch((error: unknown) => {
    if (error instanceof NoTime) return [noTime(timeout)]
    throw error
  })
  return Array.isArray(program) ? { problems: program } : { schema: schemaOf(program.options), problems: [] }
}

export interface PropCheck extends Omit<Prop, 'faults'> {
  /** Width, depth, height in metres. */
  size?: P3
  /** Errors: without `parts` it makes no piece, with them something on it is missing. Warnings: something looks wrong. */
  problems: PropFault[]
}
export interface PropCheckOptions
  extends Omit<PropsOptions, 'before'>, Pick<HouseObject, 'options' | 'seed' | 'look' | 'changes'> {
  /** How high the room is; default 2.5. */
  high?: number
  /** Those that it puts on itself, as far as they are read; `read` gets the others. */
  files?: Files
}

/** A prop by itself, for an editor of its file; `options`, `seed`, `look` and `changes`: what the person tries there. */
export async function checkProp(
  text: string,
  { options, seed, look, changes, high = USUAL_HIGH, files, ...work }: PropCheckOptions = {},
): Promise<PropCheck> {
  // No file has this name.
  const thing = { from: '', options, seed, look, changes }
  const all = { ...files, '': text }
  const textOf = reader(all, work.read)
  const around: Surroundings = () => ({ high, looks: look === undefined ? [] : [look], roll: 'house' })
  const { faults, ...prop } = (await runProps([thing], all, { ...work, around, textOf }))(thing)!
  const wrongLook =
    look === undefined
      ? []
      : typeof look === 'string'
        ? wrongInLook(look, await textOf(look))
        : readLook(look).wrong.map(({ message }) => message)
  const { parts, lift } = prop
  return {
    ...prop,
    ...(parts && { size: partsSize(parts) }),
    problems: [
      ...faults,
      ...wrongLook.map((message): PropFault => ({ severity: 'warning', message: `look: ${message}` })),
      ...(parts ? designProblems(parts, lift !== undefined) : []).map((message): PropFault => ({
        severity: 'warning',
        message,
      })),
    ],
  }
}
