/**
 * Pieces in files of their own: runs the programs a house names and puts their parts into it. The files are read by the
 * host. What runs them is only loaded when there is one to run.
 */
import { partsSize } from '../house/catalog.js'
import { type Files, textIn } from '../house/files.js'
import { problemsIn } from '../house/problem.js'
import {
  filled,
  type FindProp,
  type Prop,
  propFaults,
  type PropFault,
  type Props,
  refuseFilled,
  type WrittenHouse,
} from '../house/props.js'
import type { HouseObject, P3 } from '../house/schema.js'
import { designProblems } from '../house/workshop.js'
import type { Signal } from '../sandbox/code.js'
import type { PropProgram } from './program.js'

/** Milliseconds for all props of a house, however many there are; one run may take 3000. */
export const ALL = 15_000

export interface PropsOptions {
  /** Milliseconds for all of them; default 15000. Those there is no time for have an error that says so. */
  timeout?: number
  /** An `AbortSignal`: rejects when it says so. */
  signal?: Signal
  /** What came out the last time: only files and values that are new are run. */
  before?: Pick<Props, 'of'>
}

export type Named = Pick<HouseObject, 'from' | 'values'>

/** The same for the same file and values, in whatever order they are. */
const keyOf = ({ from, values }: Named) =>
  JSON.stringify([from, Object.entries(values ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))])

/** What came out, by `keyOf`, with the text it came out of. */
type Made = Map<string, { text: string | undefined; prop: Prop }>
const known = new WeakMap<FindProp, Made>()

/** Runs what these things name, each pair of a file and values once. */
export async function runProps(things: Named[], files: Files, options: PropsOptions = {}): Promise<FindProp> {
  const { timeout = ALL, signal, before } = options
  const end = performance.now() + timeout
  const old = before && known.get(before.of)
  const made: Made = new Map()
  const programs = new Map<string, PropProgram | PropFault>()
  for (const thing of things) {
    const key = keyOf(thing)
    if (thing.from === undefined || made.has(key)) continue
    const { text, problem } = textIn(files, thing.from)
    const same = old?.get(key)
    if (same && text !== undefined && same.text === text) made.set(key, same)
    else if (text === undefined) made.set(key, { text, prop: { controls: [], faults: [{ message: problem }] } })
    else made.set(key, await run(text, thing.values))
  }

  async function run(text: string, values: Named['values']) {
    signal?.throwIfAborted()
    const { NoTime, ONE, programOf } = await import('./program.js')
    const late = `had no time left: all props of a house may take ${(options.timeout ?? ALL) / 1000} s`
    // Nobody keeps this: the next time there may be enough.
    const without = { text: undefined, prop: { controls: [], faults: [{ message: late }] } }
    const program = programs.get(text) ?? (performance.now() < end ? programOf(text) : undefined)
    if (!program) return without
    programs.set(text, program)
    if (typeof program !== 'function') return { text, prop: { controls: [], faults: [program] } }
    const left = Math.min(ONE, end - performance.now())
    if (left <= 0) return without
    try {
      const prop = await program(values ?? {}, { timeout: left, signal })
      // With other values it would take as long.
      if (prop.endless) programs.set(text, prop.faults[0]!)
      return { text, prop }
    } catch (error) {
      if (error instanceof NoTime) return without
      throw error
    }
  }

  const of: FindProp = (object) => made.get(keyOf(object))?.prop
  known.set(of, made)
  return of
}

/**
 * Runs the programs of the props a house names, with what the host has read (`readFiles`), and gives the house with their
 * parts in it: to draw it, to measure it, to read it. The house stays as it is, and that one is changed, kept and checked
 * (`checkHouse` with `props: of`).
 */
export async function fillProps(house: WrittenHouse, files: Files, options?: PropsOptions): Promise<Props> {
  refuseFilled(house)
  const of = await runProps(house.objects, files, options)
  return { house: filled(house, of), problems: problemsIn(house, propFaults(house, of), 'error'), of }
}

/**
 * The house with copies of its props instead of their names: for a file that goes to somebody else, or to change one of
 * them by hand (`ids`). They keep their sliders. What `problems` is about still names its file.
 */
export async function embedProps(
  house: WrittenHouse,
  files: Files,
  { ids, ...options }: PropsOptions & { ids?: string[] } = {},
): Promise<{ house: WrittenHouse; problems: Props['problems'] }> {
  refuseFilled(house)
  const meant = house.objects.filter(({ id, from }) => from !== undefined && (!ids || ids.includes(id)))
  if (!meant.length) return { house, problems: [] }
  const of = await runProps(meant, files, options)
  const objects = house.objects.map((object) => {
    const { from, values = {}, ...own } = object
    const prop = meant.includes(object) ? of(object) : undefined
    if (!prop?.parts) return object
    const { parts, controls, name, lift } = prop
    const { text } = textIn(files, from!)
    return {
      ...own,
      ...(own.name === undefined && name !== undefined && { name }),
      ...(own.lift === undefined && lift !== undefined && { lift }),
      parts: structuredClone(parts),
      recipe: { steps: [text!], controls: structuredClone(controls), values: { ...values } },
    }
  })
  const faults = propFaults(house, (object) => (meant.includes(object as HouseObject) ? of(object) : undefined))
  return { house: { ...house, objects }, problems: problemsIn(house, faults, 'error') }
}

export interface PropCheck extends Omit<Prop, 'faults'> {
  /** Width, depth, height in metres. */
  size?: P3
  /** Errors: it makes no piece. Warnings: it does, but that looks wrong. */
  problems: (PropFault & { severity: 'error' | 'warning' })[]
}

/** A prop by itself, for an editor of its file; `values`: what the person has set there. */
export async function checkProp(
  text: string,
  { values, ...options }: Omit<PropsOptions, 'before'> & Pick<HouseObject, 'values'> = {},
): Promise<PropCheck> {
  const thing = { from: 'prop', values }
  const { faults, ...prop } = (await runProps([thing], { prop: text }, options))(thing)!
  const { parts, lift } = prop
  return {
    ...prop,
    ...(parts && { size: partsSize(parts) }),
    problems: [
      ...faults.map((fault) => ({ ...fault, severity: 'error' as const })),
      ...(parts ? designProblems(parts, lift !== undefined) : []).map((message) => ({
        message,
        severity: 'warning' as const,
      })),
    ],
  }
}
