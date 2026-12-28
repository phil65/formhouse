/** What is wrong with a scenery, with the field and what to write instead. */
import { closest } from '../house/find.js'
import { type Fault, type Problem, problemsIn, unshared } from '../house/problem.js'
import { isRecord, test, type Test } from '../house/shapes.js'
import { MOST_OPTIONS, optionFaults, type Options } from '../sandbox/options.js'
import { got, joined } from '../sandbox/words.js'
import { FACHWERK } from './fachwerk/index.js'
import {
  GROUND,
  LARGEST_SIZE,
  LONGEST_NAME,
  MOST_WISHES,
  SCENERY,
  type Shape,
  STYLES,
  VILLAGE,
  WISH,
} from './fields.js'
import { type Layout, layoutOf } from './layout.js'
import { type Scenery, USUAL } from './schema.js'
import { ROOM, type Room } from './style.js'
import { SHIPPED } from './styles/index.js'
import { MOST_WAYS, wayId } from './ways.js'

/** So many wrong ids are told which ones are like them: comparing takes a while. */
const COMPARED = 10

/** What the format is meant to have one day: who has read of it hears that it isn't a typing error. */
const LATER: Record<string, string> = {
  keep: "houses made by hand can't be put into a place yet",
  river: 'there are no rivers and bridges yet',
  bridge: 'there are no rivers and bridges yet',
  season: 'a place always has its summer day so far; time and season are up to who shows it',
  time: 'a place always has its summer day so far; time and season are up to who shows it',
}

type Fields = Record<string, unknown>

function fieldFaults(where: string, item: Fields, { fields, needed }: Shape): Fault[] {
  const own = where ? `${where}: ` : ''
  const unknown = Object.keys(item).flatMap((key): Fault[] => {
    if (Object.hasOwn(fields, key)) return []
    const later = Object.hasOwn(LATER, key) ? LATER[key] : undefined
    if (later) return [{ message: `${own}"${key}" is not there yet: ${later}. Leave it out`, item, key }]
    const [like] = closest(key, Object.keys(fields), 1)
    const instead = like ? `did you mean "${like}"?` : `there are ${Object.keys(fields).join(', ')}`
    return [{ message: `${own}no field is called "${key}"; ${instead}`, item, key }]
  })
  const wrong = Object.entries(fields).flatMap(([key, { must }]): Fault[] => {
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
    return fieldFaults(`plots "${id}"`, wish, WISH)
  })
}

/** Of `options`, what can be said without knowing those of the style. */
function settingFaults(options: Fields, item: Fields): Fault[] {
  const set = Object.entries(options).filter(([, value]) => value !== undefined)
  if (set.length > MOST_OPTIONS) {
    const message = `options can set ${MOST_OPTIONS} at most, no style has more; got ${set.length}`
    return [{ message, item, key: 'options' }]
  }
  return set.flatMap(([key, value]): Fault[] => {
    if (['string', 'boolean'].includes(typeof value) || Number.isFinite(value)) return []
    const message = `options: ${key.slice(0, LONGEST_NAME)} must be a number, a text, true or false, got ${got(value)}`
    return [{ message, item: options, key }]
  })
}

const styleIn = (names: readonly string[]): Test =>
  test({}, (v) => (names.includes(v as string) ? undefined : joined(names.map((name) => `"${name}"`))))

/** Everything that can be said without knowing the style. */
function shapeFaults(value: unknown, styles: readonly string[]): Fault[] {
  if (!isRecord(value)) return [{ message: 'a scenery has fields: style, village, and more', item: value }]
  const { ground, village, plots, options } = value
  const style = { ...SCENERY.fields.style!, must: styleIn(styles) }
  return [
    ...fieldFaults('', value, { ...SCENERY, fields: { ...SCENERY.fields, style } }),
    ...(isRecord(options) ? settingFaults(options, value) : []),
    ...(isRecord(ground) ? fieldFaults('ground', ground, GROUND) : []),
    ...(isRecord(village) ? fieldFaults('village', village, VILLAGE) : []),
    ...(isRecord(village) && village.ways !== undefined && !VILLAGE.fields.ways!.must(village.ways)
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
    ...(size < LARGEST_SIZE ? [`a larger ground.size than ${size}`] : []),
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

/** What a place has to know of its style. */
export type Terms = { room: Room; options: Options }

/** Of a style that is always there. */
export const termsOf = (style: string): Terms | undefined =>
  style === 'fachwerk'
    ? FACHWERK
    : Object.hasOwn(SHIPPED, style)
      ? { room: { ...ROOM, ...SHIPPED[style]!.room }, options: SHIPPED[style]!.options }
      : undefined

/** A copy of a scenery whose fields are all right, or what is wrong with them. */
export function shapeOf(given: unknown, styles: readonly string[]): { problems: Problem[]; scenery?: Scenery } {
  const value = unshared(given)
  const faults = shapeFaults(value, styles)
  return faults.length ? { problems: problemsIn(value, faults, 'error') } : { problems: [], scenery: value as Scenery }
}

/** Where the houses of such a style are, or why there are none. */
export function placeOf(scenery: Scenery, { room, options }: Terms): { problems: Problem[]; layout?: Layout } {
  const layout = layoutOf(scenery, room)
  const { style, options: set = {} } = scenery
  const wrong = optionFaults(options, set).map(({ key, message }): Fault => {
    return { message: `options: the style "${style}" ${message}`, item: set, key }
  })
  const faults = [...wrong, ...roomFaults(scenery, layout)]
  if (faults.length) return { problems: problemsIn(scenery, faults, 'error') }
  return { problems: problemsIn(scenery, wishFaults(scenery, layout), 'warning'), layout }
}

/**
 * What is wrong with a scenery: its errors, or the warnings of one without any. `path` leads to the place in the file as
 * with `checkHouse`. `styles` are the names of those the host has besides ours: how much room their houses need and
 * which options they have, only `growScenery` hears from them, so it may still find something wrong with these.
 */
export function checkScenery(value: unknown, { styles = [] }: { styles?: readonly string[] } = {}): Problem[] {
  const { problems, scenery } = shapeOf(value, [...STYLES, ...styles])
  if (!scenery) return problems
  const terms = termsOf(scenery.style)
  return terms ? placeOf(scenery, terms).problems : []
}
