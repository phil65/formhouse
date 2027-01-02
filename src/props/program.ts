/** Runs the file of a prop: options, and a function that gives back parts and what stands on them. */
import { rounded } from '../house/text-utils.js'
import { fail, type Generator, type Help, type RunOptions } from 'madmanscript'
import { partBoxes } from '../house/catalog.js'
import { placed, transformPart, turnPose } from '../house/expand.js'
import { type PieceChoice, pieceChoiceFault } from '../house/look.js'
import type { Prop, PropFault } from '../house/props.js'
import { boundedFlat, FlatLimitError, isRecord, LONGEST_PART } from '../house/shapes.js'
import type { HouseObject, OptionValue, P3, Part } from '../house/schema.js'
import { validateObject } from '../house/validate.js'
import type { Options } from '../sandbox/options.js'
import { got } from '../sandbox/words.js'
import { namedSurface } from './colors.js'
import { arc, arcPoints, offset } from './arc.js'
import { cutAll, wholeText } from './cut-all.js'
import { type About, error, faultOf, readProp } from './read.js'

/** The functions there are in the file of a piece. */
export const HELPERS = ['part', 'put', 'group', 'box', 'arc', 'arcPoints', 'offset', 'cutAll', 'baseColor'] as const
/** Files from before these were there may have functions of their own by such names. */
const LATER = HELPERS.slice(2)
/** Parts that one call of `group` or `box` takes or makes: no time limit stops what the host does in a call. */
const MOST_AT_ONCE = 2000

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
  /** The name of the file, as the house would have it, or a list or weights of names. */
  from: PieceChoice
  options?: Record<string, OptionValue>
  /** Without one it follows from that of the piece and the id here. */
  seed?: number | string
  /** The middle of its lower face, in the frame of the piece. */
  at?: P3
  /** Degrees around the vertical axis. */
  turn?: number
  /** The room there is, in metres, [width, depth, height] around and above `at`. */
  within?: P3
}
export type Put = PutFields & { id: string }
/** With where the file says so. */
export type Placed = Required<Pick<Put, 'id' | 'from' | 'at' | 'turn'>> &
  Pick<Put, 'options' | 'seed' | 'within'> & {
    line: number | undefined
    /** Degrees `within` was turned by enclosing `group()` calls, so fitting compares in the spot's own frame. */
    withinTurn?: number
  }

/** Edges and size of one or more parts, rounded to a tenth of a millimetre. */
export interface BoxBounds {
  left: number
  right: number
  front: number
  back: number
  bottom: number
  top: number
  size: P3
}

/** What came of a run; with an error there are no parts. */
export interface Made extends Pick<Prop, 'name' | 'as' | 'lift' | 'faults'> {
  parts: Part[]
  puts: Placed[]
}

export { type About, NoTime, ONE } from './read.js'

export interface PropProgram extends About {
  options: Options
  /** `set` has every option. Rejects when it is aborted, or with `NoTime`. */
  run(
    where: Where,
    roll: (name: string) => number,
    set: Record<string, OptionValue>,
    limits: RunOptions,
    materials?: string[],
  ): Promise<Made>
}

const broken = (...faults: PropFault[]): Made => ({ parts: [], puts: [], faults })
const round = (n: number) => Math.round(n * 1e4) / 1e4 + 0

/** Reads it, which runs what stands outside of its function: once for as many options and seeds as there are. */
export async function programOf(text: string, limits: RunOptions = {}): Promise<PropProgram | PropFault[]> {
  const settings = { most: LARGEST, helpers: HELPERS, yielding: LATER, refuse: REFUSE }
  const program = await readProp(text, 'piece', settings, limits, NO_PIECE)
  if (Array.isArray(program)) return program
  const { generator, ...about } = program
  return { ...about, run: (...given) => runOnce(generator, about.options, ...given) }
}

interface MadeEntry {
  helper: 'part' | 'put'
  line: number | undefined
  /** Consumed by `group(…)` or `cutAll(…)`: its name may be used again, and `lost()` won't warn on it. */
  grouped: boolean
  /** Degrees an enclosing `group()` turned a `put`'s `within` frame. */
  withinTurn?: number
}

const isSpot = (v: unknown): v is P3 =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= LONGEST_PART)
const isRotate = (v: unknown): v is number | P3 =>
  (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 3600) ||
  (Array.isArray(v) &&
    v.length === 3 &&
    v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 3600))

const GROUP_FIELDS = ['parts', 'at', 'about', 'rotate', 'toward', 'mirror']

async function runOnce(
  generator: Generator,
  options: Options,
  where: Where,
  roll: (name: string) => number,
  set: Record<string, OptionValue>,
  limits: RunOptions,
  materials: string[] = [],
): Promise<Made> {
  /** What the helpers made, by name, with the line of the call. */
  const made = new Map<string, MadeEntry>()
  const refuseTwice = (name: string) => {
    if (made.get(name)?.grouped === false) throw fail(`there is a "${name}" already: each has a name of its own`)
  }
  const reserve = (name: string, helper: 'part' | 'put', line: number | undefined, withinTurn?: number) => {
    refuseTwice(name)
    made.set(name, { helper, line, grouped: false, ...(withinTurn ? { withinTurn } : {}) })
  }
  const flat = (given: unknown, where: string): unknown[] => {
    try {
      return boundedFlat(given, { maxVisited: MOST_AT_ONCE * 4 })
    } catch (problem) {
      if (problem instanceof FlatLimitError) throw fail(`${where}: ${problem.message}`)
      throw problem
    }
  }
  const measure = (given: unknown): BoxBounds => {
    const list = flat(given, 'box(parts)')
    if (!list.length) throw fail('box(parts): give at least one part')
    if (list.length > MOST_AT_ONCE) throw fail(`box(parts): ${list.length} parts, at most ${MOST_AT_ONCE}`)
    const parts: Part[] = []
    for (const one of list) {
      if (!isRecord(one)) throw fail(`box(parts): expected a part from part(…) or group(…), got ${got(one)}`)
      const id = typeof one.id === 'string' ? one.id : undefined
      const call = id !== undefined ? made.get(id) : typeof one.name === 'string' ? made.get(one.name) : undefined
      if (call?.helper === 'put' || ('from' in one && !('shape' in one)))
        throw fail(
          `box() can't measure put "${String(one.id ?? '')}": another file only runs after this one has finished`,
        )
      if (typeof one.shape === 'string') {
        // Also one that part(…) made: it may have been changed since.
        const wrong = wrongPiece({ parts: [one as unknown as Part] })
        if (wrong) throw fail(`box(): ${wrong}`)
        parts.push(one as unknown as Part)
        continue
      }
      throw fail(`box(parts): expected a part from part(…) or group(…), got ${got(one)}`)
    }
    const [min, max]: [P3, P3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]] // prettier-ignore
    for (const part of parts)
      for (const own of partBoxes(part))
        for (const i of [0, 1, 2] as const) {
          min[i] = Math.min(min[i], own.min[i])
          max[i] = Math.max(max[i], own.max[i])
        }
    const [left, front, bottom] = min.map(round) as P3
    const [right, back, top] = max.map(round) as P3
    const size = max.map((v, i) => round(v - min[i]!)) as P3
    return { left, right, front, back, bottom, top, size }
  }
  const aside: PropFault[] = []
  const cutThrough = (given: unknown, cuts: unknown, line: number | undefined): Part[] => {
    const list = flat(given, 'cutAll(parts, cuts)')
    const entries = list.map((one) => {
      const { name, id } = isRecord(one) ? one : {}
      if (id !== undefined && made.get(String(id))?.helper === 'put')
        throw fail(
          `cutAll(parts, cuts): can't cut put "${String(id)}": another file only runs after this one has finished`,
        )
      const entry = made.get(String(name))
      if (entry?.helper !== 'part')
        throw fail(`cutAll(parts, cuts): parts must come from part(…) or group(…), got ${got(one)}`)
      return entry
    })
    const { parts, whole } = cutAll(list, cuts)
    const text = wholeText(whole)
    // First what is free now, then the new names: whoever catches the error goes on with what there was.
    const isKept = (now: Part[], i: number) => now.length === 1 && now[0]!.name === (list[i] as Part).name
    const free = new Set(entries.filter((_, i) => !isKept(parts[i]!, i)))
    const names = parts.flatMap((now, i) => (isKept(now, i) ? [] : now.map(({ name }) => name!)))
    const twice = names.find((name, i) => {
      const entry = made.get(name)
      return names.indexOf(name) < i || (entry && !entry.grouped && !free.has(entry))
    })
    if (twice) throw fail(`cutAll(parts, cuts): there is a "${twice}" already, and one of the copies would be called so, too`) // prettier-ignore
    if (text) aside.push({ ...error(text, line), severity: 'warning' })
    for (const entry of free) entry.grouped = true
    for (const name of names) reserve(name, 'part', line)
    return parts.flat()
  }
  const groupOf = (name: unknown, fields: unknown, line: number | undefined): (Part | Put)[] => {
    if (typeof name !== 'string' || !name.trim()) throw fail('group(name, { parts, … }): the name is missing')
    if (!isRecord(fields)) throw fail(`group("${name}", { parts, … }): the fields are missing`)
    const own = `group("${name}")`
    const odd = Object.keys(fields).find((key) => !GROUP_FIELDS.includes(key))
    if (odd) throw fail(`${own} has no field "${odd}": there are ${GROUP_FIELDS.join(', ')}`)
    const { parts: given, at, about, rotate, toward, mirror } = fields
    if (!Array.isArray(given)) throw fail(`${own}: parts must be a list of part(…), put(…) or group(…)`)
    if (at !== undefined && !isSpot(at)) throw fail(`${own}: at must be [x, y, z] in metres, got ${got(at)}`)
    if (about !== undefined && !isSpot(about))
      throw fail(`${own}: about must be [x, y, z] in metres, got ${got(about)}`)
    if (rotate !== undefined && !isRotate(rotate))
      throw fail(`${own}: rotate must be degrees around z or [x, y, z] degrees, got ${got(rotate)}`)
    if (toward !== undefined && !isSpot(toward))
      throw fail(`${own}: toward must be [x, y, z] in metres, got ${got(toward)}`)
    if (rotate !== undefined && toward !== undefined) throw fail(`${own}: use rotate or toward, not both`)
    const pivot = about ?? ([0, 0, 0] as P3)
    if (toward && pivot.every((v, i) => v === toward[i])) throw fail(`${own}: toward must differ from about`)
    if (mirror !== undefined && mirror !== 'x' && mirror !== 'y' && mirror !== 'xy')
      throw fail(`${own}: mirror must be "x", "y" or "xy", got ${got(mirror)}`)

    const items = flat(given, own)
    if (items.length > MOST_AT_ONCE) throw fail(`${own}: ${items.length} parts, at most ${MOST_AT_ONCE}`)
    const op = {
      ...(mirror && { mirror: mirror as 'x' | 'y' | 'xy' }),
      ...(about && { about }),
      ...(rotate !== undefined && { rotate }),
      ...(toward && { toward }),
      ...(at && { at }),
    }
    const out: (Part | Put)[] = []
    const consumed = new Set<MadeEntry>()
    const added: { name: string; helper: 'part' | 'put'; withinTurn?: number }[] = []
    for (const one of items) {
      const { name: partName, id } = isRecord(one) ? one : {}
      const key = String(id ?? partName)
      const call = made.get(key)
      if (!call || (call.helper === 'put') !== (id !== undefined))
        throw fail(`${own}: parts must come from part(…), put(…) or group(…), got ${got(one)}`)
      consumed.add(call)
      if (call.helper === 'part') {
        // It may have been changed since.
        const broken = wrongPiece({ parts: [one as unknown as Part] })
        if (broken) throw fail(`${own}: ${broken}`)
        const result = transformPart(one as unknown as Part, op)
        if (typeof result === 'string') throw fail(`${own}: ${result}`)
        if (out.length + result.length > MOST_AT_ONCE)
          throw fail(
            `${own}: more than ${MOST_AT_ONCE} parts come of it. Turned out of its plane, a part with mirror or repeat becomes one part for each copy: take fewer copies`,
          )
        for (let i = 0; i < result.length; i++) {
          const item = result[i]!
          const suffix = result.length > 1 ? ` ${i + 1}` : ''
          const full = `${name} ${item.name ?? ''}${suffix}`.trim()
          const next: Part = {
            ...item,
            name: full,
            ...(item.joint && { joint: { ...item.joint, name: `${name} ${item.joint.name}` } }),
          }
          const wrong = wrongPiece({ parts: [next] })
          if (wrong) throw fail(`${own}: ${wrong}`)
          added.push({ name: full, helper: 'part' })
          out.push(next)
        }
      } else {
        const put = one as unknown as Put
        if (mirror) throw fail(`${own}: can't mirror put "${put.id}"`)
        if (out.length + 1 > MOST_AT_ONCE) throw fail(`${own}: more than ${MOST_AT_ONCE} parts come of it`)
        let pos: P3 = put.at ?? [0, 0, 0]
        let turn = put.turn ?? 0
        let withinTurn = call.withinTurn ?? 0
        if (rotate !== undefined || toward !== undefined) {
          const pose = turnPose(toward ? { about: pivot, toward } : { about: pivot, rotate: rotate! })
          if (Math.abs(pose.turn[2][2] - 1) > 1e-6)
            throw fail(`${own}: put "${put.id}" can only turn around the vertical axis`)
          const dz = (Math.atan2(pose.turn[1][0], pose.turn[0][0]) * 180) / Math.PI
          pos = placed(pose, pos)
          turn += dz
          if (put.within) withinTurn += dz
        }
        if (at) pos = [pos[0] + at[0], pos[1] + at[1], pos[2] + at[2]]
        const full = `${name} ${put.id}`
        const next: Put = {
          ...put,
          id: full,
          at: pos.map(round) as P3,
          turn: round(turn % 360),
        }
        const wrong = wrongPut(next as unknown as Record<string, unknown>)
        if (wrong) throw fail(`${own}: ${wrong}`)
        added.push({ name: full, helper: 'put', ...(withinTurn ? { withinTurn: round(withinTurn % 360) } : {}) })
        out.push(next)
      }
    }
    const seen = new Set<string>()
    for (const { name: full } of added) {
      const existing = made.get(full)
      if (seen.has(full) || (existing && !existing.grouped && !consumed.has(existing)))
        throw fail(`there is a "${full}" already: each has a name of its own`)
      seen.add(full)
    }
    for (const entry of consumed) entry.grouped = true
    for (const { name: full, helper, withinTurn } of added) reserve(full, helper, line, withinTurn)
    return out
  }
  const help: Help = (helper, name, fields, line) => {
    if (helper === 'baseColor') {
      const hex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
      if (hex(name)) return name
      if (hex(fields)) return fields
      const key = Object.keys(options).find((key) => set[key] === name && hex(options[key]!.default))
      return key ? options[key]!.default : '#b98d63'
    }
    if (helper === 'box') return measure(name)
    if (helper === 'arc') return arc(name)
    if (helper === 'arcPoints') return arcPoints(name)
    if (helper === 'offset') return offset(name, fields)
    if (helper === 'group') return groupOf(name, fields, line)
    if (helper === 'cutAll') return cutThrough(name, fields, line)
    if (typeof name !== 'string' || !name.trim()) throw fail(`${helper}(name, { … }): the name is missing`)
    if (!isRecord(fields)) throw fail(`${helper}("${name}", { … }): the fields are missing`)
    refuseTwice(name)
    const plain = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
    if (helper === 'part')
      for (const key of ['surface', 'accent'])
        if (typeof plain[key] === 'string') plain[key] = namedSurface(plain[key], materials)
    const own = helper === 'part' ? { ...plain, name } : { ...plain, id: name }
    const wrong = helper === 'part' ? wrongPiece({ parts: [own as unknown as Part] }) : wrongPut(own)
    if (wrong) throw fail(wrong)
    reserve(name, helper as 'part' | 'put', line)
    return own
  }
  let value: unknown
  try {
    value = await generator.make(where, roll, { settings: set, help, ...limits })
  } catch (problem) {
    return broken(faultOf(problem, limits, NO_PIECE))
  }
  const result = sorted(rounded(value), made)
  return aside.length ? { ...result, faults: [...result.faults, ...aside] } : result
}

/** Lists in lists are fine, and `false` for what is only there sometimes: a file can say `set.pillow && part(…)`. */
function sorted(value: unknown, made: Map<string, MadeEntry>): Made {
  const like = 'give back { name, parts: [part(…), …] }'
  if (!isRecord(value) || !Array.isArray(value.parts)) return broken(error(`gives back ${got(value)}: ${like}`))
  const { parts: given, name, as, lift, ...more } = value
  const [odd] = Object.keys(more)
  if (odd) return broken(error(`gives back "${odd}", but there is only name, as, lift and parts`))
  const parts: Part[] = []
  const puts: Placed[] = []
  const back = new Set<string>()
  let items: unknown[]
  try {
    items = boundedFlat(given)
  } catch (problem) {
    if (problem instanceof FlatLimitError) return broken(error(problem.message))
    throw problem
  }
  for (const one of items) {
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
      puts.push({
        at: [0, 0, 0],
        turn: 0,
        ...(one as Put),
        line: call.line,
        ...(call.withinTurn && { withinTurn: call.withinTurn }),
      })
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
    faults: lost([...made].filter(([name, entry]) => !entry.grouped && !back.has(name))),
  }
}

/** Mostly somebody forgot to give it back. It costs nothing but time, so it is only a warning. */
function lost(names: [string, MadeEntry][]): PropFault[] {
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

const PUT = ['from', 'at', 'turn', 'options', 'seed', 'within']
/** What is wrong with a `put`, also with one that was changed by hand. */
export function wrongPut({ id, ...fields }: Record<string, unknown>): string | undefined {
  const { from, at = [0, 0, 0], turn = 0, options, seed, within } = fields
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
  if (
    within !== undefined &&
    (!Array.isArray(within) ||
      within.length !== 3 ||
      !within.every((n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= LONGEST_PART))
  )
    return `${own}: within must be [width, depth, height] in metres above 0, got ${got(within)}`
  if (from === undefined) return `${own} needs from, the name of a file such as "cup.prop.ts"`
  if (typeof from !== 'string') {
    const bad = pieceChoiceFault(from)
    if (bad) return `${own}: from ${bad}`
  }
  const [first] = validateObject({
    type: 'custom',
    from: typeof from === 'string' ? from : 'piece',
    ...(options !== undefined && { options }),
    ...(seed !== undefined && { seed }),
  })
  return first?.replace(/^object "piece"/, own)
}
