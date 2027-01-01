/** What is wrong with a scenery, with the field and what to write instead. */
import { closest } from '../house/find.js'
import { MOST_OFTEN } from '../house/look.js'
import { type Fault, type Problem, problemsIn, unshared } from '../house/problem.js'
import type { House } from '../house/schema.js'
import { isRecord, test, type Test } from '../house/shapes.js'
import { validateHouse } from '../house/validate.js'
import { MOST_OPTIONS, optionFaults, type Options } from '../sandbox/options.js'
import { got, joined } from '../sandbox/words.js'
import { drawingFaults, placedFaults } from './layouts/check.js'
import { DRAWING, LAYOUTS, PARTS } from './layouts/fields.js'
import { hasInside } from './insides/index.js'
import { idIn, isGreen } from './layouts/sites.js'
import type { Drawn } from './layouts/types.js'
import { FACHWERK } from './fachwerk/index.js'
import {
  CHANGE,
  CITY,
  DISTRICT,
  GROUND,
  TREES,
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
import { namesOf } from './city/names.js'
import { isBlockId, OF_MANY, toldOf } from './districts.js'
import { type Layout, layoutOf, type RoomOf } from './layout.js'
import { type PlotChange, type Scenery, USUAL } from './schema.js'
import { DEEP, type Heard, ROOM, type Room, WIDE } from './style.js'
import { SHIPPED } from './styles/index.js'
import type { GroundKind } from './kinds.js'
import { landOf } from './said.js'
import { WATERS, type WaterSaid, type Wished } from './water/words.js'
import { isThingId, isWayChange } from './outside/ids.js'
import type { OutsideSaid } from './outside/words.js'
import { isUse, PLOT_CONTEXTS, USE_NAMES } from './uses.js'
import { MOST_WAYS, wayId } from './ways.js'

/** So many wrong ids are told which ones are like them: comparing takes a while. */
const COMPARED = 10

/** What the format is meant to have one day: who has read of it hears that it isn't a typing error. */
const LATER: Record<string, string> = {
  season: 'write trees: { season: autumn } or for winter ground: { kind: snow }',
  time: 'time of day is up to who shows it',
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

/** `lists`: those in the file, one or two, by the field they are in. */
function wayFaults(where: string, lists: string[][], garden = false): Fault[] {
  const all = lists.flatMap((ways) => ways.map((name, key) => ({ name, key, item: ways })))
  const ids = all.map(({ name }) => wayId(name))
  return all.flatMap(({ name, key, item }, i): Fault[] => {
    const id = ids[i]!
    const fault = (message: string) => [{ message: `${where}: ${message}`, item, key }]
    if (
      where === 'layout' &&
      (isThingId(id, [], garden) ||
        ['church', 'churchyard', 'sea', 'lake', 'river'].includes(id) ||
        /-[lr]\d+$/.test(id))
    )
      return fault(`the way "${name}" needs an id of its own: choose another name`)
    if (!id) return fault(`the way "${name}" gets no id: give it a name with letters`)
    if (/^square(-\d+)?$/.test(id))
      return fault(`the way "${name}" gets the id "${id}", which is the square's: another name`)
    if (where === 'city' && /^block-\d+-\d+/.test(id))
      return fault(`the way "${name}" gets the id "${id}", which is that of a block: another name`)
    const first = ids.indexOf(id)
    if (first === i) return []
    return fault(`the ways "${all[first]!.name}" and "${name}" get the same id "${id}": give one of them another name`)
  })
}

/** The names of all ways, as far as the file is right. */
function waysIn({ village, city, layout }: Fields): string[] {
  const kind = isRecord(layout) ? layout.kind : layout
  if (typeof kind === 'string' && Object.hasOwn(LAYOUTS, kind)) {
    const names =
      isRecord(layout) && Array.isArray(layout.names) ? layout.names.filter((name) => typeof name === 'string') : []
    return LAYOUTS[kind as keyof typeof LAYOUTS].names(names)
  }
  if (isRecord(layout)) {
    if (Array.isArray(layout.ways))
      return layout.ways.flatMap((way) => (isRecord(way) && typeof way.name === 'string' ? [way.name] : []))
  }
  if (isRecord(village)) return VILLAGE.fields.ways!.must(village.ways) ? USUAL.ways : (village.ways as string[])
  if (
    !isRecord(city) ||
    Object.entries(CITY.fields).some(([key, { must }]) => city[key] !== undefined && must(city[key]))
  )
    return []
  const { avenues, streets } = namesOf(city)
  return [...avenues, ...streets]
}

/** One of them there has to be. */
function kindFaults(value: Fields): Fault[] {
  const present = ['village', 'city', 'layout'].filter((key) => value[key] !== undefined)
  if (present.length === 1) return []
  const message = 'choose one of village, city and layout, for example layout: old-town'
  return [{ message, item: value, key: present[1] ?? 'village' }]
}

/** What is wrong with the ways of a city that are each right by themselves. */
function cityFaults(city: Fields): Fault[] {
  if (Object.entries(CITY.fields).some(([key, { must }]) => city[key] !== undefined && must(city[key]))) return []
  const { avenues, streets } = namesOf(city)
  if (avenues.length === 2 && streets.length === 2) {
    const message = 'city: between 2 avenues and 2 streets there is only the square: one more of them'
    return [{ message, item: city, key: 'avenues' }]
  }
  // One of those that only have a number is nowhere in the file.
  const isTold = ({ item }: Fault) => item === city.avenues || item === city.streets
  return wayFaults('city', [avenues, streets]).map((fault) =>
    isTold(fault) ? fault : { message: fault.message, item: city, key: 'avenues' },
  )
}

/** What a finished house makes itself; a seed is still for the inside of one that has none yet. */
const OF_STYLE = ['seed', 'options', 'from', 'look', 'use'] as const

function changeFaults(changes: Fields, item: Fields): Fault[] {
  const ways = waysIn(item).map(wayId)
  const isMany = (id: string) => (item.city !== undefined && isBlockId(id)) || isWayChange(id, ways)
  const all = Object.entries(changes)
  if (all.length > MOST_CHANGES) {
    const message = `changes can say something about ${MOST_CHANGES} plots at most; got ${all.length}`
    return [{ message, item, key: 'changes' }]
  }
  return all.flatMap(([id, change]): Fault[] => {
    if (change === 'none') return []
    const where = `changes "${id}"`
    const fault = (what: string, of: unknown = changes, key = id) => [{ message: `${where}: ${what}`, item: of, key }]
    if (!isRecord(change)) return fault(`must be none, or what is different such as { seed: 2 }, got ${got(change)}`)
    const alone = isMany(id)
      ? Object.keys(change).filter((key) => Object.hasOwn(CHANGE.fields, key) && !Object.hasOwn(DISTRICT.fields, key))
      : []
    if (alone.length)
      return alone.flatMap((key) =>
        fault(
          `${key} is for one house: write it at a plot; for all of them there are ${OF_MANY.join(', ')}`,
          change,
          key,
        ),
      )
    const wrong = fieldFaults(where, change, isMany(id) ? DISTRICT : CHANGE)
    const { house, inPlot, options, wishes } = change
    if (isRecord(options)) wrong.push(...settingFaults(options, change, `${where}, `))
    if (isRecord(wishes)) wrong.push(...fieldFaults(`${where}, wishes`, wishes, WISHES))
    if (wrong.length) return wrong
    if (!house) return inPlot ? fault('inPlot is for a finished house: leave it out', change, 'inPlot') : []
    const [first] = validateHouse(house)
    const why = first ?? wallless(house as unknown as House)
    if (why) return fault(`its house can't be used: ${why}`, change, 'house')
    const other = OF_STYLE.find((key) => {
      return change[key] !== undefined && (key !== 'seed' || hasInside(house as unknown as House))
    })
    return other
      ? fault(`has a finished house, for which ${other} does nothing: leave one of them out`, change, other)
      : []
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

function layoutFaults(value: Fields): Fault[] {
  if ('kind' in value) {
    const kind = value.kind
    if (typeof kind !== 'string' || !Object.hasOwn(LAYOUTS, kind))
      return [{ item: value, key: 'kind', message: `layout: choose ${joined(Object.keys(LAYOUTS))} for kind` }]
    const faults = fieldFaults('layout', value, LAYOUTS[kind as keyof typeof LAYOUTS].options)
    if (faults.length || !value.names) return faults
    const names = value.names as string[]
    if (kind === 'hill-town')
      for (const [key, name] of names.entries())
        if (['gate', 'tower'].includes(wayId(name)))
          faults.push({
            item: names,
            key,
            message: 'layout: the gate and tower have these ids already, choose another road name',
          })
    return [...faults, ...wayFaults('layout', [names], kind === 'garden-suburb')]
  }
  const faults = fieldFaults('layout', value, DRAWING)
  if (faults.length) return faults
  for (const [key, shape] of Object.entries(PARTS)) {
    for (const item of (value[key] ?? []) as Fields[]) faults.push(...fieldFaults('layout.' + key, item, shape))
  }
  return faults.length ? faults : drawingFaults(value as unknown as Drawn)
}

function useWeightFaults(table: Fields, where: string): Fault[] {
  return Object.entries(table).flatMap(([name, weight]): Fault[] => {
    if (!isUse(name)) {
      const [like] = closest(name, USE_NAMES, 1)
      const instead = like ? `did you mean "${like}"?` : `there are ${joined(USE_NAMES)}`
      return [{ message: `${where}: no use is called "${name}"; ${instead}`, item: table, key: name }]
    }
    if (weight === undefined) return []
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0 || weight > MOST_OFTEN) {
      return [
        {
          message: `${where}: "${name}" must be a number from 0 to ${MOST_OFTEN}, got ${got(weight)}`,
          item: table,
          key: name,
        },
      ]
    }
    return []
  })
}

function usesFaults(uses: Fields): Fault[] {
  if (!('contexts' in uses) && !('fallback' in uses)) return useWeightFaults(uses, 'uses')
  const faults: Fault[] = []
  for (const key of Object.keys(uses)) {
    if (key !== 'contexts' && key !== 'fallback') {
      faults.push({
        message: `uses: no field is called "${key}"; a use-prior table takes contexts and optional fallback`,
        item: uses,
        key,
      })
    }
  }
  if (!('contexts' in uses) || !isRecord(uses.contexts)) {
    faults.push({
      message: `uses: contexts must be an object by site context (${joined(PLOT_CONTEXTS)}), got ${got(uses.contexts)}`,
      item: uses,
      key: 'contexts',
    })
  } else {
    for (const [ctx, entry] of Object.entries(uses.contexts)) {
      if (!(PLOT_CONTEXTS as readonly string[]).includes(ctx)) {
        const [like] = closest(ctx, PLOT_CONTEXTS, 1)
        const instead = like ? `did you mean "${like}"?` : `there are ${joined(PLOT_CONTEXTS)}`
        faults.push({
          message: `uses.contexts: no site context is called "${ctx}"; ${instead}`,
          item: uses.contexts,
          key: ctx,
        })
        continue
      }
      if (entry === undefined) continue
      if (!isRecord(entry)) {
        faults.push({
          message: `uses.contexts.${ctx}: must be an object with uses and optional busy, got ${got(entry)}`,
          item: uses.contexts,
          key: ctx,
        })
        continue
      }
      for (const key of Object.keys(entry)) {
        if (key !== 'busy' && key !== 'uses') {
          faults.push({
            message: `uses.contexts.${ctx}: no field is called "${key}"; only busy and uses are allowed`,
            item: entry,
            key,
          })
        }
      }
      if (
        entry.busy !== undefined &&
        (typeof entry.busy !== 'number' || !Number.isFinite(entry.busy) || entry.busy < 0 || entry.busy > 1)
      ) {
        faults.push({
          message: `uses.contexts.${ctx}: busy must be a number from 0 to 1, got ${got(entry.busy)}`,
          item: entry,
          key: 'busy',
        })
      }
      if (!isRecord(entry.uses)) {
        faults.push({
          message: `uses.contexts.${ctx}: uses must be weights over ${joined(USE_NAMES)}, got ${got(entry.uses)}`,
          item: entry,
          key: 'uses',
        })
      } else {
        faults.push(...useWeightFaults(entry.uses, `uses.contexts.${ctx}.uses`))
      }
    }
  }
  if (uses.fallback !== undefined) {
    if (!isRecord(uses.fallback)) {
      faults.push({
        message: `uses: fallback must be weights over ${joined(USE_NAMES)}, got ${got(uses.fallback)}`,
        item: uses,
        key: 'fallback',
      })
    } else {
      faults.push(...useWeightFaults(uses.fallback, 'uses.fallback'))
    }
  }
  return faults
}

/** Everything that can be said without knowing the style. */
function shapeFaults(value: unknown, styles: readonly string[]): Fault[] {
  if (!isRecord(value))
    return [{ message: 'a scenery has fields: style, village, city or layout, and more', item: value }]
  const { ground, village, city, changes, options, outside, water, trees, layout, uses } = value
  const style = { ...SCENERY.fields.style!, must: styleIn(styles) }
  return [
    ...fieldFaults('', value, { ...SCENERY, fields: { ...SCENERY.fields, style } }),
    ...kindFaults(value),
    ...(isRecord(layout) ? layoutFaults(layout) : []),
    ...(isRecord(options) ? settingFaults(options, value) : []),
    ...(isRecord(ground) ? fieldFaults('ground', ground, GROUND) : []),
    ...(isRecord(water) ? fieldFaults('water', water, WATER) : []),
    ...(isRecord(trees) ? fieldFaults('trees', trees, TREES) : []),
    ...(isRecord(outside) ? fieldFaults('outside', outside, OUTSIDE) : []),
    ...(isRecord(village) ? fieldFaults('village', village, VILLAGE) : []),
    ...(isRecord(village) && village.ways !== undefined && !VILLAGE.fields.ways!.must(village.ways)
      ? wayFaults('village', [village.ways as string[]])
      : []),
    ...(isRecord(city) ? [...fieldFaults('city', city, CITY), ...cityFaults(city)] : []),
    ...(isRecord(uses) ? usesFaults(uses) : []),
    ...(isRecord(changes) ? changeFaults(changes, value) : []),
  ]
}

/** More houses than there is room for. */
function roomFaults(scenery: Scenery, { used, wanted, size, ways, water, short }: Layout): Fault[] {
  const { village, city, ground } = scenery
  if (city && short) return cityRoomFaults(scenery, short, size)
  const count = used.filter((plot) => !plot.site).length
  if (count >= wanted) return []
  const instead = joined([
    'fewer houses',
    ...(village && ways.length < MOST_WAYS ? ['another way'] : []),
    ...(city ? ['another avenue or street'] : []),
    ...(size < LARGEST_SIZE ? [`a larger ground.size than ${size}`] : []),
    // A beach has a sea without a word about it.
    ...(water?.waters.some((w) => w.kind !== 'canal') ? ['water: none'] : []),
    ...((ground?.hills ?? USUAL.hills) > 4 ? ['lower ground.hills'] : []),
    ...(Object.values(scenery.changes ?? {}).includes('none') ? ['fewer plots with none'] : []),
  ])
  const only = `${ways.length === 1 ? 'one way has' : `${ways.length} ways have`} room for ${count}`
  if (scenery.layout)
    return [
      {
        message: `layout: houses is ${wanted}, but ${only}: ${instead}`,
        item: typeof scenery.layout === 'string' ? scenery : scenery.layout,
        key: typeof scenery.layout === 'string' ? 'layout' : 'houses',
      },
    ]
  const message = `${city ? 'city' : 'village'}: houses is ${wanted}, but ${only}: ${instead}`
  return [{ message, item: city ?? village!, key: 'houses' }]
}

/** More plots than a place can have houses, without a word about how many there are to be: some blocks stay empty. */
function emptyFaults({ city }: Scenery, { plots, used, next }: Layout): Fault[] {
  if (!city || city.houses !== undefined || !next) return []
  const message = `city: it has ${plots.length} plots, and a place ${used.length} houses at most: those furthest out stay empty; fewer avenues or streets, or houses: ${used.length} if that is right`
  return [{ message, item: city, key: 'houses' }]
}

/** More blocks than the ground has room for. */
function cityRoomFaults({ city = {}, style, ...scenery }: Scenery, short: number, size: number): Fault[] {
  const { avenues, streets } = namesOf(city)
  const what = `${avenues.length} avenues and ${streets.length} streets with houses of "${style}" between them need a ground.size of ${short}`
  const instead =
    short <= LARGEST_SIZE
      ? `a larger one than ${size}, or fewer of them`
      : `fewer of them, for it can be ${LARGEST_SIZE} at most`
  const { ground } = scenery
  return [
    {
      message: `city: ${what}: ${instead}`,
      item: city,
      key: ground && avenues.length < streets.length ? 'streets' : 'avenues',
    },
  ]
}

/** What the file wants to have, and there is no place for. */
function waterFaults(scenery: Scenery, { missing = [], size, ways, short }: Layout): Fault[] {
  if (short) return []
  return missing.map((kind) => {
    const instead = joined([
      ...(size < LARGEST_SIZE ? [`a larger ground.size than ${size}`] : []),
      ...(scenery.city ? ['fewer avenues or streets'] : ways.length > 1 && kind !== 'sea' ? ['fewer ways'] : []),
      ...(kind === 'sea' ? [] : ['another seed']),
      `leave ${kind} out`,
    ])
    const where = { sea: 'beyond the houses around the square', river: 'between the houses, the ways and the edge' }
    const place = scenery.city ? 'beside the city' : kind === 'lake' ? 'between the ways' : where[kind]
    const message = `water: there is no room for a ${kind} ${place}: ${instead}`
    return typeof scenery.water === 'object'
      ? { message, item: scenery.water, key: kind }
      : { message, item: scenery, key: 'water' }
  })
}

/** Changes to plots without a house: another seed may have moved them, so they are no errors. */
function idleFaults(scenery: Scenery, { plots, used, ways, wanted, city, streets, sites }: Layout): Fault[] {
  const { changes = {} } = scenery
  const ids = plots.map((plot) => plot.id)
  const wayIds = ways.map(({ id }) => id)
  const blocks = (city?.blocks ?? []).flatMap(({ id }) => id ?? [])
  let compared = 0
  return Object.keys(changes).flatMap((id): Fault[] => {
    const fault = (message: string) => [{ message: `changes "${id}": ${message}`, item: changes, key: id }]
    const isBlock = blocks.includes(id)
    if (isBlock || (!ids.includes(id) && isWayChange(id, wayIds))) {
      if (city?.blocks.some((one) => one.id === id && one.is === 'square'))
        return fault('this block is the square, where no houses are: it stays as it is')
      const isThere = used.some(({ way, block, site }) => !site && (way === id || block === id))
      return isThere || changes[id] === 'none'
        ? []
        : fault(`no house stands ${isBlock ? 'in this block' : 'at this way'}`)
    }
    if (city && isBlockId(id)) return fault(`there is no such block; there are ${blocks[0]} to ${blocks.at(-1)}`)
    const site = ids.includes(id) ? undefined : sites?.find((one) => one.id === id)
    if (site && ['church', 'gate', 'tower'].includes(site.is) && changes[id] === 'none') return []
    if (site && isGreen(site.is)) {
      const change = changes[id]!
      if (change === 'none') return []
      return change.from !== undefined || change.house
        ? fault(`this site ${TOO_SMALL}`)
        : fault('nothing stands on this site: name a style with from, as in from: lighthouse, or in landmark')
    }
    if (!ids.includes(id)) {
      if (id === takenBack(scenery, { ways })) return []
      // Which of these there are is only known once the houses stand.
      if (isThingId(id, ways, streets?.frontage === 'garden') || streets?.things?.some((t) => t.id === id)) return []
      const like = id.length <= 2 * LONGEST_NAME && compared++ < COMPARED ? closest(id, ids, 3) : []
      return fault(`there is no such plot in this place${like.length ? `; there is ${joined(like)}` : ''}`)
    }
    if (changes[id] === 'none' || used.some((plot) => plot.id === id)) return []
    return fault(`no house gets there, the ${wanted} houses end before it`)
  })
}

/** What a change sets that its style doesn't take: the rest of it counts. */
export function settingsOf(id: string, change: PlotChange, style: string, options: Options | undefined): Fault[] {
  if (!options) return []
  const { options: set = {} } = change
  return optionFaults(options, set).map(({ key, message }) => {
    return { message: `changes "${id}": options: the style "${style}" ${message}`, item: set, key }
  })
}

export const noStyle = (id: string, change: PlotChange, why: string, main: string, isMany = false): Fault => ({
  message: `changes "${id}": ${why}; ${isMany ? 'its houses stay of' : 'it stays a house of'} "${main}"`,
  item: change,
  key: 'from',
})

export const noLandmark = (scenery: Scenery, why: string): Fault => ({
  message: `landmark: ${why}; it is left out`,
  item: scenery,
  key: 'landmark',
})

const TOO_SMALL = `is too small for a building: ${WIDE[0]} × ${DEEP[0]} m at least`

/** The id of the site in a village or a city whose landmark is taken back with `none`, whether there would be room for it or not. */
function takenBack({ landmark, changes = {}, layout }: Scenery, { ways }: Pick<Layout, 'ways'>): string | undefined {
  const id = idIn(ways, 'green')
  return landmark !== undefined && !layout && Object.hasOwn(changes, id) && changes[id] === 'none' ? id : undefined
}

/** A landmark in a place that has no room for its site. */
function landmarkFaults(scenery: Scenery, { sites = [], plots, ways }: Layout): Fault[] {
  const { landmark, changes = {}, layout, city } = scenery
  if (landmark === undefined || takenBack(scenery, { ways })) return []
  const fault = (message: string) => [{ message: `landmark: ${message}`, item: scenery, key: 'landmark' }]
  const first = sites.find(({ is }) => isGreen(is))
  if (first) {
    const isPark = Object.hasOwn(changes, first.id) && changes[first.id] === 'none'
    return isPark || plots.some(({ id, site }) => site && id === first.id)
      ? []
      : fault(`the site "${first.id}" ${TOO_SMALL}`)
  }
  const why = layout
    ? 'there is no room for its site here: another seed, a larger ground.size'
    : city
      ? 'no park has room for a landmark here: leave a block free with changes: { block-1-1: none }'
      : 'there is no room for its site beside a way here: fewer houses, another seed, a larger ground.size'
  const plot = city ? 'block-1-1-s1' : 'square-1'
  return fault(`${why}, or name the style at a plot, as in changes: { ${plot}: { from: ${landmark} } }`)
}

/** The same as far as it can be said without reading a style. */
function plotFaults(scenery: Scenery, { used }: Layout, styles: readonly string[]): Fault[] {
  // What is wrong with a way or a block is told once.
  const known = new Set<string>()
  return used.flatMap((plot) => {
    let from = scenery.style
    return toldOf(scenery, plot).flatMap(({ id, change }) => {
      const wanted = change.from ?? from
      const isKnown = styles.includes(wanted)
      const faults = !isKnown
        ? [noStyle(id, change, `there is no style "${wanted}"`, from, id !== plot.id)]
        : settingsOf(id, change, wanted, termsOf(wanted)?.options)
      if (isKnown) from = wanted
      const key = `${id} ${from}`
      if (known.has(key)) return []
      known.add(key)
      return faults
    })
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
  /** What it hears besides its plot, the dice and its options. */
  hears?: readonly Heard[]
}

/** Of a style that is always there. */
export const termsOf = (style: string): Terms | undefined =>
  style === 'fachwerk'
    ? FACHWERK
    : Object.hasOwn(SHIPPED, style)
      ? { ...SHIPPED[style]!, room: { ...ROOM, ...SHIPPED[style]!.room } }
      : undefined

/** The styles that ways and blocks name: the plots there are as large as these want them. */
export const manyFrom = ({ changes = {}, village, city, layout }: Scenery): string[] => {
  const ways = waysIn({ village, city, layout }).map(wayId)
  return Object.entries(changes).flatMap(([id, change]) =>
    typeof change === 'object' &&
    change.from !== undefined &&
    ((city !== undefined && isBlockId(id)) || isWayChange(id, ways))
      ? [change.from]
      : [],
  )
}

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
  { styles, roomOf = (style) => termsOf(style)?.room }: { styles?: readonly string[]; roomOf?: RoomOf } = {},
): { problems: Problem[]; layout?: Layout } {
  const layout = layoutOf(scenery, room, water, roomOf)
  const { style, options: set = {} } = scenery
  const wrong = optionFaults(options, set).map(({ key, message }): Fault => {
    return { message: `options: the style "${style}" ${message}`, item: set, key }
  })
  const drawing = typeof scenery.layout === 'object' && !('kind' in scenery.layout) ? scenery.layout : undefined
  const names = typeof scenery.layout === 'object' && 'kind' in scenery.layout && scenery.layout.names
  if (names) {
    const taken = [...(layout.streets?.canals ?? []), ...(layout.streets?.open ?? [])]
    for (const [key, name] of names.entries())
      if (taken.some(({ id }) => id === wayId(name)))
        wrong.push({
          item: names,
          key,
          message: `layout: the way "${name}" needs an id of its own, choose another name`,
        })
  }
  const faults = [
    ...wrong,
    ...(drawing ? placedFaults(drawing, layout, scenery) : []),
    ...(water?.isAsked ? waterFaults(scenery, layout) : []),
    ...(scenery.layout ? [] : roomFaults(scenery, layout)),
  ]
  if (faults.length) return { problems: problemsIn(scenery, faults, 'error') }
  const idle = [
    ...(scenery.layout ? roomFaults(scenery, layout) : []),
    ...emptyFaults(scenery, layout),
    ...landmarkFaults(scenery, layout),
    ...idleFaults(scenery, layout),
    ...(styles ? plotFaults(scenery, layout, styles) : []),
  ]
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
  // How much room the houses of a style of the host need, only it knows.
  if (!terms || manyFrom(scenery).some((style) => known.includes(style) && !termsOf(style))) return []
  const { look, water, landmark } = scenery
  // What a look in a file says about water nobody knows here: without any, nothing is called wrong that may be right.
  const isKnown = typeof look !== 'string' || water !== undefined
  const looks = typeof look === 'object' ? [look] : []
  const wished = isKnown ? landOf(scenery, terms, looks).water : undefined
  const isMissing = landmark !== undefined && !known.includes(landmark)
  const lost = isMissing ? [noLandmark(scenery, `there is no style "${landmark}"`)] : []
  // A copy of our own.
  if (isMissing) delete scenery.landmark
  return [...problemsIn(scenery, lost, 'warning'), ...placeOf(scenery, terms, wished, { styles: known }).problems]
}
