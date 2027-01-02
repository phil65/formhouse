/**
 * Looks: a few names for colors and more that every program hears, whatever level it is on, and which file stands for a
 * kind of thing. And what may be written as a look, or as changes by hand.
 */
import { chance } from 'madmanscript/options'
import { isStandard, STANDARD } from '../pieces/index.js'
import { isStandardRoom, STANDARD_ROOM } from '../rooms/index.js'
import { closest, isRecord } from '../sandbox/values.js'
import { metaIn } from '../meta.js'
import { roomAt } from './plan.js'
import type { House, HouseObject, Look, P2, Weights } from './schema.js'

export type Setting = number | string | boolean
/** What an option with `means: 'piece'` or `put({ from })` takes: one name, a list, or weights. */
export type PieceChoice = string | string[] | Weights
/** One of each list, and nothing left out. */
export interface Rolled {
  values: Record<string, Setting>
  kinds: Record<string, string>
}
/** As it is written: a look, or the name of a file with one. */
export type LookField = string | Look

/** `armchair`: any file may stand for it. `armchair.prop.ts` is that file. */
export const isKind = (name: string): boolean => !/[./\\]/.test(name)

/** What one of a list is taken by in a house by itself, which has no seed. */
export const BY_ITSELF = 'house'

const LIKE = '{"values": {"wood": "#8a5f38"}, "kinds": {"armchair": "toadstool.prop.ts"}}'
/** Names in `values` and `kinds`, choices in a list, and letters of a text. */
const MOST = 60
/** In a copy the looks of the house, the room and the thing are one. */
export const MOST_LAID = 3 * MOST
export const MOST_CHOICES = 24
const LONGEST = 200

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= LONGEST
/** Stricter than `shapes.ts`'s `isSetting`: look values forbid blank or overly long strings. */
const isSetting = (value: unknown): value is Setting =>
  typeof value === 'boolean' || Number.isFinite(value) || isText(value)
/** The largest weight. */
export const MOST_OFTEN = 1_000_000
const WEIGHTS = { values: '{"rustic": 3, "classic": 1}', kinds: '{"armchair": 3, "toadstool.prop.ts": 1}' }
const areWeights = (value: Record<string, unknown>): value is Weights => {
  const all = Object.entries(value)
  const isFine = all.every(
    ([name, often]) =>
      isText(name) && Number.isFinite(often) && (often as number) >= 0 && (often as number) <= MOST_OFTEN,
  )
  return isFine && all.length <= MOST_CHOICES && all.some(([, often]) => often !== 0)
}
const wrongWeights = (group: 'values' | 'kinds', value: unknown) =>
  `must say how often each of up to ${MOST_CHOICES} is there, from 0 to ${MOST_OFTEN} and not all 0, as in ${WEIGHTS[group]}, got ${shown(value)}`

/** Whether a value is a piece name, a list of up to 24 names, or weights as in `kinds` of a look. */
export const isPieceChoices = (value: unknown): value is string[] | Weights =>
  Array.isArray(value)
    ? value.length > 0 && value.length <= MOST_CHOICES && value.every(isText)
    : isRecord(value) && areWeights(value)
export const isPieceChoice = (value: unknown): value is PieceChoice => isText(value) || isPieceChoices(value)

export function pieceChoiceFault(value: unknown): string | undefined {
  if (isPieceChoice(value)) return undefined
  if (isRecord(value)) return wrongWeights('kinds', value)
  return `must be a piece name, a list of up to ${MOST_CHOICES} names, or weights as in ${WEIGHTS.kinds}, got ${shown(value)}`
}

/** Every name mentioned in a piece choice, including those with weight 0. */
export const allPieceNames = (choice: PieceChoice): string[] =>
  isRecord(choice) ? Object.keys(choice) : Array.isArray(choice) ? choice : [choice]

/** One piece name chosen by a roll in [0, 1). */
export const rollPiece = (choice: PieceChoice, roll: number): string =>
  typeof choice === 'string'
    ? choice
    : Array.isArray(choice)
      ? choice[Math.floor(roll * choice.length)]!
      : byWeight<string>(choice, roll, asIs)

const shown = (value: unknown) => {
  try {
    return (JSON.stringify(value) ?? 'nothing').slice(0, 60)
  } catch {
    return 'something no file can hold'
  }
}

const PIECES = Object.keys(STANDARD)
const ROOMS = Object.keys(STANDARD_ROOM)

interface Wrong {
  message: string
  /** The name it is about, for whoever looks for its line, and where that is a field: `values` or `kinds`. */
  key?: string
  group?: string
}

function wrongIn(group: 'values' | 'kinds', name: string, value: unknown): string | undefined {
  if (group === 'values') {
    if (isRecord(value)) return areWeights(value) ? undefined : wrongWeights(group, value)
    const list = Array.isArray(value) ? value : [value]
    return list.length && list.length <= MOST_CHOICES && list.every(isSetting)
      ? undefined
      : `must be a number, a text, true or false, or a list of up to ${MOST_CHOICES} of these, got ${shown(value)}`
  }
  if (!isKind(name)) return 'must be a word such as armchair: what has an ending is a file already'
  if (isRecord(value) && !areWeights(value)) return wrongWeights(group, value)
  const list = isRecord(value) ? Object.keys(value) : Array.isArray(value) ? value : [value]
  const isRoom = isStandardRoom(name)
  const must = `must be the name of a file such as "${isRoom ? 'cosy.room.ts' : 'toadstool.prop.ts'}" or of a ${isRoom ? 'room' : 'piece'} that comes along`
  if (!list.length || list.length > MOST_CHOICES || !list.every(isText))
    return `${must}, or a list of up to ${MOST_CHOICES} of these, got ${shown(value)}`
  // Whether a kind of somebody's own is a piece or a room nobody knows here.
  const along = isRoom ? ROOMS : isStandard(name) ? PIECES : [...PIECES, ...ROOMS]
  const lost = list.find((one) => isKind(one) && !along.includes(one))
  if (lost === undefined) return undefined
  const like = closest(lost, along).map((one) => `"${one}"`)
  return `${must}, and ${shown(lost)} is neither; ${like.length ? `did you mean ${like.join(' or ')}?` : `there are ${along.join(', ')}`}`
}

/** What is right of a look, and what isn't. */
export function readLook(value: unknown, most = MOST): { look: Look; wrong: Wrong[] } {
  if (!isRecord(value)) return { look: {}, wrong: [{ message: `a look is like ${LIKE}, got ${shown(value)}` }] }
  const look: Look = {}
  const wrong: Wrong[] = []
  for (const [key, all] of Object.entries(value)) {
    if (key !== 'values' && key !== 'kinds') {
      const [like] = closest(key, ['values', 'kinds'], 1)
      wrong.push({
        message: `no field is called ${shown(key)}; ${like ? `did you mean "${like}"?` : 'there are values, kinds'}`,
        key,
      })
      continue
    }
    if (all === undefined) continue
    if (!isRecord(all) || Object.keys(all).length > most) {
      wrong.push({ message: `${key} must be up to ${most} fields as in ${LIKE}, got ${shown(all)}`, key })
      continue
    }
    const fine = Object.entries(all).filter(([name, one]) => {
      const message = wrongIn(key, name, one)
      if (message) wrong.push({ message: `${key}: ${name.slice(0, MOST)} ${message}`, key: name, group: key })
      return !message
    })
    Object.assign(look, { [key]: Object.fromEntries(fine) })
  }
  return { look, wrong }
}

/** Where a field stands in a JSON text: that of a group, for the choices in weights may have the same names. */
function placeOf(text: string, key: string, group: string | undefined): number {
  if (group === undefined) return text.indexOf(JSON.stringify(key))
  let [deep, outer] = [0, '']
  for (const { 0: found, 1: name, index } of text.matchAll(/("(?:[^"\\]|\\.)*")\s*:|"(?:[^"\\]|\\.)*"|[{}[\]]/g)) {
    if (found === '{' || found === '[') deep++
    else if (found === '}' || found === ']') deep--
    else if (name === undefined) continue
    else if (deep === 1) outer = JSON.parse(name) as string
    else if (deep === 2 && outer === group && JSON.parse(name) === key) return index
  }
  return -1
}

/** The look in the text of a file, as JSON, which may also say what it is in `meta`, with the line of what is wrong in it. */
export function lookIn(text: string): { look: Look; wrong: { message: string; line?: number }[] } {
  const lineAt = (at: number) => (at < 0 ? {} : { line: text.slice(0, at).split('\n').length })
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    // Not every engine says where.
    const at = Number(/position (\d+)/.exec(String(error))?.[1] ?? -1)
    return { look: {}, wrong: [{ message: `is no JSON; a look is like ${LIKE}`, ...lineAt(at) }] }
  }
  const { meta, ...rest } = isRecord(value) ? value : {}
  const about = metaIn(meta, 'look')
  const { look, wrong } = readLook(isRecord(value) ? rest : value)
  return {
    look,
    wrong: [...wrong, ...about.wrong.map(({ message, field }): Wrong => ({ message, key: field ?? 'meta' }))].map(
      ({ message, key, group }) => ({ message, ...lineAt(key ? placeOf(text, key, group) : -1) }),
    ),
  }
}

/** One look laid over the other, name by name; the last one is the innermost. */
export const overlaid = (looks: readonly Look[]): Look => ({
  values: Object.assign({}, ...looks.map(({ values }) => values)) as NonNullable<Look['values']>,
  kinds: Object.assign({}, ...looks.map(({ kinds }) => kinds)) as NonNullable<Look['kinds']>,
})

/** The choices as a list, without those that never are. A name in weights is a text: `3` and `true` in it are what they say, but `03` is none. */
export const listed = <T>(one: T | T[] | Weights, meaning: (name: string) => unknown = meant): T[] =>
  isRecord(one)
    ? Object.entries(one as Weights).flatMap(([name, often]) => (often > 0 ? [meaning(name) as T] : []))
    : ([one as T | T[]].flat() as T[])
const meant = (name: string): Setting =>
  name === 'true' || name === 'false' ? name === 'true' : String(Number(name)) === name ? Number(name) : name
/** What stands for a kind is a name, whatever it looks like. */
const asIs = (name: string) => name

/** A list or weights mean one of these: always the same for the same `seed`, which a whole house has in common. */
export const rolled = ({ values = {}, kinds = {} }: Look, seed: string): Rolled => ({
  values: oneOfEach(values, (name) => chance(seed, 'look', name)),
  kinds: oneOfEach(kinds, (name) => chance(seed, 'kind', name), asIs),
})
/** Where a number from 0 to 1 falls when each has as much room as its weight. */
function byWeight<T>(weights: Weights, at: number, meaning?: (name: string) => unknown): T {
  const often = Object.values(weights).filter((one) => one > 0)
  let left = at * often.reduce((sum, one) => sum + one, 0)
  const found = often.findIndex((one) => (left -= one) < 0)
  return listed<T>(weights, meaning).at(found)!
}
const oneOfEach = <T>(
  all: Record<string, T | T[] | Weights>,
  roll: (name: string) => number,
  meaning?: (name: string) => unknown,
): Record<string, T> =>
  Object.fromEntries(
    Object.entries(all).map(([name, one]) => [
      name,
      Array.isArray(one)
        ? (one as T[])[Math.floor(roll(name) * one.length)]!
        : isRecord(one)
          ? byWeight<T>(one as Weights, roll(name), meaning)
          : (one as T),
    ]),
  )

/** What stands for a kind. It is taken as it is: what the look has for that name again doesn't count, so there are no circles. */
export const fileOf = (from: string, { kinds }: Rolled): string => (Object.hasOwn(kinds, from) ? kinds[from]! : from)

/** What is just being put into a house may have no place yet. */
export const isPoint = (position: unknown): position is P2 =>
  Array.isArray(position) && position.length === 2 && position.every(Number.isFinite)

/** The looks a thing of a house stands in, from the outside in, with its own. */
export function looksOf(
  { look, floors }: Pick<House, 'look' | 'floors'>,
  { floor, position, look: own }: Pick<HouseObject, 'floor' | 'look'> & { position?: P2 },
): LookField[] {
  const on = floors.find(({ id }) => id === floor)
  const room =
    on && isPoint(position) && on.rooms.some((one) => one.look !== undefined) ? roomAt(on, position) : undefined
  return [look, room?.look, own].filter((one) => one !== undefined)
}

/** Why a kind has no file; of any other file, what is wrong with it. `asked`: the kind it stands for. */
export function withKind(name: string, problem: string, what: 'prop' | 'room', asked: string): string {
  if (!isKind(name) || problem !== 'is missing') return problem
  const there = `there are ${(what === 'prop' ? PIECES : ROOMS).join(', ')}`
  return asked === name
    ? `is missing: no look says which file stands for this kind, as in "kinds": {"${name}": "my-${name}.${what}.ts"}, and none of this name comes along: ${there}`
    : `is missing: a look names it for "${asked}", and no ${what === 'prop' ? 'piece' : 'room'} of this name comes along: ${there}`
}

/** A look as a field of something. */
export const lookFault = (value: unknown, most?: number): string | undefined => {
  if (isText(value)) return undefined
  const [first] = readLook(value, most).wrong
  return first && `the name of a file, or a look like ${LIKE} (${first.message})`
}

/** What else stands on a piece on another one is changed from there. */
const DEEPEST = 6
const LIKE_CHANGES = '{"cushion": "none", "leg": {"surface": "#b3261e"}}'

/** What is wrong with changes by hand as they are written, wherever they lead. */
export function changesFault(value: unknown, depth = 0): string | undefined {
  if (!isRecord(value)) return `like ${LIKE_CHANGES}, by the names of what is changed`
  if (depth > DEEPEST) return `at most ${DEEPEST} changes in each other`
  for (const [id, change] of Object.entries(value)) {
    if (change === 'none' || (change === null && depth)) continue
    const say = (what: string) => `like ${LIKE_CHANGES}: ${JSON.stringify(id).slice(0, MOST)} ${what}`
    if (!isRecord(change)) return say(`is "none", or the fields that are different, got ${shown(change)}`)
    // Null takes the field away.
    const { seed, options, from, look, changes } = Object.fromEntries(
      Object.entries(change).filter(([, field]) => field !== null),
    ) as typeof change
    if (seed !== undefined && !isText(seed) && !(Number.isSafeInteger(seed) && (seed as number) >= 0))
      return say(`has a seed that is no whole number from 0 and no text: ${shown(seed)}`)
    if (
      options !== undefined &&
      !(isRecord(options) && Object.values(options).every((one) => isSetting(one) || isPieceChoices(one)))
    )
      return say(`has options that are no numbers, texts, true or false by their names: ${shown(options)}`)
    if (from !== undefined && !isText(from)) return say(`has a from that is no name of a file: ${shown(from)}`)
    const wrongLook = look === undefined ? undefined : lookFault(look)
    if (wrongLook) return say(`has a look that is not ${wrongLook}`)
    const within = changes === undefined ? undefined : changesFault(changes, depth + 1)
    if (within) return say(`has changes that are not ${within}`)
  }
  return undefined
}
