/**
 * Looks: a few names for colors and more that every program hears, whatever level it is on, and which file stands for a
 * kind of thing. And what may be written as a look, or as changes by hand.
 */
import { STANDARD } from '../pieces/index.js'
import { STANDARD_ROOM } from '../rooms/index.js'
import { chance } from '../sandbox/dice.js'
import { closest } from './find.js'
import { roomAt } from './plan.js'
import type { House, HouseObject, Look, P2 } from './schema.js'

type Setting = number | string | boolean
/** One of each list, and nothing left out. */
export interface Rolled {
  values: Record<string, Setting>
  kinds: Record<string, string>
}
/** As it is written: a look, or the name of a file with one. */
export type LookField = string | Look

/** `armchair`: any file may stand for it. `armchair.prop.ts` is that file. */
export const isKind = (name: string): boolean => !/[./\\]/.test(name)

const LIKE = '{"values": {"wood": "#8a5f38"}, "kinds": {"armchair": "toadstool.prop.ts"}}'
/** Names in `values` and `kinds`, choices in a list, and letters of a text. */
const MOST = 60
/** In a copy the looks of the house, the room and the thing are one. */
export const MOST_LAID = 3 * MOST
const MOST_CHOICES = 24
const LONGEST = 200

const isBag = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= LONGEST
const isSetting = (value: unknown): value is Setting =>
  typeof value === 'boolean' || Number.isFinite(value) || isText(value)
const shown = (value: unknown) => {
  try {
    return (JSON.stringify(value) ?? 'nothing').slice(0, 60)
  } catch {
    return 'something no file can hold'
  }
}

interface Wrong {
  message: string
  /** The name it is about, for whoever looks for its line. */
  key?: string
}

function wrongIn(group: 'values' | 'kinds', name: string, value: unknown): string | undefined {
  if (group === 'values') {
    const list = Array.isArray(value) ? value : [value]
    return list.length && list.length <= MOST_CHOICES && list.every(isSetting)
      ? undefined
      : `must be a number, a text, true or false, or a list of up to ${MOST_CHOICES} of these, got ${shown(value)}`
  }
  if (!isKind(name)) return 'must be a word such as armchair: what has an ending is a file already'
  return isText(value) && !isKind(value)
    ? undefined
    : `must be the name of a file such as "toadstool.prop.ts", got ${shown(value)}`
}

/** What is right of a look, and what isn't. */
export function readLook(value: unknown, most = MOST): { look: Look; wrong: Wrong[] } {
  if (!isBag(value)) return { look: {}, wrong: [{ message: `a look is like ${LIKE}, got ${shown(value)}` }] }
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
    if (!isBag(all) || Object.keys(all).length > most) {
      wrong.push({ message: `${key} must be up to ${most} fields as in ${LIKE}, got ${shown(all)}`, key })
      continue
    }
    const fine = Object.entries(all).filter(([name, one]) => {
      const message = wrongIn(key, name, one)
      if (message) wrong.push({ message: `${key}: ${name.slice(0, MOST)} ${message}`, key: name })
      return !message
    })
    Object.assign(look, { [key]: Object.fromEntries(fine) })
  }
  return { look, wrong }
}

/** The look in the text of a file, as JSON, with the line of what is wrong in it. */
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
  const { look, wrong } = readLook(value)
  return {
    look,
    wrong: wrong.map(({ message, key }) => ({ message, ...lineAt(key ? text.indexOf(JSON.stringify(key)) : -1) })),
  }
}

/** One look laid over the other, name by name; the last one is the innermost. */
export const overlaid = (looks: readonly Look[]): Look => ({
  values: Object.assign({}, ...looks.map(({ values }) => values)) as NonNullable<Look['values']>,
  kinds: Object.assign({}, ...looks.map(({ kinds }) => kinds)) as Record<string, string>,
})

/** A list means one of these: always the same for the same `seed`, which a whole house has in common. */
export const rolled = ({ values = {}, kinds = {} }: Look, seed: string): Rolled => ({
  values: Object.fromEntries(
    Object.entries(values).map(([name, one]) => [
      name,
      Array.isArray(one) ? one[Math.floor(chance(seed, 'look', name) * one.length)]! : one,
    ]),
  ),
  kinds: { ...kinds },
})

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

/** Why a kind has no file; of any other file, what is wrong with it. */
export const withKind = (name: string, problem: string, what: 'prop' | 'room' = 'prop'): string =>
  isKind(name) && problem === 'is missing'
    ? `is missing: no look says which file stands for this kind, as in "kinds": {"${name}": "my-${name}.${what}.ts"}, and none of this name comes along: there are ${Object.keys(what === 'prop' ? STANDARD : STANDARD_ROOM).join(', ')}`
    : problem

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
  if (!isBag(value)) return `like ${LIKE_CHANGES}, by the names of what is changed`
  if (depth > DEEPEST) return `at most ${DEEPEST} changes in each other`
  for (const [id, change] of Object.entries(value)) {
    if (change === 'none') continue
    const say = (what: string) => `like ${LIKE_CHANGES}: ${JSON.stringify(id).slice(0, MOST)} ${what}`
    if (!isBag(change)) return say(`is "none", or the fields that are different, got ${shown(change)}`)
    const { seed, options, from, look, changes } = change
    if (seed !== undefined && !isText(seed) && !(Number.isSafeInteger(seed) && (seed as number) >= 0))
      return say(`has a seed that is no whole number from 0 and no text: ${shown(seed)}`)
    if (options !== undefined && !(isBag(options) && Object.values(options).every(isSetting)))
      return say(`has options that are no numbers, texts, true or false by their names: ${shown(options)}`)
    if (from !== undefined && !isText(from)) return say(`has a from that is no name of a file: ${shown(from)}`)
    const wrongLook = look === undefined ? undefined : lookFault(look)
    if (wrongLook) return say(`has a look that is not ${wrongLook}`)
    const within = changes === undefined ? undefined : changesFault(changes, depth + 1)
    if (within) return say(`has changes that are not ${within}`)
  }
  return undefined
}
