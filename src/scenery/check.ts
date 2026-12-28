/** What is wrong with a scenery, with the field and what to write instead. */
import { closest } from '../house/find.js'
import { type Fault, type Problem, problemsIn, unshared } from '../house/problem.js'
import { isRecord } from '../house/shapes.js'
import { FACHWERK } from './fachwerk/index.js'
import { type Layout, layoutOf } from './layout.js'
import { type Scenery, USUAL } from './schema.js'
import { ROOM, type Room } from './style.js'
import { SHIPPED } from './styles/index.js'
import { MOST_WAYS, wayId } from './ways.js'

/** Metres a side, and other limits. */
const SIZE = [100, 400] as const
const HILLS = [0, 30] as const
const MOST_HOUSES = 100
const MOST_TREES = 400
/** No place has as many plots. */
const MOST_WISHES = 200
/** Letters in the name of a way. */
const LONGEST_NAME = 60
/** So many wrong ids are told which ones are like them: comparing takes a while. */
const COMPARED = 10

type Fields = Record<string, unknown>
/** Says what a value must be, or nothing when it is fine. */
type Must = (value: unknown) => string | undefined

const number =
  ([low, high]: readonly [number, number], unit: string): Must =>
  (v) =>
    typeof v === 'number' && v >= low && v <= high ? undefined : `a number from ${low} to ${high} (${unit})`
const whole =
  (low: number, high: number): Must =>
  (v) =>
    Number.isInteger(v) && (v as number) >= low && (v as number) <= high
      ? undefined
      : `a whole number from ${low} to ${high}`
const seed: Must = (v) =>
  Number.isSafeInteger(v) && (v as number) >= 0 ? undefined : 'a whole number like 7; another one is another place'
const record: Must = (v) => (isRecord(v) ? undefined : 'fields of its own')
const joined = (parts: readonly string[]) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} or ${parts.at(-1)}`

/** Styles that are always there. */
export const STYLES: readonly string[] = ['fachwerk', ...Object.keys(SHIPPED)]
const styleIn =
  (names: readonly string[]): Must =>
  (v) =>
    names.includes(v as string) ? undefined : joined(names.map((name) => `"${name}"`))
const version: Must = (v) => (v === 0 ? undefined : '0, or leave it out: sceneries are still a trial')
const names: Must = (v) =>
  Array.isArray(v) &&
  v.length >= 1 &&
  v.length <= MOST_WAYS &&
  // Also what a gap in the list is.
  Array.from(v).every((name) => typeof name === 'string' && name.trim() && name.length <= LONGEST_NAME)
    ? undefined
    : `a list of 1 to ${MOST_WAYS} names with up to ${LONGEST_NAME} letters, like [Mill Lane, Church Way]`

const top = (styles: readonly string[]): Record<string, Must> => ({
  version,
  seed,
  style: styleIn(styles),
  ground: record,
  village: record,
  trees: whole(0, MOST_TREES),
  plots: record,
})
const GROUND: Record<string, Must> = { size: number(SIZE, 'metres a side'), hills: number(HILLS, 'metres') }
const VILLAGE: Record<string, Must> = { houses: whole(0, MOST_HOUSES), ways: names }
/** What the format is meant to have one day: who has read of it hears that it isn't a typing error. */
const LATER: Record<string, string> = {
  keep: "houses made by hand can't be put into a place yet",
  river: 'there are no rivers and bridges yet',
  bridge: 'there are no rivers and bridges yet',
  season: 'a place always has its summer day so far; time and season are up to who shows it',
  time: 'a place always has its summer day so far; time and season are up to who shows it',
}

function got(value: unknown): string {
  if (value === undefined) return 'nothing'
  try {
    return (JSON.stringify(value) ?? String(value)).slice(0, 60)
  } catch {
    // It contains itself, or a number JSON doesn't have.
    return 'something no file can hold'
  }
}

function fieldFaults(where: string, item: Fields, fields: Record<string, Must>, needed: string[]): Fault[] {
  const own = where ? `${where}: ` : ''
  const unknown = Object.keys(item).flatMap((key): Fault[] => {
    if (Object.hasOwn(fields, key)) return []
    const later = Object.hasOwn(LATER, key) ? LATER[key] : undefined
    if (later) return [{ message: `${own}"${key}" is not there yet: ${later}. Leave it out`, item, key }]
    const [like] = closest(key, Object.keys(fields), 1)
    const instead = like ? `did you mean "${like}"?` : `there are ${Object.keys(fields).join(', ')}`
    return [{ message: `${own}no field is called "${key}"; ${instead}`, item, key }]
  })
  const wrong = Object.entries(fields).flatMap(([key, must]): Fault[] => {
    const value = item[key]
    if (value === undefined && !needed.includes(key)) return []
    const what = must(value)
    return what ? [{ message: `${own}${key} must be ${what}, got ${got(value)}`, item, key }] : []
  })
  return [...unknown, ...wrong]
}

function wayFaults(ways: string[]): Fault[] {
  const ids = ways.map(wayId)
  return ways.flatMap((name, i): Fault[] => {
    const id = ids[i]!
    const fault = (message: string) => [{ message: `village: ${message}`, item: ways, key: i }]
    if (!id) return fault(`the way "${name}" gets no id: give it a name with letters`)
    if (/^square(-\d+)?$/.test(id))
      return fault(`the way "${name}" gets the id "${id}", which is the square's: another name`)
    const first = ids.indexOf(id)
    if (first === i) return []
    return fault(`the ways "${ways[first]}" and "${name}" get the same id "${id}": give one of them another name`)
  })
}

function plotFaults(plots: Fields, item: Fields): Fault[] {
  const wishes = Object.entries(plots)
  if (wishes.length > MOST_WISHES) {
    const message = `plots can say something about ${MOST_WISHES} plots at most, no place has more; got ${wishes.length}`
    return [{ message, item, key: 'plots' }]
  }
  return wishes.flatMap(([id, wish]): Fault[] => {
    if (wish === 'empty') return []
    const fault = (what: string) => [{ message: `plots "${id}": ${what}`, item: plots, key: id }]
    if (!isRecord(wish)) return fault(`must be empty, or { seed: 2 } for another house there, got ${got(wish)}`)
    return fieldFaults(`plots "${id}"`, wish, { seed }, ['seed'])
  })
}

/** Everything that can be said without growing anything. */
function shapeFaults(value: unknown, styles: readonly string[]): Fault[] {
  if (!isRecord(value)) return [{ message: 'a scenery has fields: style, village, and more', item: value }]
  const { ground, village, plots } = value
  return [
    ...fieldFaults('', value, top(styles), ['style', 'village']),
    ...(isRecord(ground) ? fieldFaults('ground', ground, GROUND, []) : []),
    ...(isRecord(village) ? fieldFaults('village', village, VILLAGE, ['houses']) : []),
    ...(isRecord(village) && village.ways !== undefined && !names(village.ways)
      ? wayFaults(village.ways as string[])
      : []),
    ...(isRecord(plots) ? plotFaults(plots, value) : []),
  ]
}

/** More houses than there is room for. */
function roomFaults(scenery: Scenery, { used, size, ways }: Layout): Fault[] {
  const { village, ground } = scenery
  if (used.length >= village.houses) return []
  const instead = joined([
    'fewer houses',
    ...(ways.length < MOST_WAYS ? ['another way'] : []),
    ...(size < SIZE[1] ? [`a larger ground.size than ${size}`] : []),
    ...((ground?.hills ?? USUAL.hills) > 4 ? ['lower ground.hills'] : []),
    ...(Object.values(scenery.plots ?? {}).includes('empty') ? ['fewer empty plots'] : []),
  ])
  const only = `${ways.length === 1 ? 'one way has' : `${ways.length} ways have`} room for ${used.length}`
  return [{ message: `village: houses is ${village.houses}, but ${only}: ${instead}`, item: village, key: 'houses' }]
}

/** Wishes for plots without a house: another seed may have moved them, so they are no errors. */
function wishFaults({ plots: wishes = {}, village }: Scenery, { plots, used }: Layout): Fault[] {
  const ids = plots.map((plot) => plot.id)
  let compared = 0
  return Object.keys(wishes).flatMap((id): Fault[] => {
    const fault = (message: string) => [{ message: `plots "${id}": ${message}`, item: wishes, key: id }]
    if (!ids.includes(id)) {
      const like = id.length <= 2 * LONGEST_NAME && compared++ < COMPARED ? closest(id, ids, 3) : []
      return fault(`there is no such plot in this place${like.length ? `; there is ${joined(like)}` : ''}`)
    }
    if (wishes[id] === 'empty' || used.some((plot) => plot.id === id)) return []
    return fault(`no house gets there, the ${village.houses} houses end before it`)
  })
}

/** Of a style that is always there. */
const roomOf = (style: string): Room | undefined =>
  style === 'fachwerk'
    ? FACHWERK.room
    : Object.hasOwn(SHIPPED, style)
      ? { ...ROOM, ...SHIPPED[style]!.room }
      : undefined

/** A copy of a scenery whose fields are all right, or what is wrong with them. */
export function shapeOf(given: unknown, styles: readonly string[]): { problems: Problem[]; scenery?: Scenery } {
  const value = unshared(given)
  const faults = shapeFaults(value, styles)
  return faults.length ? { problems: problemsIn(value, faults, 'error') } : { problems: [], scenery: value as Scenery }
}

/** Where its houses are, when they need so much room, or why they have none. */
export function placeOf(scenery: Scenery, room: Room): { problems: Problem[]; layout?: Layout } {
  const layout = layoutOf(scenery, room)
  const faults = roomFaults(scenery, layout)
  if (faults.length) return { problems: problemsIn(scenery, faults, 'error') }
  return { problems: problemsIn(scenery, wishFaults(scenery, layout), 'warning'), layout }
}

/**
 * What is wrong with a scenery: its errors, or the warnings of one without any. `path` leads to the place in the file as
 * with `checkHouse`. `styles` are the names of those the host has besides ours: how much room their houses need, only
 * `growScenery` hears from them, so it may still say that there isn't enough.
 */
export function checkScenery(value: unknown, { styles = [] }: { styles?: readonly string[] } = {}): Problem[] {
  const { problems, scenery } = shapeOf(value, [...STYLES, ...styles])
  if (!scenery) return problems
  const room = roomOf(scenery.style)
  return room ? placeOf(scenery, room).problems : []
}
