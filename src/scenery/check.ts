/** What is wrong with a scenery, with the field and what to write instead. */
import { closest } from '../house/find.js'
import { type Fault, type Problem, problemsIn, unshared } from '../house/problem.js'
import type { House } from '../house/schema.js'
import { isRecord, test, type Test } from '../house/shapes.js'
import { validateHouse } from '../house/validate.js'
import { MOST_OPTIONS, optionFaults, type Options } from '../sandbox/options.js'
import { got, joined } from '../sandbox/words.js'
import { FACHWERK } from './fachwerk/index.js'
import {
  CHANGE,
  GROUND,
  LARGEST_SIZE,
  LONGEST_NAME,
  MOST_CHANGES,
  OUTSIDE,
  SCENERY,
  type Shape,
  STYLES,
  VILLAGE,
  WATER,
  WISHES,
} from './fields.js'
import { wallless } from './fit.js'
import { type Layout, layoutOf } from './layout.js'
import { type PlotChange, type Scenery, USUAL } from './schema.js'
import { ROOM, type Room } from './style.js'
import { SHIPPED } from './styles/index.js'
import type { GroundKind } from './kinds.js'
import { landOf } from './said.js'
import { WATERS, type WaterSaid, type Wished } from './water/words.js'
import { isThingId } from './outside/ids.js'
import type { OutsideSaid } from './outside/words.js'
import { MOST_WAYS, wayId } from './ways.js'

/** So many wrong ids are told which ones are like them: comparing takes a while. */
const COMPARED = 10

/** What the format is meant to have one day: who has read of it hears that it isn't a typing error. */
const LATER: Record<string, string> = {
  season: 'winter is ground: { kind: snow }, and else a place has its summer day',
  time: 'a place always has its summer day so far; time and season are up to who shows it',
}

/** What has another name. */
const RENAMED: Record<string, string> = {
  keep: 'no field is called "keep": a house made by hand is in changes, by the id of its plot: changes: { square-1: { house: … } }',
  plots:
    '"plots" is called "changes" now, and "empty" is "none": changes: { square-2: none, mill-lane-l3: { seed: 2 } }',
}

/** Water is a field beside the ground, wherever somebody looks for it. */
const WET: Record<string, string> = {
  ...Object.fromEntries(WATERS.map((kind) => [kind, `water: { ${kind}: true }`])),
  bridge: 'water: river, and each way that crosses it has a bridge',
}

type Fields = Record<string, unknown>

export function fieldFaults(where: string, item: Fields, { fields, needed }: Shape): Fault[] {
  const own = where ? `${where}: ` : ''
  const unknown = Object.keys(item).flatMap((key): Fault[] => {
    if (Object.hasOwn(fields, key)) return []
    const later = Object.hasOwn(LATER, key) ? LATER[key] : undefined
    if (later) return [{ message: `${own}"${key}" is not there yet: ${later}. Leave it out`, item, key }]
    const wet = Object.hasOwn(WET, key) ? WET[key] : undefined
    if (wet) return [{ message: `${own}no field is called "${key}": beside style and village write ${wet}`, item, key }]
    const renamed = !where && Object.hasOwn(RENAMED, key) ? RENAMED[key] : undefined
    if (renamed) return [{ message: renamed, item, key }]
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

/** What a finished house makes itself. */
const OF_STYLE = ['seed', 'options', 'from', 'look'] as const

function changeFaults(changes: Fields, item: Fields): Fault[] {
  const all = Object.entries(changes)
  if (all.length > MOST_CHANGES) {
    const message = `changes can say something about ${MOST_CHANGES} plots at most, no place has more; got ${all.length}`
    return [{ message, item, key: 'changes' }]
  }
  return all.flatMap(([id, change]): Fault[] => {
    if (change === 'none') return []
    const where = `changes "${id}"`
    const fault = (what: string, of: unknown = changes, key = id) => [{ message: `${where}: ${what}`, item: of, key }]
    if (!isRecord(change)) return fault(`must be none, or what is different such as { seed: 2 }, got ${got(change)}`)
    const wrong = fieldFaults(where, change, CHANGE)
    const { house, inPlot, options, wishes } = change
    if (isRecord(options)) wrong.push(...settingFaults(options, change, `${where}, `))
    if (isRecord(wishes)) wrong.push(...fieldFaults(`${where}, wishes`, wishes, WISHES))
    if (wrong.length) return wrong
    if (!house) return inPlot ? fault('inPlot is for a finished house: leave it out', change, 'inPlot') : []
    const other = OF_STYLE.find((key) => change[key] !== undefined)
    if (other)
      return fault(`has a finished house, for which ${other} does nothing: leave one of them out`, change, other)
    const [first] = validateHouse(house)
    const why = first ?? wallless(house as unknown as House)
    return why ? fault(`its house can't be used: ${why}`, change, 'house') : []
  })
}

/** Of `options`, what can be said without knowing those of the style. */
export function settingFaults(options: Fields, item: Fields, where = ''): Fault[] {
  const set = Object.entries(options).filter(([, value]) => value !== undefined)
  if (set.length > MOST_OPTIONS) {
    const message = `${where}options can set ${MOST_OPTIONS} at most, no style has more; got ${set.length}`
    return [{ message, item, key: 'options' }]
  }
  return set.flatMap(([key, value]): Fault[] => {
    if (['string', 'boolean'].includes(typeof value) || Number.isFinite(value)) return []
    const message = `${where}options: ${key.slice(0, LONGEST_NAME)} must be a number, a text, true or false, got ${got(value)}`
    return [{ message, item: options, key }]
  })
}

export const styleIn = (names: readonly string[]): Test =>
  test({}, (v) => (names.includes(v as string) ? undefined : joined(names.map((name) => `"${name}"`))))

/** Everything that can be said without knowing the style. */
function shapeFaults(value: unknown, styles: readonly string[]): Fault[] {
  if (!isRecord(value)) return [{ message: 'a scenery has fields: style, village, and more', item: value }]
  const { ground, village, changes, options, outside, water } = value
  const style = { ...SCENERY.fields.style!, must: styleIn(styles) }
  return [
    ...fieldFaults('', value, { ...SCENERY, fields: { ...SCENERY.fields, style } }),
    ...(isRecord(options) ? settingFaults(options, value) : []),
    ...(isRecord(ground) ? fieldFaults('ground', ground, GROUND) : []),
    ...(isRecord(water) ? fieldFaults('water', water, WATER) : []),
    ...(isRecord(outside) ? fieldFaults('outside', outside, OUTSIDE) : []),
    ...(isRecord(village) ? fieldFaults('village', village, VILLAGE) : []),
    ...(isRecord(village) && village.ways !== undefined && !VILLAGE.fields.ways!.must(village.ways)
      ? wayFaults(village.ways as string[])
      : []),
    ...(isRecord(changes) ? changeFaults(changes, value) : []),
  ]
}

/** More houses than there is room for. */
function roomFaults(scenery: Scenery, { used, size, ways, water }: Layout): Fault[] {
  const { village, ground } = scenery
  if (used.length >= village.houses) return []
  const instead = joined([
    'fewer houses',
    ...(ways.length < MOST_WAYS ? ['another way'] : []),
    ...(size < LARGEST_SIZE ? [`a larger ground.size than ${size}`] : []),
    // A beach has a sea without a word about it.
    ...(water ? ['water: none'] : []),
    ...((ground?.hills ?? USUAL.hills) > 4 ? ['lower ground.hills'] : []),
    ...(Object.values(scenery.changes ?? {}).includes('none') ? ['fewer plots with none'] : []),
  ])
  const only = `${ways.length === 1 ? 'one way has' : `${ways.length} ways have`} room for ${used.length}`
  return [{ message: `village: houses is ${village.houses}, but ${only}: ${instead}`, item: village, key: 'houses' }]
}

/** What the file wants to have, and there is no place for. */
function waterFaults(scenery: Scenery, { missing = [], size, ways }: Layout): Fault[] {
  return missing.map((kind) => {
    const instead = joined([
      ...(size < LARGEST_SIZE ? [`a larger ground.size than ${size}`] : []),
      ...(ways.length > 1 && kind !== 'sea' ? ['fewer ways'] : []),
      ...(kind === 'sea' ? [] : ['another seed']),
      `leave ${kind} out`,
    ])
    const where = { sea: 'beyond the houses around the square', river: 'between the houses, the ways and the edge' }
    const message = `water: there is no room for a ${kind} ${kind === 'lake' ? 'between the ways' : where[kind]}: ${instead}`
    return typeof scenery.water === 'object'
      ? { message, item: scenery.water, key: kind }
      : { message, item: scenery, key: 'water' }
  })
}

/** Changes to plots without a house: another seed may have moved them, so they are no errors. */
function idleFaults({ changes = {}, village }: Scenery, { plots, used, ways }: Layout): Fault[] {
  const ids = plots.map((plot) => plot.id)
  let compared = 0
  return Object.keys(changes).flatMap((id): Fault[] => {
    const fault = (message: string) => [{ message: `changes "${id}": ${message}`, item: changes, key: id }]
    if (!ids.includes(id)) {
      // Which of these there are is only known once the houses stand.
      if (isThingId(id, ways)) return []
      const like = id.length <= 2 * LONGEST_NAME && compared++ < COMPARED ? closest(id, ids, 3) : []
      return fault(`there is no such plot in this place${like.length ? `; there is ${joined(like)}` : ''}`)
    }
    if (changes[id] === 'none' || used.some((plot) => plot.id === id)) return []
    return fault(`no house gets there, the ${village.houses} houses end before it`)
  })
}

/** What a change sets that its style doesn't take: the rest of it counts. */
export function settingsOf(id: string, change: PlotChange, style: string, options: Options): Fault[] {
  const { options: set = {} } = change
  return optionFaults(options, set).map(({ key, message }) => {
    return { message: `changes "${id}": options: the style "${style}" ${message}`, item: set, key }
  })
}

export const noStyle = (id: string, change: PlotChange, why: string, main: string): Fault => ({
  message: `changes "${id}": ${why}; it stays a house of "${main}"`,
  item: change,
  key: 'from',
})

/** The same as far as it can be said without reading a style. */
function plotFaults({ style, changes = {} }: Scenery, { used }: Layout, styles: readonly string[]): Fault[] {
  return used.flatMap(({ id }) => {
    const change = changes[id]
    if (!change || change === 'none') return []
    const { from = style } = change
    if (!styles.includes(from)) return [noStyle(id, change, `there is no style "${from}"`, style)]
    const terms = termsOf(from)
    return terms ? settingsOf(id, change, from, terms.options) : []
  })
}

/** What a place has to know of its style. */
export type Terms = {
  room: Room
  options: Options
  /** The ground, the water and what is around the houses, as it proposes them. */
  ground?: GroundKind
  water?: WaterSaid
  outside?: OutsideSaid
}

/** Of a style that is always there. */
export const termsOf = (style: string): Terms | undefined =>
  style === 'fachwerk'
    ? FACHWERK
    : Object.hasOwn(SHIPPED, style)
      ? { ...SHIPPED[style]!, room: { ...ROOM, ...SHIPPED[style]!.room } }
      : undefined

/** A copy of a scenery whose fields are all right, or what is wrong with them. */
export function shapeOf(given: unknown, styles: readonly string[]): { problems: Problem[]; scenery?: Scenery } {
  const value = unshared(given)
  const faults = shapeFaults(value, styles)
  return faults.length ? { problems: problemsIn(value, faults, 'error') } : { problems: [], scenery: value as Scenery }
}

/** Where the houses of such a style are, or why there are none. `water`: what there is to be of it. */
export function placeOf(
  scenery: Scenery,
  { room, options }: Terms,
  water: Wished | undefined,
  styles?: readonly string[],
): { problems: Problem[]; layout?: Layout } {
  const layout = layoutOf(scenery, room, water)
  const { style, options: set = {} } = scenery
  const wrong = optionFaults(options, set).map(({ key, message }): Fault => {
    return { message: `options: the style "${style}" ${message}`, item: set, key }
  })
  const faults = [...wrong, ...(water?.isAsked ? waterFaults(scenery, layout) : []), ...roomFaults(scenery, layout)]
  if (faults.length) return { problems: problemsIn(scenery, faults, 'error') }
  const idle = [...idleFaults(scenery, layout), ...(styles ? plotFaults(scenery, layout, styles) : [])]
  return { problems: problemsIn(scenery, idle, 'warning'), layout }
}

/**
 * What is wrong with a scenery: its errors, or the warnings of one without any. `path` leads to the place in the file as
 * with `checkHouse`. `styles` are the names of those the host has besides ours: how much room their houses need and
 * which options they have, only `growScenery` hears from them, so it may still find something wrong with these.
 */
export function checkScenery(value: unknown, { styles = [] }: { styles?: readonly string[] } = {}): Problem[] {
  const known = [...STYLES, ...styles]
  const { problems, scenery } = shapeOf(value, known)
  if (!scenery) return problems
  const terms = termsOf(scenery.style)
  if (!terms) return []
  const { look, water } = scenery
  // What a look in a file says about water nobody knows here: without any, nothing is called wrong that may be right.
  const isKnown = typeof look !== 'string' || water !== undefined
  const looks = typeof look === 'object' ? [look] : []
  return placeOf(scenery, terms, isKnown ? landOf(scenery, terms, looks).water : undefined, known).problems
}
