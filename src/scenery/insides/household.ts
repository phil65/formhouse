/**
 * Who lives in a house, as far as its rooms tell: how one eats, how many sleep there, and what else there is room for. The dice
 * choose among what suits a home of that size, wishes come first.
 */
import { chance, pick } from '../dice.js'
import { type KindName, KINDS, SLEEPING } from '../homes/kinds.js'
import type { Wishes } from '../schema.js'
import { MUST, type Want } from './fill.js'

/** What a home has, storey by storey from the one with the front door. */
export interface Space {
  /** Square metres of a storey, without what its hall takes. */
  size: number
  /** So many rooms there are already, which are no part of the size. */
  fixed: readonly number[]
}

/** What it costs to go without: one that somebody wishes for, and those that a household would like. A room every home has is `MUST`. */
const WISHED = 140
const CHILD = 14
/** Square metres of a home so small that one may sleep in its living room, and what it costs to have no other place. */
const ONE_ROOM = 30
const SOFA = 30
const TABLE = 12
const SECOND_BATH = 8
const LIKED = 5
const SPARE = 0.4
/** What a small room costs that nobody has asked for: better one large room more than three closets. */
const CLOSET = 4.5
/** So many rooms of a storey are looked at. */
const MOST = 9

/** How one cooks and eats: how large the kitchen is, and whether there is a room for the table. */
const TABLES = {
  /** In a large kitchen. */
  kitchen: { home: 55, often: 5, kitchen: [18, 30], living: 1 },
  /** In a room of its own. */
  dining: { home: 88, often: 4, kitchen: [12, 20], living: 1 },
  /** In the living room, the kitchen is small. */
  living: { home: 0, often: 3, kitchen: [10, 16], living: 1.2 },
} as const
type Table = keyof typeof TABLES

function tableOf(size: number, wishes: Wishes, seed: string): Table {
  if (wishes.rooms?.includes('dining')) return 'dining'
  const all = (Object.keys(TABLES) as Table[]).filter((one) => size >= TABLES[one].home)
  return pick(
    all.flatMap((one) => Array.from({ length: TABLES[one].often }, () => one)),
    seed,
    'table',
  )
}

/** Rooms to sleep in that are usual for so many square metres. */
const BEDROOMS: readonly [size: number, ...counts: number[]][] = [
  [52, 1],
  [80, 1, 2, 2],
  [112, 2, 2, 3],
  [150, 2, 3, 3, 4],
  [210, 3, 4, 4],
  [Infinity, 4, 4, 5],
]

/** Square metres of a storey with a bedroom that has room for a bath as well. */
const FOR_BATH = 24

/** Whoever has more room than that has one more of these. */
const MORE: readonly KindName[] = ['sitting', 'library', 'study', 'guestroom', 'workshop']

class Household {
  readonly lists: Want[][]
  readonly #total: number
  readonly #left: number[]
  constructor(
    readonly storeys: readonly Space[],
    readonly wishes: Wishes,
    readonly seed: string,
  ) {
    this.lists = storeys.map(() => [])
    this.#left = storeys.map(({ size, fixed }) => size + fixed.reduce((a, b) => a + b, 0))
    this.#total = Math.max(
      0,
      this.#left.reduce((a, b) => a + b, 0),
    )
  }
  get total(): number {
    return this.#total
  }
  has(kind: KindName): boolean {
    return this.lists.some((list) => list.some((one) => one.kind === kind))
  }
  left(at: number): number {
    return this.#left[at]!
  }
  /** Whether nothing but the wishes decides how many of them there are. */
  isSaid(kind: KindName): boolean {
    if (kind === 'bath') return this.wishes.baths !== undefined
    return SLEEPING.includes(kind) && this.wishes.bedrooms !== undefined
  }

  put(kind: KindName, at: number, miss: number, more: Partial<Want> = {}): void {
    const { usual, most } = KINDS[kind]
    const want: Want = { kind, usual, most, miss, ...more }
    this.lists[at]!.push(want)
    this.#left[at]! -= want.usual * 1.06
  }
  /** The emptiest storey from this one on up. */
  emptiest(from: number): number {
    let at = Math.min(from, this.lists.length - 1)
    for (let i = at; i < this.lists.length; i++) if (this.#left[i]! > this.#left[at]! + 0.5) at = i
    return at
  }
}

/**
 * The rooms each storey is to have, the most needed first. Some are only there for what is left over: `fill.ts` takes them where they
 * go in well. `isLivingUp`: one lives over the kitchen, as in narrow houses.
 */
export function wantsOf(storeys: readonly Space[], wishes: Wishes, seed: string, isLivingUp = false): Want[][] {
  const home = new Household(storeys, wishes, seed)
  const { total } = home
  const [low, up] = [0, storeys.length > 1 ? (isLivingUp && storeys.length > 2 ? 2 : 1) : 0]
  const has = (name: string, often: number) => chance(seed, 'has', name) < often / 10
  /** Rooms are a little larger in a large home. */
  const ease = Math.min(1.35, Math.max(0.8, Math.sqrt(total / 115)))

  const table = tableOf(total, wishes, seed)
  const { kitchen, living } = TABLES[table]
  const usual = Math.max(KINDS.living.least + 2, KINDS.living.usual * ease * living)
  home.put('living', isLivingUp ? Math.min(1, up) : low, MUST * 2, {
    usual,
    most: Math.max(KINDS.living.most, usual * 1.4),
  })
  home.put('kitchen', low, MUST * 2, { usual: Math.max(8, kitchen[0] * ease), most: kitchen[1] * ease })
  if (table === 'dining') home.put('dining', low, wishes.rooms?.includes('dining') ? WISHED : TABLE)

  // Who sleeps there.
  const named = (wishes.rooms ?? []).filter((id) => SLEEPING.includes(id)) as KindName[]
  const counts = BEDROOMS.find(([size]) => total < size)!.slice(1)
  const bedrooms = wishes.bedrooms ?? Math.max(named.length, pick(counts, seed, 'bedrooms'))
  const sleeping = [...named]
  if (sleeping.length < bedrooms) sleeping.unshift('bedroom')
  const isWithGuest = has('guest', KINDS.guestroom.often!) && total > KINDS.guestroom.home!
  while (sleeping.length < bedrooms) {
    const isGuest = !sleeping.includes('guestroom') && sleeping.length > 1 && (isWithGuest || sleeping.length > 3)
    const children = sleeping.filter((one) => one === 'children').length
    sleeping.push(isGuest ? 'guestroom' : children < 3 ? 'children' : 'bedroom')
  }
  // Baths where one sleeps, so that is known first.
  const baths = wishes.baths ?? (total > 125 && has('second bath', 6) ? 2 : 1)
  for (let i = 0; i < baths; i++) {
    let at = up ? up + (i % (storeys.length - up)) : 0
    // Under a small upper storey it lies beside the kitchen.
    if (!i && home.left(at) < FOR_BATH && home.left(low) > KINDS.bath.usual) at = low
    const isOwn = i === 1 && at === up && has('own bath', 6)
    const miss = (i ? 0 : MUST * 1.5) + (wishes.baths !== undefined ? WISHED : i ? SECOND_BATH : 0)
    home.put('bath', at, miss, isOwn ? { isOwn } : {})
  }
  for (const [i, kind] of sleeping.entries()) {
    const isLow = kind === 'guestroom' && has('guest below', 5)
    let at = isLow ? low : home.emptiest(up)
    // Not upstairs at any price.
    if (home.left(at) < KINDS[kind].least * 0.8 && home.left(low) > home.left(at)) at = low
    const isNeeded = wishes.bedrooms !== undefined || named.includes(kind)
    const size = kind === 'bedroom' ? { usual: KINDS.bedroom.usual * Math.min(1.2, ease) } : {}
    const least = i ? 0 : total < ONE_ROOM ? SOFA : MUST
    home.put(kind, at, least + (isNeeded ? WISHED : i ? CHILD : 0), size)
  }
  for (const id of wishes.rooms ?? [])
    if (!home.has(id)) home.put(id, id === 'storeroom' ? low : home.emptiest(low), WISHED)

  // What else people have, one after the other, as long as there is room for it.
  const others = (Object.keys(KINDS) as KindName[])
    .filter((kind) => KINDS[kind].often && total >= KINDS[kind].home! && !home.isSaid(kind) && !home.has(kind))
    .map((kind) => ({ kind, at: chance(seed, 'other', kind) / KINDS[kind].often! }))
    .toSorted((a, b) => a.at - b.at)
  for (const { kind } of others) {
    const { where, least, usual: size } = KINDS[kind]
    const from = where === 'high' ? up : low
    const at = where === 'low' ? low : kind === 'study' && has('study at the door', 5) ? low : home.emptiest(from)
    if (home.left(at) < Math.max(least, size * 0.6)) continue
    const closets = home.lists[at]!.filter((one) => !KINDS[one.kind].part && one.kind !== 'bath').length
    home.put(kind, at, LIKED, KINDS[kind].part ? {} : { price: closets * 1.5 })
  }
  for (const [at, list] of home.lists.entries()) {
    for (let i = 0; home.left(at) > 9 && list.length < MOST && i < 2 * MORE.length; i++) {
      const start = Math.floor(chance(seed, 'more', at) * MORE.length)
      const kind = MORE[(start + i) % MORE.length]!
      if (home.isSaid(kind) || list.some((one) => one.kind === kind) || (at && KINDS[kind].where === 'low')) continue
      home.put(kind, at, SPARE)
    }
    // Small ones, for a corner that is left.
    for (const kind of at ? (['storeroom', 'dressing'] as const) : (['storeroom', 'pantry', 'utility'] as const))
      if (list.length < MOST && !list.some((one) => one.kind === kind))
        home.put(kind, at, 0, { price: home.has(kind) ? CLOSET * 2 : CLOSET })
  }
  if (home.lists.flat().filter(({ kind }) => SLEEPING.includes(kind)).length > 1)
    for (const one of home.lists.flat()) if (one.kind === 'bath' && !one.isOwn) one.isForAll = true
  // What is needed stays, however much that is.
  return home.lists.map((list) =>
    list.toSorted((a, b) => b.miss - a.miss).filter((one, i) => i < MOST || one.miss >= WISHED),
  )
}
