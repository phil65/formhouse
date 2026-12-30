/** Runs the file of a prop: options, and a function that gives back parts and what stands on them. */
import type { Prop, PropFault } from '../house/props.js'
import { isRecord, LONGEST_PART } from '../house/shapes.js'
import type { Control, HouseObject, P3, Part } from '../house/schema.js'
import { validateObject } from '../house/validate.js'
import { CodeError, fail, type RunOptions } from '../sandbox/code.js'
import { type Level, type Meta, metaIn } from '../meta.js'
import { type Generator, generatorOf, type Help, NO_FUNCTION } from '../sandbox/generator.js'
import { type Option, type Options, optionsIn, type OptionValues, textsOf, valuesOf } from '../sandbox/options.js'
import { got } from '../sandbox/words.js'

/** Milliseconds for one run. */
export const ONE = 3000
/** Bytes of what a run gives back: 2000 parts have some 300,000. */
const LARGEST = 500_000

const WORKSHOP = 'is only in the workshop'
const REFUSE = {
  param: `param() ${WORKSHOP}: here it is an option, export const options = { width: { type: 'number', minimum: 0.6, maximum: 1.4, default: 0.8 } }, and set.width`,
  piece: `piece() ${WORKSHOP}: give back { name, lift, parts }`,
  mine: `mine() ${WORKSHOP}: put(id, { from, at }) takes a piece from another file`,
  setParam: `setParam() ${WORKSHOP}: change the default of the option, or set it in the options of the house`,
  look: `look() ${WORKSHOP}: nobody sees pictures of this run`,
  show: `show() ${WORKSHOP}: nobody sees pictures of this run`,
}
const NO_PIECE =
  'there is no "export default function (where, dice, set)" that gives back { name, parts: [part("seat", { shape, size, at, surface }), …] }. ' +
  "What was a param() is in export const options = { width: { type: 'number', minimum: 0.6, maximum: 1.4, default: 0.8 } }, and is set.width"

/** What the function of a piece hears of its surroundings: little, for where it stands depends on how large it is. */
export interface Where {
  /** How high the room is, in metres. */
  high: number
}

/** A piece from another file that stands on this one; its parts become parts of this one. */
export interface PutFields {
  /** The name of the file, as the house would have it. */
  from: string
  options?: OptionValues
  /** Without one it follows from that of the piece and the id here. */
  seed?: number | string
  /** The middle of its lower face, in the frame of the piece. */
  at?: P3
  /** Degrees around the vertical axis. */
  turn?: number
}
export type Put = PutFields & { id: string }
/** With where the file says so. */
export type Placed = Required<Pick<Put, 'id' | 'from' | 'at' | 'turn'>> &
  Pick<Put, 'options' | 'seed'> & { line: number | undefined }

/** What came of a run; with an error there are no parts. */
export interface Made extends Pick<Prop, 'name' | 'as' | 'lift' | 'faults'> {
  parts: Part[]
  puts: Placed[]
}

/** It got less than a run may take, and wasn't done by then. */
export class NoTime extends Error {}

/** What the file of a piece or a room says about itself. */
export interface About {
  meta?: Meta
  /** Warnings for whoever writes it: it works all the same. */
  aside: PropFault[]
}
export function aboutOf(generator: Generator, said: unknown, level: Level): About {
  const { meta, wrong } = metaIn(said, level)
  const aside = wrong.map(({ message, field }): PropFault => {
    const line = generator.lineOf('meta', field)
    return { severity: 'warning', message, ...(line !== undefined && { line }) }
  })
  return { ...(meta && { meta }), aside }
}

export interface PropProgram extends About {
  options: Options
  /** `set` has every option. Rejects when it is aborted, or with `NoTime`. */
  run(where: Where, roll: (name: string) => number, set: OptionValues, limits: RunOptions): Promise<Made>
}

const error = (message: string, line?: number): PropFault => ({
  severity: 'error',
  message,
  ...(line !== undefined && { line }),
})
const broken = (...faults: PropFault[]): Made => ({ parts: [], puts: [], faults })

/** Reads it, which runs what stands outside of its function: once for as many options and seeds as there are. */
export async function programOf(text: string, limits: RunOptions = {}): Promise<PropProgram | PropFault[]> {
  try {
    const generator = generatorOf(text, { timeout: ONE, most: LARGEST, helpers: ['part', 'put'], refuse: REFUSE })
    const found = await generator.constants(['options', 'meta'], limits)
    const { options, wrong } = optionsIn(found.options)
    if (wrong.length)
      return wrong.map(({ message, name }) => error(`can't run: ${message}`, generator.lineOf('options', name)))
    return { options, ...aboutOf(generator, found.meta, 'piece'), run: (...given) => runOnce(generator, ...given) }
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
  if (message === NO_FUNCTION) return error(`can't run: ${NO_PIECE}`)
  // The first line says it; the others show the code around it.
  return error(`${kind === 'read' ? "can't run" : 'stopped'}: ${message.split('\n')[0]}`, line)
}

async function runOnce(
  generator: Generator,
  where: Where,
  roll: (name: string) => number,
  set: OptionValues,
  limits: RunOptions,
): Promise<Made> {
  /** What the helpers made, by name, with the line of the call. */
  const made = new Map<string, { helper: string; line: number | undefined }>()
  const help: Help = (helper, name, fields, line) => {
    if (typeof name !== 'string' || !name.trim()) throw fail(`${helper}(name, { … }): the name is missing`)
    if (!isRecord(fields)) throw fail(`${helper}("${name}", { … }): the fields are missing`)
    if (made.has(name)) throw fail(`there is a "${name}" already: each has a name of its own`)
    const plain = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
    const own = helper === 'part' ? { ...plain, name } : { ...plain, id: name }
    const wrong = helper === 'part' ? wrongPiece({ parts: [own as unknown as Part] }) : wrongPut(own)
    if (wrong) throw fail(wrong)
    made.set(name, { helper, line })
    return own
  }
  let value: unknown
  try {
    value = await generator.make(where, roll, { settings: set, help, ...limits })
  } catch (problem) {
    return broken(faultOf(problem, limits))
  }
  return sorted(rounded(value), made)
}

/** Numbers as in a file, to a tenth of a millimetre: that is the same in every engine. */
export const rounded = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v)) ?? 'null',
  )

/** Lists in lists are fine, and `false` for what is only there sometimes: a file can say `set.pillow && part(…)`. */
function sorted(value: unknown, made: Map<string, { helper: string; line: number | undefined }>): Made {
  const like = 'give back { name, parts: [part(…), …] }'
  if (!isRecord(value) || !Array.isArray(value.parts)) return broken(error(`gives back ${got(value)}: ${like}`))
  const { parts: given, name, as, lift, ...more } = value
  const [odd] = Object.keys(more)
  if (odd) return broken(error(`gives back "${odd}", but there is only name, as, lift and parts`))
  const parts: Part[] = []
  const puts: Placed[] = []
  const back = new Set<string>()
  for (const one of (given as unknown[]).flat(Infinity).filter(Boolean)) {
    const { name: part, id } = isRecord(one) ? one : {}
    const own = String(id ?? part)
    const call = made.get(own)
    if (!call || (call.helper === 'put') !== (id !== undefined))
      return broken(error(`gives back something that no part(…) or put(…) made: ${got(one)}`))
    if (back.has(own)) return broken(error(`gives back "${own}" twice`, call.line))
    back.add(own)
    if (call.helper === 'part') parts.push(one as Part)
    else {
      // It may have been changed since.
      const wrong = wrongPut(one as Record<string, unknown>)
      if (wrong) return broken(error(wrong, call.line))
      puts.push({ at: [0, 0, 0], turn: 0, ...(one as Put), line: call.line })
    }
  }
  if (!back.size) return broken(error(`makes no parts: ${like}`))
  // With things on it only it is one, too.
  const wrong = wrongPiece({
    ...(name !== undefined && { name }),
    ...(as !== undefined && { as }),
    ...(lift !== undefined && { lift }),
    parts: parts.length ? parts : [{ shape: 'box', size: [1, 1, 1], surface: 'wood' }],
  })
  if (wrong) return broken(error(`gives back what is no piece: ${wrong}`))
  return {
    parts,
    puts,
    ...(typeof name === 'string' && { name }),
    ...(typeof as === 'string' && { as }),
    ...(typeof lift === 'number' && { lift }),
    faults: lost([...made].filter(([name]) => !back.has(name))),
  }
}

/** Mostly somebody forgot to give it back. It costs nothing but time, so it is only a warning. */
function lost(names: [string, { helper: string; line: number | undefined }][]): PropFault[] {
  const [first] = names
  if (!first) return []
  const [name, { helper, line }] = first
  const all = names.length > 1 ? ` and ${names.length - 1} more are` : ' is'
  const message = `${helper} "${name}"${all} made but not given back: put what ${helper}(…) returns into parts, or make it only when it is needed`
  return [{ ...error(message, line), severity: 'warning' }]
}

function wrongPiece(piece: Partial<Record<keyof HouseObject, unknown>>): string | undefined {
  const [first] = validateObject({ type: 'custom', ...piece })
  return first?.replace(/^object "piece"(, |: )/, '')
}

const PUT = ['from', 'at', 'turn', 'options', 'seed']
/** What is wrong with a `put`, also with one that was changed by hand. */
export function wrongPut({ id, ...fields }: Record<string, unknown>): string | undefined {
  const { from, at = [0, 0, 0], turn = 0, options, seed } = fields
  const own = `put "${String(id)}"`
  const odd = Object.keys(fields).find((key) => !PUT.includes(key))
  if (odd) return `${own} has no field "${odd}": there are ${PUT.join(', ')}`
  if (
    !Array.isArray(at) ||
    at.length !== 3 ||
    !at.every((n) => Number.isFinite(n) && Math.abs(n as number) <= LONGEST_PART)
  )
    return `${own}: at must be [x, y, z] in metres, got ${got(at)}`
  if (!Number.isFinite(turn)) return `${own}: turn must be a number of degrees, got ${got(turn)}`
  const [first] = validateObject({
    type: 'custom',
    from,
    ...(options !== undefined && { options }),
    ...(seed !== undefined && { seed }),
  })
  if (from === undefined) return `${own} needs from, the name of a file such as "cup.prop.ts"`
  return first?.replace(/^object "piece"/, own)
}

/** What a host that knows no schema makes sliders and switches of. */
export function controlsOf(options: Options, set: OptionValues): Control[] {
  const all = valuesOf(options, set)
  return Object.entries(options).map(([name, option]) => ({
    name,
    ...kindOf(option, all[name]!),
    value: all[name]!,
    initial: option.default,
  }))
}

function kindOf(
  option: Option,
  value: number | string | boolean,
): Pick<Control, 'kind' | 'min' | 'max' | 'step' | 'whole' | 'options'> {
  if (option.type === 'boolean') return { kind: 'switch' }
  if (option.type === 'string') {
    const texts = textsOf(option)
    if (!texts.length) return { kind: 'color' }
    // Where a color will do as well, one that is there already is one more to choose.
    const colors = 'anyOf' in option ? [option.default, String(value)] : []
    return { kind: 'choice', options: [...new Set([...texts, ...colors])] }
  }
  const { minimum: min, maximum: max, type } = option
  const whole = type === 'integer'
  const step = option.multipleOf ?? (whole ? 1 : max - min > 0.3 ? 0.01 : 0.005)
  return { kind: 'number', min, max, step, ...(whole && { whole }) }
}
