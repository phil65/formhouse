/** The rooms to find places for. Names here become ids in the house as well. */
import type { P2, Side } from '../../house/schema.js'
import { isRecord } from '../../house/shapes.js'
import {
  BATH,
  BEDROOM,
  CHILDREN,
  DINING,
  GUEST,
  KITCHEN,
  LIVING,
  type Purpose,
  purposeOf,
  SITTING,
  STORE,
  STUDY,
} from '../insides/purpose.js'
import { type KindName, kindOf, KINDS, SLEEPING } from '../homes/kinds.js'
import type { Wishes } from '../schema.js'

export const ORIENTATION_SIDES = ['garden', 'sun', 'street'] as const
export type OrientationSide = (typeof ORIENTATION_SIDES)[number]

/** Soft adjacency preference between two room kinds. */
export interface RoomAdjacencyPrior {
  pair: [KindName, KindName]
  /** Positive (-100..100): prefer sharing a wall (`near`); negative: prefer staying apart (`away`). */
  weight: number
}

/** Soft daylight or orientation preference for one room kind. */
export interface RoomLightPrior {
  kind: KindName
  side: OrientationSide
  /** Positive (-100..100): prefer facing `side`; negative: prefer avoiding `side`. */
  weight: number
}

/** Plain serializable floor-plan priors compiled from a household brief, or edited by hand. */
export interface PlanPriors {
  /** Soft room-kind adjacency preferences (positive = touch, negative = apart). */
  adjacency?: RoomAdjacencyPrior[]
  /** Soft orientation preferences (garden, sun, street) by room kind. */
  orientation?: RoomLightPrior[]
  /** Soft size emphasis multiplier by room kind (> 1 generous, < 1 compact, e.g. 0.75..1.25). */
  sizeEmphasis?: Partial<Record<KindName, number>>
}

export interface PlanWishes extends Wishes {
  seed?: number
  people?: number
  /** Square metres to live on, over all storeys. */
  area?: number
  /** Instead of area, across the street front and back from it, between wall centres. */
  size?: P2
  storeys?: number
  shape?: 'compact' | 'long' | 'L' | 'courtyard'
  type?: 'hall' | 'corridor' | 'open' | 'shotgun' | 'flat'
  street?: Side
  garden?: Side
  sun?: Side
  /** In square metres, by room id. A number aims within ten percent. */
  sizes?: Record<string, number | [number, number]>
  /** Pairs of room ids that should share a wall, or should be apart. */
  near?: [string, string][]
  away?: [string, string][]
  /** Compiled soft adjacency, daylight/orientation, and size-emphasis priors (from `compilePlanPriors`). */
  priors?: PlanPriors
}

export interface Need {
  id: string
  purpose: Purpose
  low: number
  high: number
  target: number
  wide: number
  sleeps: boolean
  day: boolean
  wet: boolean
}

export interface Brief {
  wishes: PlanWishes
  levels: Need[][]
  area: number
  /** From the front, going round the house counterclockwise. */
  garden: number
  sun: number
  kitchen?: number
  turn: number
  seed: number
}

export const compass: Side[] = ['south', 'east', 'north', 'west']
const purposes = [LIVING, KITCHEN, DINING, STUDY, SITTING, CHILDREN, GUEST, STORE]
const kinds = purposes.map((one) => one.id)
export const positions = ['front', 'right', 'back', 'left']
const standardPurposes: Partial<Record<KindName, Purpose>> = {
  living: LIVING,
  kitchen: KITCHEN,
  dining: DINING,
  study: STUDY,
  bedroom: BEDROOM,
  children: CHILDREN,
  bath: BATH,
  storeroom: STORE,
  guestroom: GUEST,
  sitting: SITTING,
}
export const purposeFor = (kind: KindName): Purpose => standardPurposes[kind] ?? purposeOf(kind)
/** One lives or sleeps there, so it needs a window to the outside. */
export function needsLight(id: string): boolean {
  const kind = kindOf(id)
  return kind !== undefined && KINDS[kind].part !== undefined
}
const shapes = ['compact', 'long', 'L', 'courtyard']
const types = ['hall', 'corridor', 'open', 'shotgun', 'flat']
const fields = [
  'seed',
  'people',
  'area',
  'size',
  'storeys',
  'shape',
  'type',
  'street',
  'garden',
  'sun',
  'sizes',
  'near',
  'away',
  'bedrooms',
  'baths',
  'rooms',
  'kitchen',
  'priors',
]

export class CannotPlan extends Error {
  constructor(
    readonly field: string,
    why: string,
  ) {
    super(field + ': ' + why)
  }
}

export function checkWishes(w: PlanWishes) {
  if (typeof w !== 'object' || w === null || Array.isArray(w))
    throw new CannotPlan('wishes', 'give fields such as { area: 90 }')
  for (const key of Object.keys(w))
    if (!fields.includes(key)) throw new CannotPlan(key, 'choose from ' + fields.join(', '))
  for (const [key, min, max] of [
    ['seed', 0, Number.MAX_SAFE_INTEGER],
    ['people', 1, 13],
    ['bedrooms', 0, 12],
    ['baths', 0, 6],
    ['storeys', 1, 3],
  ] as const) {
    const n = w[key]
    if (n !== undefined && !(Number.isSafeInteger(n) && n >= min && n <= max))
      throw new CannotPlan(key, `give a whole number from ${min} to ${max}`)
  }
  for (const [key, list] of [
    ['type', types],
    ['shape', shapes],
    ['street', compass],
    ['sun', compass],
    ['garden', compass],
    ['kitchen', positions],
  ] as const)
    if (w[key] !== undefined && !(list as readonly string[]).includes(w[key]!))
      throw new CannotPlan(key, 'choose ' + list.join(', '))
  if (w.area !== undefined && !(Number.isFinite(w.area) && w.area > 0 && w.area <= 600))
    throw new CannotPlan('area', 'give square metres up to 600')
  if (w.size !== undefined) {
    if (w.area !== undefined) throw new CannotPlan('size', 'give either area or size')
    if (
      !Array.isArray(w.size) ||
      w.size.length !== 2 ||
      !Array.from(w.size).every((n) => Number.isFinite(n) && n >= 3.5 && n <= 32)
    )
      throw new CannotPlan('size', 'give [width, depth] in metres, each 3.5 to 32')
  }
  if (
    w.rooms !== undefined &&
    (!Array.isArray(w.rooms) ||
      w.rooms.length > kinds.length ||
      !Array.from(w.rooms).every((k) => kinds.includes(k)) ||
      new Set(w.rooms).size !== w.rooms.length)
  )
    throw new CannotPlan('rooms', 'give a list of ' + kinds.join(', ') + ', each once')
  if (w.sizes !== undefined && !isRecord(w.sizes))
    throw new CannotPlan('sizes', 'give square metres by room id, such as { study: 12 }')
  if ((w.type === 'flat' || w.type === 'shotgun') && (w.storeys ?? 1) > 1)
    throw new CannotPlan('storeys', `a ${w.type} plan has one storey, leave out type for more`)
  if (w.type === 'shotgun' && w.shape && w.shape !== 'long')
    throw new CannotPlan('shape', 'a shotgun row is long, leave out shape')
  if (w.priors !== undefined) checkPriors(w.priors)
}

function checkPriors(priors: PlanPriors) {
  if (!isRecord(priors))
    throw new CannotPlan('priors', 'give compiled plan priors with adjacency, orientation, or sizeEmphasis')
  if (priors.adjacency !== undefined) {
    if (!Array.isArray(priors.adjacency) || priors.adjacency.length > 64)
      throw new CannotPlan('priors', 'priors.adjacency must list up to 64 room-kind pairs')
    for (const item of priors.adjacency) {
      if (
        !isRecord(item) ||
        !Array.isArray(item.pair) ||
        item.pair.length !== 2 ||
        !Object.hasOwn(KINDS, item.pair[0] as string) ||
        !Object.hasOwn(KINDS, item.pair[1] as string) ||
        typeof item.weight !== 'number' ||
        !Number.isFinite(item.weight) ||
        item.weight < -100 ||
        item.weight > 100
      )
        throw new CannotPlan(
          'priors',
          'each priors.adjacency entry needs { pair: [kindA, kindB], weight } with weight in -100..100',
        )
    }
  }
  if (priors.orientation !== undefined) {
    if (!Array.isArray(priors.orientation) || priors.orientation.length > 64)
      throw new CannotPlan('priors', 'priors.orientation must list up to 64 orientation entries')
    for (const item of priors.orientation) {
      if (
        !isRecord(item) ||
        !Object.hasOwn(KINDS, item.kind as string) ||
        !(ORIENTATION_SIDES as readonly string[]).includes(item.side as string) ||
        typeof item.weight !== 'number' ||
        !Number.isFinite(item.weight) ||
        item.weight < -100 ||
        item.weight > 100
      )
        throw new CannotPlan(
          'priors',
          'each priors.orientation entry needs { kind, side, weight } with weight in -100..100',
        )
    }
  }
  if (priors.sizeEmphasis !== undefined) {
    if (!isRecord(priors.sizeEmphasis))
      throw new CannotPlan('priors', 'priors.sizeEmphasis must map room kinds to multipliers in 0.5..2')
    for (const [kind, factor] of Object.entries(priors.sizeEmphasis)) {
      if (
        !Object.hasOwn(KINDS, kind) ||
        typeof factor !== 'number' ||
        !Number.isFinite(factor) ||
        factor < 0.5 ||
        factor > 2
      )
        throw new CannotPlan(
          'priors',
          `priors.sizeEmphasis.${kind} must be a known room kind with multiplier in 0.5..2`,
        )
    }
  }
}

export function need(purpose: Purpose, id: string, size?: number | P2): Need {
  const sleeps = SLEEPING.includes(purpose.id)
  const day = [KITCHEN, LIVING, DINING, SITTING].includes(purpose)
  const { least, usual, wide } = KINDS[purpose.id as KindName]
  const range: P2 | undefined = typeof size === 'number' ? [size * 0.9, size * 1.1] : size
  const [low, high]: P2 = Array.isArray(range) ? range : [least, usual * 1.6]
  if (
    (range !== undefined && (!Array.isArray(range) || range.length !== 2)) ||
    !Number.isFinite(low) ||
    !Number.isFinite(high) ||
    low <= 0 ||
    high < low ||
    high > 660
  )
    throw new CannotPlan('sizes', `${id} needs square metres or [minimum, maximum] in that order`)
  return {
    id,
    purpose,
    low,
    high,
    target: size === undefined ? usual : (low + high) / 2,
    wide,
    sleeps,
    day,
    wet: purpose === KITCHEN || purpose === BATH,
  }
}

const sum = (list: Need[]) => list.reduce((s, n) => s + n.target, 0)

export function briefOf(w: PlanWishes): Brief {
  checkWishes(w)
  const { rooms = [], sizes = {}, storeys = 1, seed = 1 } = w
  const turn = compass.indexOf(w.street ?? 'south')
  const relative = (side: Side) => (compass.indexOf(side) - turn + 4) % 4
  const garden = w.garden ? relative(w.garden) : 2
  const sun = relative(w.sun ?? 'south')
  const kitchen = w.kitchen && positions.indexOf(w.kitchen)
  const space = w.area ?? (w.size && w.size[0] * w.size[1] * 0.88 * storeys)
  const list = purposes.filter((p) => p === LIVING || p === KITCHEN || rooms.some((k) => k === p.id))
  const sleeping = list.filter((p) => SLEEPING.includes(p.id)).length
  const usual = space ? Math.min(6, Math.max(1, Math.floor((space - 25) / 30))) : storeys
  const bedrooms = w.bedrooms ?? Math.max(sleeping, w.people ? Math.max(1, w.people - 1) : usual)
  if (bedrooms < sleeping)
    throw new CannotPlan('bedrooms', `children and guestroom already count as ${sleeping}, ask for at least that many`)
  for (let i = sleeping; i < bedrooms; i++) list.push(i === sleeping ? BEDROOM : CHILDREN)
  const baths = w.baths ?? Math.max(storeys, Math.ceil(bedrooms / 3))
  for (let i = 0; i < baths; i++) list.push(BATH)
  const needs: Need[] = []
  function add(p: Purpose) {
    const n = needs.filter((one) => one.purpose === p).length + 1
    const id = p.id + (n > 1 ? '-' + n : '')
    needs.push(need(p, id, sizes[id]))
  }
  list.forEach(add)
  const hall = storeys === 1 ? 6 : 9 * storeys
  for (const extra of [DINING, STUDY, SITTING, STORE]) {
    const spare = (space ?? 0) - sum(needs) - hall
    const few = storeys > 1 && needs.length < 4 * storeys && (space === undefined || spare >= 7)
    if (
      !list.includes(extra) &&
      (spare >= 16 ||
        few ||
        (storeys > 1 && needs.length < 3 * storeys) ||
        (w.shape === 'courtyard' && needs.length < 6 * storeys))
    )
      add(extra)
  }
  const ids = needs.map((n) => n.id)
  checkNames(w, ids)
  const area = space ?? Math.max(sum(needs) + hall, storeys * (w.shape === 'courtyard' ? 110 : storeys > 1 ? 64 : 40))
  const least = needs.reduce((s, n) => s + n.low, storeys === 1 ? 3 : storeys * 6)
  if (area < least * 0.98)
    throw new CannotPlan(
      w.size ? 'size' : 'area',
      `${ids.join(', ')} and circulation need about ${Math.ceil(least)} m², allow more space or fewer rooms`,
    )

  const levels = levelsOf(needs, storeys, area, w.near ?? [])
  return { wishes: w, seed, levels, turn, garden, sun, kitchen, area }
}

/** Start with living and cooking downstairs, the first bathroom upstairs. Balance the rest by square metres. */
function levelsOf(needs: Need[], storeys: number, area: number, near: [string, string][]) {
  const levels = Array.from({ length: storeys }, (): Need[] => [])
  const upstairs = storeys > 1 ? levels.slice(1) : levels

  const lightest = (all: Need[][]) => all.reduce((a, b) => (sum(a) <= sum(b) ? a : b))
  for (const one of needs.filter((n) => [LIVING, KITCHEN, DINING].includes(n.purpose))) levels[0]!.push(one)
  for (const [i, one] of needs.filter((n) => n.purpose === BATH).entries()) levels[(i + 1) % storeys]!.push(one)
  for (const one of needs.filter((n) => n.sleeps)) {
    const up = lightest(upstairs)
    const chosen =
      sum(up) + one.target > (area / storeys) * 1.04 && sum(levels[0]!) + one.target < sum(up) ? levels[0]! : up
    chosen.push(one)
  }
  const neighbours = (one: Need) => near.flatMap(([a, b]) => (one.id === a ? [b] : one.id === b ? [a] : []))
  for (const one of needs)
    if (!levels.some((l) => l.includes(one))) {
      const ids = neighbours(one)
      const close = levels.find((l) => l.some((n) => ids.includes(n.id)))
      const floor = close ?? lightest(levels)
      floor.push(one)
    }
  together(levels, near, (area / storeys) * 1.04)
  return levels
}

/**
 * Rooms that want a common wall have to be on one storey first: move one of them, or let it change places with another.
 * Living, cooking and dining stay downstairs, and a storey keeps its bath.
 */
function together(levels: Need[][], near: [string, string][], most: number) {
  const stays = (n: Need) => [LIVING, KITCHEN, DINING].includes(n.purpose)
  const levelOf = (all: Need[][], id: string) => all.findIndex((l) => l.some((n) => n.id === id))
  const apart = (all: Need[][]) => near.filter(([a, b]) => levelOf(all, a) !== levelOf(all, b))
  const baths = (all: Need[][]) => all.filter((l) => l.some((n) => n.purpose === BATH)).length
  const fullest = (all: Need[][]) => Math.max(...all.map(sum))
  // Each round leaves fewer pairs apart, so there are no more rounds than pairs.
  for (let left = apart(levels); left.length; left = apart(levels)) {
    const limit = Math.max(most, fullest(levels))
    const trials = left.flatMap(([a, b]) =>
      [
        [a, b],
        [b, a],
      ].flatMap(([id, other]) => {
        const from = levelOf(levels, id!)
        const to = levelOf(levels, other!)
        const one = levels[from]!.find((n) => n.id === id)!
        if (stays(one)) return []
        const back = [undefined, ...levels[to]!.filter((n) => !stays(n) && n.id !== other)]
        return back.map((two) =>
          levels.map((l, i) => {
            if (i === from) return [...l.filter((n) => n !== one), ...(two ? [two] : [])]
            return i === to ? [...l.filter((n) => n !== two), one] : l
          }),
        )
      }),
    )
    const [best] = trials
      .filter((all) => all.every((l) => l.length) && baths(all) >= baths(levels) && fullest(all) <= limit)
      .map((all) => ({ all, apart: apart(all).length, full: fullest(all) }))
      .sort((a, b) => a.apart - b.apart || a.full - b.full)
    if (!best || best.apart >= left.length) return
    levels.splice(0, levels.length, ...best.all)
  }
}

export function checkNames(w: PlanWishes, ids: string[]) {
  const known = (id: string, key: string) => {
    if (typeof id !== 'string' || !ids.includes(id))
      throw new CannotPlan(key, `no "${id}" here, include it in the wishes or use ${ids.join(', ')}`)
  }
  for (const id of Object.keys(w.sizes ?? {})) known(id, 'sizes')
  for (const key of ['near', 'away'] as const) {
    const pairs = w[key]
    if (pairs === undefined) continue
    if (!Array.isArray(pairs) || pairs.length > 32) throw new CannotPlan(key, 'give up to 32 pairs of room ids')
    for (const pair of pairs) {
      if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1])
        throw new CannotPlan(key, 'give pairs such as [["kitchen","living"]]')
      known(pair[0], key)
      known(pair[1], key)
    }
  }
}
