/**
 * Pieces in files of their own: runs the programs a house names and puts their parts into it. The files are read by the
 * host. What runs them is only loaded when there is one to run.
 */
import { partsSize } from '../house/catalog.js'
import { type FileContent, type Files, textIn } from '../house/files.js'
import { problemsIn } from '../house/problem.js'
import {
  errorsIn,
  filled,
  type FindProp,
  type NamedProp,
  type Prop,
  propFaults,
  type PropFault,
  type Props,
  refuseFilled,
  type WrittenHouse,
} from '../house/props.js'
import type { Floor, HouseObject, P3, Part } from '../house/schema.js'
import { validateObject } from '../house/validate.js'
import { designProblems, named } from '../house/workshop.js'
import type { Signal } from '../sandbox/code.js'
import { chance } from '../sandbox/dice.js'
import { optionFaults, type OptionsSchema, schemaOf, valuesOf } from '../sandbox/options.js'
import { onto } from './onto.js'
import type { PropProgram } from './program.js'

/** Milliseconds for all props of a house, however many there are; one run may take 3000. */
export const ALL = 15_000
/** More than any piece of furniture has, with all that is on it. */
const MOST_PARTS = 2000
/** Things on a piece, and on those. */
const MOST_PUTS = 100
/** A tray on a table, a cup on the tray, a spoon on the cup. */
const DEEPEST = 3
/** Metres, where nobody knows the floor. */
const USUAL_HIGH = 2.5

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
   * Reads the files that props put on themselves: nobody knows them before a run. Without it `puts` says which ones there
   * are; those that are not in `files` are an error until they are.
   */
  read?: ReadProp
}

/** How high the room on such a floor is. */
export type Heights = (floor: string | undefined) => number
export const heightsOf =
  (floors: readonly Floor[] | undefined): Heights =>
  (floor) =>
    floors?.find(({ id }) => id === floor)?.height ?? USUAL_HIGH

interface Asked {
  from: string
  options: NonNullable<HouseObject['options']>
  seed: number | string
  high: number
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
const keyOf = ({ from, options, high }: Asked) =>
  JSON.stringify([from, high, Object.entries(options).sort(([a], [b]) => (a < b ? -1 : 1))])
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

/** Runs what these things name, each file once for the same options, and for each seed when it has dice. */
export async function runProps(
  things: readonly NamedProp[],
  files: Files,
  { timeout = ALL, signal, before, read, heights = heightsOf([]) }: PropsOptions & { heights?: Heights } = {},
): Promise<FindProp> {
  const end = performance.now() + timeout
  const old = before && known.get(before.of)
  const made: Made = new Map()
  const programs = new Map<string, PropProgram | PropFault[]>()
  const texts = new Map<string, ReturnType<typeof textIn>>()
  const asked = ({ from = '', options, seed, id = '', floor }: NamedProp): Asked => {
    return { from, options: options ?? {}, seed: seed ?? id, high: heights(floor) }
  }

  async function textOf(name: string) {
    let text = texts.get(name)
    if (!text) {
      const own = Object.hasOwn(files, name) || !read ? files : { [name]: await contentOf(read, name) }
      texts.set(name, (text = textIn(own, name)))
    }
    return text
  }
  async function isSame({ texts, late }: Entry) {
    if (late) return false
    for (const [name, text] of texts) if (contentIn(await textOf(name)) !== text) return false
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

  async function run({ from, options, seed, high }: Asked, below: readonly string[]): Promise<Entry> {
    signal?.throwIfAborted()
    const { controlsOf, NoTime, ONE, programOf } = await import('./program.js')
    const read = await textOf(from)
    const { text, problem } = read
    const entry = (prop: Partial<Prop>, more: Partial<Entry> = {}): Entry => ({
      prop: { controls: [], faults: [], ...prop },
      texts: new Map([[from, contentIn(read)]]),
      count: 0,
      deep: 0,
      ...more,
    })
    if (text === undefined) return entry({ faults: [failed(problem)] })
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
      const fine = Object.fromEntries(
        Object.entries(options).filter(([name]) => !wrong.some(({ key }) => key === name)),
      )
      const controls = controlsOf(program.options, fine)
      if (wrong.length)
        return entry({ controls, faults: wrong.map(({ key, message }) => failed(message, { option: key })) })
      const roll = (name: string) => ((rolled = true), chance(seed, name))
      const { puts, ...own } = await program.run({ high }, roll, valuesOf(program.options, fine), limits())
      // With other options it would take as long.
      if (own.faults.some(({ endless }) => endless)) programs.set(text, own.faults)
      const whole = entry({ ...own, controls }, rolled ? { rolled } : {})
      if (own.faults.some(({ severity }) => severity === 'error')) delete whole.prop.parts
      else await fit(whole, puts, seed, [...below, from], high)
      return whole
    } catch (error) {
      if (!(error instanceof NoTime)) throw error
      return entry({ faults: [noTime(timeout)] }, { late: true })
    }
  }

  /** Puts the other pieces on it. One that fails is left out, and that is told; the rest is there. */
  async function fit(
    entry: Entry,
    puts: Awaited<ReturnType<PropProgram['run']>>['puts'],
    seed: Asked['seed'],
    chain: string[],
    high: number,
  ) {
    const { prop, texts } = entry
    const names = new Set<string>()
    for (const { id, from, line, at, turn, options = {}, seed: own = `${seed}/${id}` } of puts) {
      const say = (message: string, { endless }: Partial<PropFault> = {}) =>
        prop.faults.push(failed(`put "${id}": ${message}`, { line, ...(endless && { endless }) }))
      names.add(from)
      if (chain.includes(from) || chain.length > DEEPEST) {
        entry.only = true
        say(
          chain.includes(from)
            ? `the file "${from}" would stand on itself`
            : `at most ${DEEPEST} pieces can stand on each other`,
        )
        continue
      }
      const child = await make({ from, options, seed: own, high }, chain)
      entry.count += 1 + child.count
      entry.deep = Math.max(entry.deep, 1 + child.deep)
      if (child.late) entry.late = true
      if (child.only) entry.only = true
      if (child.rolled) entry.rolled = true
      for (const [name, text] of child.texts) texts.set(name, text)
      for (const name of child.prop.puts ?? []) names.add(name)
      for (const fault of errorsIn(child.prop.faults)) say(behind(from, fault), fault)
      if (entry.count > MOST_PUTS) {
        say(`at most ${MOST_PUTS} things can stand on a piece, with those on them`)
        break
      }
      ;(prop.parts as Part[]).push(...onto(child.prop.parts ?? [], { id, at, turn }))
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
  const of = await runProps(house.objects, files, { ...options, heights: heightsOf(house.floors) })
  return {
    house: filled(house, of),
    problems: problemsIn(house, propFaults(house, of), 'error'),
    of,
    puts: [...new Set(house.objects.flatMap((object) => of(object)?.puts ?? []))],
  }
}

/**
 * The house with copies of its props instead of their names: for a file that goes to somebody else, or to change one of
 * them by hand (`ids`). They keep their sliders and their seed. What `problems` is about still names its file.
 */
export async function embedProps(
  house: WrittenHouse,
  files: Files,
  { ids, read, ...options }: PropsOptions & { ids?: string[] } = {},
): Promise<{ house: WrittenHouse; problems: Props['problems'] }> {
  refuseFilled(house)
  const meant = house.objects.filter(({ id, from }) => from !== undefined && (!ids || ids.includes(id)))
  if (!meant.length) return { house, problems: [] }
  const heights = heightsOf(house.floors)
  // What they put on themselves goes along.
  const all: Record<string, FileContent> = { ...files }
  const more = read && (async (name: string) => (all[name] = await contentOf(read, name)))
  const of = await runProps(meant, files, { ...options, ...(more && { read: more }), heights })
  const faults = propFaults(house, (object) => (meant.includes(object as HouseObject) ? of(object) : undefined))
  const wrong = new Set(faults.map(({ item }) => item))
  const objects = house.objects.map((object) => {
    const { from, options: values = {}, seed = object.id, ...own } = object
    const prop = meant.includes(object) && !wrong.has(object) ? of(object) : undefined
    if (!prop?.parts) return object
    const { parts, controls, name, lift, puts } = prop
    return {
      ...own,
      ...(own.name === undefined && name !== undefined && { name }),
      ...(own.lift === undefined && lift !== undefined && { lift }),
      parts: structuredClone(parts),
      recipe: {
        steps: [textIn(all, from!).text!],
        controls: structuredClone(controls),
        values: { ...values },
        file: {
          seed,
          high: heights(own.floor),
          ...(puts && { files: Object.fromEntries(puts.map((file) => [file, textIn(all, file).text!])) }),
        },
      },
    }
  })
  return { house: { ...house, objects }, problems: problemsIn(house, faults, 'error') }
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
export interface PropCheckOptions extends Omit<PropsOptions, 'before'>, Pick<HouseObject, 'options' | 'seed'> {
  /** How high the room is; default 2.5. */
  high?: number
  /** Those that it puts on itself, as far as they are read; `read` gets the others. */
  files?: Files
}

/** A prop by itself, for an editor of its file; `options` and `seed`: what the person tries there. */
export async function checkProp(
  text: string,
  { options, seed, high = USUAL_HIGH, files, ...work }: PropCheckOptions = {},
): Promise<PropCheck> {
  // No file has this name.
  const thing = { from: '', options, seed }
  const { faults, ...prop } = (await runProps([thing], { ...files, '': text }, { ...work, heights: () => high }))(
    thing,
  )!
  const { parts, lift } = prop
  return {
    ...prop,
    ...(parts && { size: partsSize(parts) }),
    problems: [
      ...faults,
      ...(parts ? designProblems(parts, lift !== undefined) : []).map((message): PropFault => ({
        severity: 'warning',
        message,
      })),
    ],
  }
}
