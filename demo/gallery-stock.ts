import { CATALOG } from '../src/house/catalog'
import { isPieceChoice } from '../src/house/look'
import type { OptionValue } from '../src/house/schema'
import { canMirror, turnOf } from '../src/house/stairs'
import type { Meta } from '../src/meta'
import { takenOptions } from '../src/props/colors'
import { controlsOf } from '../src/props/controls'
import { standardPattern, standardPiece, standardRoom, standardSuite } from '../src/props/standard'
import type { Option, Options, OptionSchema } from '../src/sandbox/options'
import { termsOf } from '../src/scenery/check'
import { styleText } from '../src/scenery/grow'
import { STOCK } from '../src/scenery/stock'
import { DEEP, WIDE } from '../src/scenery/style'

export const kinds = {
  piece: 'Pieces',
  suite: 'Suites',
  room: 'Rooms',
  style: 'Houses',
  pattern: 'Patterns',
  older: 'Older types',
}
export const names = {
  piece: 'Piece',
  suite: 'Suite',
  room: 'Room',
  style: 'House',
  pattern: 'Pattern',
  older: 'Older type',
}
export type Kind = keyof typeof kinds
export interface Item extends Meta {
  level: Kind
  name: string
}

export const items: Item[] = [
  ...STOCK.filter((item): item is typeof item & Item => Object.hasOwn(kinds, item.level)),
  ...Object.entries(CATALOG).map(([name, entry]): Item => ({
    name,
    level: 'older',
    roles: [name],
    tags: [entry.stands, entry.outdoor ? 'outdoor' : 'indoor'],
    about: entry.about ?? `${entry.outdoor ? 'Outdoor' : 'Indoor'} · ${entry.size.join(' × ')} m`,
  })),
]

export const counterpart = (item: Item) => {
  const other = item.level === 'piece' ? 'older' : item.level === 'older' ? 'piece' : undefined
  return items.find((one) => one.name === item.name && one.level === other)
}

export interface Filter {
  query: string
  role: string
  tag: string
}

export function matches(item: Item, { query, role, tag }: Filter) {
  if (role && !item.roles.includes(role)) return false
  if (tag && !item.tags.includes(tag)) return false
  // A word of a description counts from its start: "bed" is not in "ribbed".
  const text = [item.about, ...item.roles, ...item.tags]
    .join(' ')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
  return wordsOf(query).every((word) => item.name.includes(word) || text.some((other) => other.startsWith(word)))
}

const wordsOf = (query: string) =>
  query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** Things of that very name first, then those with the word in their name, then the rest in their usual order. */
export function byName(found: Item[], query: string): Item[] {
  const words = wordsOf(query)
  const rank = ({ name }: Item) => (words.includes(name) ? 0 : words.some((word) => name.includes(word)) ? 1 : 2)
  return found.toSorted((a, b) => rank(a) - rank(b))
}

const measure = (value: number, [minimum, maximum]: readonly [number, number], multipleOf = 0.1): Option => ({
  type: 'number',
  default: value,
  minimum,
  maximum,
  multipleOf,
})

const finish = (value: string): Option =>
  value.startsWith('#')
    ? { type: 'string', default: value, format: 'color' }
    : { type: 'string', default: value, anyOf: [{ enum: [value] }, { format: 'color' }] }

function olderOptions(name: string): Options {
  const { size, surface, accent } = CATALOG[name]!
  const dimension = (value: number) => measure(value, [Math.ceil(value * 500) / 1000, value * 2], 0.001)
  return {
    width: dimension(size[0]),
    depth: dimension(size[1]),
    height: dimension(size[2]),
    surface: finish(surface),
    ...(accent && { accent: finish(accent) }),
    ...(canMirror(name) && { mirror: { type: 'boolean', default: false } }),
    ...(name === 'spiralstairs' && { turn: measure(turnOf({ type: name }), [90, 360], 1) }),
  }
}

export interface Exhibit {
  item: Item
  text?: string
  options: Readonly<Record<string, OptionSchema>>
  space: Options
}

export async function exhibit(item: Item): Promise<Exhibit> {
  const { name, level } = item
  if (level === 'older') return { item, options: olderOptions(name), space: {} }
  if (level === 'style') {
    const { options, room } = termsOf(name)!
    const text = await styleText(name)
    const space: Record<string, Option> = {
      plotWidth: measure(room.wide[1], WIDE),
      plotDepth: measure(room.deep, DEEP),
    }
    if (text?.includes('plot.slope')) space.slope = measure(0, [-3, 3])
    return { item, text, options, space }
  }
  const load = { piece: standardPiece, room: standardRoom, suite: standardSuite, pattern: standardPattern }[level]
  const { text, options } = (await load(name))!
  const space: Record<string, Option> = {}
  if (level === 'room' || level === 'suite') {
    space.roomWidth = measure(level === 'room' ? 6 : 5, [1.5, 12])
    space.roomDepth = measure(level === 'room' ? 5 : 4, [1.5, 12])
  }
  return { item, text, options: options.properties, space }
}

export function fieldsOf({ options, space }: Exhibit, values: Record<string, OptionValue>) {
  const all: Record<string, OptionSchema> = { ...space, ...options }
  return controlsOf(all, values).map((control) => {
    const option = all[control.name]!
    const share = ['full', 'tidy', 'open', 'broad', 'mats', 'knots', 'scale'].includes(control.name)
    const unit =
      control.name === 'pitch' || control.name === 'turn'
        ? '°'
        : control.name === 'area'
          ? ' m²'
          : control.kind === 'number' && !control.whole && !share
            ? ' m'
            : ''
    return {
      ...control,
      description: option.description,
      color: option.means !== 'piece' && 'anyOf' in option,
      unit,
    }
  })
}

export interface Settings {
  seed: number
  values: Record<string, OptionValue>
  compare: boolean
}

export const defaults = (): Settings => ({ seed: 1, values: {}, compare: false })

export function address({ level, name }: Item, { seed, values, compare } = defaults()) {
  const query = new URLSearchParams()
  if (level !== 'older') query.set('seed', String(seed))
  if (compare) query.set('compare', '1')
  for (const [key, value] of Object.entries(values))
    query.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value))
  return `#${level}/${name}${query.size ? '?' + query : ''}`
}

export function destination(hash: string) {
  const [path, query] = hash.slice(1).split('?')
  const item = items.find((one) => path === one.level + '/' + one.name)
  const kind = Object.hasOwn(kinds, path!) ? (path as Kind) : undefined
  return { item, kind, query: new URLSearchParams(query) }
}

export function settingsOf(show: Exhibit, query: URLSearchParams): Settings {
  const options: Record<string, OptionSchema> = { ...show.space, ...show.options }
  const values: Record<string, OptionValue> = {}
  for (const [name, option] of Object.entries(options)) {
    const raw = query.get(name)
    if (!raw) continue
    let value: OptionValue
    if (option.means === 'piece') {
      if (raw.startsWith('[') || raw.startsWith('{')) {
        try {
          const parsed: unknown = JSON.parse(raw)
          if (!isPieceChoice(parsed)) continue
          value = parsed
        } catch {
          continue
        }
      } else value = raw
    } else if (!('type' in option)) continue
    else if (option.type === 'boolean') value = raw === 'true' || raw === 'false' ? raw === 'true' : raw
    else if (option.type === 'string') value = raw
    else value = Number(raw)
    if (value !== option.default) values[name] = value
  }
  const seed = Number(query.get('seed') ?? 1)
  return {
    seed: Number.isSafeInteger(seed) && seed >= 0 ? seed : 1,
    values: takenOptions(options, values),
    compare: query.get('compare') === '1' && !!counterpart(show.item),
  }
}
