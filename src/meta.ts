/**
 * What a file says about itself, the same for a piece, a room, a look, a style and a layout: `export const meta = { … }`, or
 * `"meta"` in a look. It is for whoever chooses files when a house or a place is written. Nothing is drawn by it, so a file
 * more in the stock changes no house that is there.
 */
import { massFault } from './house/material.js'
import { productFault } from './house/product.js'
import type { Product } from './house/schema.js'
import { closest, isRecord } from './sandbox/values.js'
import { got, joined } from './sandbox/words.js'

export interface Meta {
  /** One line: what it is. */
  about: string
  /** What it can be used as, in words of `ROLES`: `chair`, `bedroom`, `townhouse`. */
  roles: readonly string[]
  /** Where it fits: `medieval`, `coast`, `brick`. Any words; those in `TAGS` are found by others. */
  tags: readonly string[]
  /** Of a piece: what it is in a shop. It counts for every thing from this file that says none itself (`quantities`). */
  product?: Product
  /** Of a piece: what it weighs in kilograms, with any options, where its parts can't tell (`massOf`): a machine, a car. */
  mass?: number
}
/** What such a file is. */
export type Level = 'pattern' | 'piece' | 'suite' | 'room' | 'look' | 'style' | 'layout'

/** The roles of each level. Under a wider one stand those that are one as well: who looks for a `seat` finds a `chair`. */
export const ROLES: Readonly<Record<Level, Readonly<Record<string, readonly string[]>>>> = {
  pattern: { wood: [], gravel: [], tiles: [], wallpaper: [] },
  piece: {
    seat: ['chair', 'armchair', 'sofa', 'bench', 'stool'],
    table: ['coffeetable', 'desk', 'counter', 'workbench', 'display'],
    storage: ['dresser', 'nightstand', 'shelf', 'wardrobe', 'barrel'],
    lamp: ['floorlamp', 'tablelamp', 'streetlamp', 'pendant'],
    kitchenrun: [],
    appliance: ['stove', 'fridge', 'washer'],
    plumbing: ['bathtub', 'shower', 'toilet', 'basin', 'sinkunit'],
    television: [],
    coatrack: [],
    clock: [],
    piano: [],
    mirror: [],
    laundry: [],
    bakery: [],
    cooking: [],
    sewing: [],
    scales: [],
    curtain: [],
    trolley: [],
    hearth: [],
    ladder: [],
    board: [],
    exercise: ['treadmill', 'weights'],
    luggage: [],
    art: ['picture', 'sculpture'],
    tools: [],
    bed: [],
    rug: [],
    screen: [],
    railing: [],
    plant: [],
    ornament: ['vase', 'books', 'jug'],
    vehicle: ['car', 'van', 'boat'],
    shelter: ['tent', 'gazebo', 'busstop'],
    stall: ['kiosk'],
    water: ['fountain', 'well'],
    crossing: ['bridge', 'jetty'],
    play: [],
    street: ['signpost', 'trafficlight', 'hydrant', 'mailbox'],
  },
  suite: {
    seating: [],
    dining: [],
    sleeping: [],
    desk: [],
    reading: [],
  },
  room: {
    bedroom: ['children', 'hotelroom'],
    living: [],
    dining: ['cafe', 'tavern'],
    kitchen: [],
    bath: [],
    closet: [],
    study: ['library', 'classroom', 'office'],
    gym: [],
    gallery: [],
    hall: [],
    workshop: [],
    shop: [],
    barber: [],
    laundry: [],
    pharmacy: [],
    tailor: [],
    backroom: [],
  },
  look: { colors: [], furniture: [] },
  style: {
    home: ['house', 'cottage', 'townhouse', 'flats', 'tent'],
    work: ['office', 'shop', 'market', 'workshop', 'warehouse', 'factory', 'farm'],
    inn: [],
    hall: [],
    church: [],
    tower: ['lighthouse', 'windmill', 'pagoda'],
    landmark: [],
    castle: [],
    station: [],
    greenhouse: [],
    stage: [],
  },
  layout: { village: [], town: [], city: [], suburb: [], camp: [], harbour: [] },
}

/** Words for tags that others use, too. */
export const TAGS = {
  era: ['ancient', 'medieval', 'early-modern', 'victorian', 'art-deco', 'midcentury', 'contemporary', 'futuristic'],
  culture: ['nordic', 'northern-european', 'central-european', 'mediterranean', 'arabic', 'american', 'japanese'],
  setting: ['city', 'suburb', 'village', 'countryside', 'coast', 'harbour', 'desert', 'forest', 'camp', 'garden'],
  material: ['wood', 'timber-frame', 'brick', 'stone', 'clay', 'metal', 'glass', 'cloth', 'paper'],
  mood: ['cosy', 'elegant', 'plain', 'rustic', 'industrial', 'festive', 'playful', 'fairy-tale'],
} as const satisfies Readonly<Record<string, readonly string[]>>

const LONGEST = { about: 140, word: 40 }
const MOST = { roles: 8, tags: 12 }
const FIELDS = ['about', 'roles', 'tags']
const LIKE = "{ about: 'A chair with arms', roles: ['chair'], tags: ['midcentury', 'wood'] }"

/** All roles of a level, the wider ones first. */
export const rolesOf = (level: Level): string[] => [
  ...new Set(Object.entries(ROLES[level]).flatMap(([wide, narrow]) => [wide, ...narrow])),
]
/** The role and the wider one it belongs to. */
const widened = (level: Level, role: string): string[] => [
  role,
  ...Object.entries(ROLES[level]).flatMap(([wide, narrow]) => (narrow.includes(role) ? [wide] : [])),
]

const isWord = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= LONGEST.word && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)
const bare = (word: string) => word.replaceAll('-', '').replace(/s$/, '')
const KNOWN_TAGS: readonly string[] = Object.values(TAGS).flat()

interface Wrong {
  message: string
  /** Of `meta`, for whoever looks for its line. */
  field?: string
}

/** What a file says about itself as far as it is right, and what isn't: all of it are warnings, for nothing rests on it. */
export function metaIn(value: unknown, level: Level): { meta?: Meta; wrong: Wrong[] } {
  if (value === undefined) return { wrong: [] }
  if (!isRecord(value)) return { wrong: [{ message: `meta must be like ${LIKE}, got ${got(value)}` }] }
  const wrong: Wrong[] = []
  const tell = (field: string, message: string) => wrong.push({ message: `meta: ${message}`, field })
  const fields = level === 'piece' ? [...FIELDS, 'product', 'mass'] : FIELDS
  for (const key of Object.keys(value).filter((name) => !fields.includes(name))) {
    const [like] = closest(key.slice(0, LONGEST.word), fields, 1)
    tell(key, `no field is called ${got(key)}; ${like ? `did you mean "${like}"?` : `there are ${fields.join(', ')}`}`)
  }
  const { about = '' } = value
  const isLine = typeof about === 'string' && about.length <= LONGEST.about && !about.includes('\n')
  if (!isLine) tell('about', `about must be one line of up to ${LONGEST.about} letters, got ${got(about)}`)
  const words = (field: 'roles' | 'tags'): string[] => {
    const { [field]: list = [] } = value
    if (Array.isArray(list) && list.length <= MOST[field] && list.every(isWord)) return [...new Set(list)]
    tell(field, `${field} must be a list of up to ${MOST[field]} words such as "early-modern", got ${got(list)}`)
    return []
  }
  const [roles, tags] = [words('roles'), words('tags')]
  const known = rolesOf(level)
  for (const role of roles.filter((one) => !known.includes(one))) {
    const near = closest(role, known, 2).map((one) => `"${one}"`)
    const instead = near.length ? `did you mean ${joined(near)}?` : `there are ${known.join(', ')}.`
    tell(
      'roles',
      `"${role}" is no role of a ${level} that others know; ${instead} Only who looks for this word finds it`,
    )
  }
  for (const tag of tags.filter((one) => !KNOWN_TAGS.includes(one))) {
    const same = KNOWN_TAGS.find((one) => bare(one) === bare(tag))
    if (same) tell('tags', `others write the tag "${tag}" as "${same}"`)
  }
  const product = level === 'piece' ? (value.product as Product | undefined) : undefined
  const lost = product === undefined ? undefined : productFault(product)
  if (lost) tell('product', `product must be ${lost}`)
  const mass = level === 'piece' ? (value.mass as number | undefined) : undefined
  const odd = mass === undefined ? undefined : massFault(mass)
  if (odd) tell('mass', `mass must be ${odd}`)
  const things = { ...(product && !lost && { product }), ...(mass !== undefined && !odd && { mass }) }
  return { meta: { about: isLine ? about : '', roles, tags, ...things }, wrong }
}

/** What there is to choose from. */
export interface StockItem extends Meta {
  level: Level
  /** As a house or a place names it. */
  name: string
}
export interface StockWish {
  level?: Level
  /** Only what can be used as this. A wider role finds the narrower ones, too. */
  role?: string
  /** What has more of these comes first. What has none of them is still there, at the end. */
  tags?: readonly string[]
  /** Words that its name, its line, its roles or its tags may have, for the order as well. */
  text?: string
}

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
const SMALL = ['and', 'for', 'from', 'one', 'some', 'something', 'that', 'the', 'with']

/** What fits a wish, the best first; of two that fit alike, the one that is first in the list. */
export function findInStock<Item extends StockItem>(stock: readonly Item[], wish: StockWish = {}): Item[] {
  const { level, role, tags = [], text = '' } = wish
  const words = wordsOf(text).filter((word) => word.length > 2 && !SMALL.includes(word))
  const pointsOf = (item: Item): number => {
    const all = wordsOf([item.name, item.about, ...item.roles, ...item.tags].join(' '))
    // The very role goes before a narrower one, whatever else fits.
    const exact = role !== undefined && item.roles.includes(role) ? 1000 : 0
    return (
      exact +
      2 * tags.filter((tag) => item.tags.includes(tag)).length +
      words.filter((word) => all.some((one) => one.startsWith(word))).length
    )
  }
  return stock
    .filter((item) => level === undefined || item.level === level)
    .filter((item) => role === undefined || item.roles.some((one) => widened(item.level, one).includes(role)))
    .map((item) => ({ item, points: pointsOf(item) }))
    .sort((a, b) => b.points - a.points)
    .map(({ item }) => item)
}
