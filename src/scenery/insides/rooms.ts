/** What each room of a house is for: by its size, its storey, and the dice of the house. */
import { entries } from '../../house/find.js'
import type { House } from '../../house/schema.js'
import { chance, pick } from '../dice.js'
import type { Wishes } from '../schema.js'
import { LITTLE, MOST_BATH } from './layout.js'
import {
  BATH,
  BEDROOM,
  CHILDREN,
  DINING,
  type Given,
  GUEST,
  HALL,
  type Inner,
  KITCHEN,
  LANDING,
  LIVING,
  type Purpose,
  SITTING,
  sizeOf,
  STORE,
  STUDY,
} from './purpose.js'
import { settled } from './settle.js'

/** Names that nothing in the house has yet. */
export class Names {
  readonly #taken: Set<string>
  constructor(house: House) {
    this.#taken = new Set(entries(house).map(({ id }) => id))
  }
  take(name: string): string {
    let id = name
    for (let i = 2; this.#taken.has(id); i++) id = `${name}-${i}`
    this.#taken.add(id)
    return id
  }
}

const COLORS = ['earth', 'sea', 'berry', 'forest', 'plain']

/** What else a household may want, each once; what it has is taken out. */
class Household {
  readonly #left: Purpose[]
  readonly #seed: string
  #more: Purpose | undefined
  constructor(seed: string) {
    this.#seed = seed
    this.#left = [CHILDREN, CHILDREN, GUEST, STUDY, SITTING]
  }
  next(which: (one: Purpose) => boolean, ...who: number[]): Purpose {
    const all = this.#left.filter(which)
    // A large house has more of what one can't have enough of.
    if (!all.length) return (this.#more = this.#more === STORE ? BEDROOM : STORE)
    const one = pick(all, this.#seed, ...who)
    this.#left.splice(this.#left.indexOf(one), 1)
    return one
  }
}

/** What each of these is, from the largest to the smallest; `isLast`: there are no rooms further up. */
function purposesOf(rooms: Inner[], level: number, isLast: boolean, hasBath: boolean, more: Household): Purpose[] {
  const large = rooms.filter((one) => sizeOf(one) >= LITTLE)
  const smallest = large.at(-1)!
  const first = level ? [BEDROOM] : isLast ? [LIVING, BEDROOM, KITCHEN] : [LIVING, KITCHEN, DINING]
  const isBath = isLast || level > 0
  const isTight =
    large.length === rooms.length &&
    large.length > (level ? 1 : 3) &&
    sizeOf(smallest) <= (large.length > 2 ? 22 : MOST_BATH)
  let has = hasBath
  return rooms.map((one, i) => {
    if (i >= large.length) {
      if (has && level) return STORE
      const purpose = i === large.length ? BATH : STORE
      has ||= purpose === BATH
      return purpose
    }
    if (isBath && !has && isTight && one === smallest) return BATH
    return first[i] ?? more.next(({ id }) => level > 0 || id === 'study' || id === 'guestroom', level, i)
  })
}

/** Square metres: a smaller room behind the front door is the kitchen, and one lives in the largest. */
const LEAST_LIVING = 12
function throughKitchen(rooms: Inner[], list: Purpose[]): void {
  const at = list.indexOf(KITCHEN)
  if (!rooms[0]?.isFirst || sizeOf(rooms[0]) >= LEAST_LIVING || at < 0) return
  const others = rooms.flatMap((one, i) => (i && list[i] !== BATH ? [{ i, size: sizeOf(one) }] : []))
  const { i: largest, size } = others.toSorted((a, b) => b.size - a.size)[0]!
  if (size < LEAST_LIVING) return
  list[at] = list[largest]!
  list[largest] = LIVING
  list[0] = KITCHEN
}

/** What the rooms are for that one gets to from one front door. */
function givenIn(inner: Inner[], seed: string): Given[] {
  const top = Math.max(...inner.map(({ level }) => level))
  let hasBath = false
  const more = new Household(seed)
  const given: Given[] = []
  for (let level = 0; level <= top; level++) {
    const all = inner.filter((one) => one.level === level)
    for (const one of all) {
      // So small a room behind the front door is where one takes off one's shoes.
      if (one.isFirst && !level && one.kind === 'room' && sizeOf(one) < LITTLE)
        if (all.some((other) => other.kind === 'room' && sizeOf(other) >= LITTLE)) one.kind = 'hall'
      if (one.kind !== 'room') given.push({ one, ...(one.kind === 'hall' && { purpose: level ? LANDING : HALL }) })
    }
    const rooms = all
      .filter(({ kind }) => kind === 'room')
      // One comes into the house through the living room where that isn't the hall.
      .toSorted((a, b) => (level ? 0 : Number(!!b.isFirst) - Number(!!a.isFirst)) || sizeOf(b) - sizeOf(a))
    const isLast = !inner.some((one) => one.level > level && one.kind === 'room')
    const list = purposesOf(rooms, level, isLast, hasBath, more)
    if (!level) throughKitchen(rooms, list)
    if (list.includes(BATH) && level) hasBath = true
    given.push(...rooms.map((one, i) => ({ one, purpose: list[i]! })))
  }
  return given
}

/**
 * Gives the rooms their names, what furnishes them, and dice of their own. `units`: those one gets to from one front door
 * each; what somebody wishes is for all of them together.
 */
export function purposes(units: readonly Inner[][], seed: string, names: Names, wishes: Wishes): void {
  const colors = pick(COLORS, seed, 'colors')
  const all = units.map((inner) => givenIn(inner, seed))
  for (const { one, purpose } of settled(all, seed, wishes)) {
    const { room } = one
    if (!purpose) {
      room.name = 'Attic'
      continue
    }
    const { id, name, from } = purpose
    room.id = names.take(id)
    room.name = name
    if (from === undefined) continue
    room.from ??= from
    room.seed ??= `${seed}/${room.id}`
    // One household, but not every room in the same.
    if (room.from === from && chance(seed, room.id, 'colors') < 0.7) room.options ??= { colors }
  }
}
