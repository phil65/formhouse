/** What the rooms are for, after what somebody wishes: as few as possible change what they are by themselves. */
import { pick } from '../dice.js'
import type { Wishes } from '../schema.js'
import { LITTLE, MOST_BATH } from './layout.js'
import {
  BATH,
  BEDROOM,
  CHILDREN,
  DINING,
  type Given,
  GUEST,
  KITCHEN,
  LIVING,
  type Purpose,
  SITTING,
  sizeOf,
  STORE,
  STUDY,
} from './purpose.js'
import { liesAt, SIDES, SLEEPING } from './wishes.js'

/** A room that is for something. */
type Used = Given & { purpose: Purpose }

const OF: Record<NonNullable<Wishes['rooms']>[number], Purpose> = {
  living: LIVING,
  kitchen: KITCHEN,
  dining: DINING,
  study: STUDY,
  sitting: SITTING,
  children: CHILDREN,
  guestroom: GUEST,
  storeroom: STORE,
}
/** What a house can do without, first of all. */
const GIVES_WAY = ['storeroom', 'sitting', 'study', 'guestroom', 'children', 'dining', 'bedroom', 'bath']
/** In square metres; what is wished may be larger than what one would do by oneself. */
const LARGEST_BATH = 26
/** A house with fewer rooms needs them for something else than a bath. */
const FOR_BATH = 4

const isSleeping = ({ purpose }: Used) => SLEEPING.includes(purpose.id)

class Settling {
  readonly #all: Used[]
  constructor(
    given: readonly Given[],
    readonly seed: string,
    readonly wishes: Wishes,
  ) {
    this.#all = given.filter((one): one is Used => one.one.kind === 'room' && !!one.purpose)
  }

  of(id: string): Used[] {
    return this.#all.filter(({ purpose }) => purpose.id === id)
  }
  get sleeping(): Used[] {
    return this.#all.filter(isSleeping)
  }

  /** Whether the house needs it as it is. */
  #isNeeded(used: Used, next: Purpose): boolean {
    const { id } = used.purpose
    const { bedrooms, baths = 1, rooms = [] } = this.wishes
    const isLast = this.of(id).length < 2
    if (id === 'living' || id === 'kitchen') return true
    if (isLast && (rooms as string[]).includes(id)) return true
    if (id === 'bath') return this.of(id).length <= baths
    if (!isSleeping(used)) return false
    // Where the parents sleep, unless the rooms that are wished by name are all there are to be.
    const byName = rooms.filter((one) => SLEEPING.includes(one)).length
    if (isLast && id === 'bedroom' && (bedrooms ?? Infinity) > byName) return true
    return !SLEEPING.includes(next.id) && this.sleeping.length <= (bedrooms ?? 1)
  }

  /** How much is lost when this room becomes that. */
  #costOf(used: Used, next: Purpose): number {
    const { one, purpose } = used
    const size = sizeOf(one)
    const gives = GIVES_WAY.indexOf(purpose.id)
    const beside = this.#all.filter((other) => other.one.level === one.level)
    const hasUpper = this.#all.some(({ one: other }) => other.level > 0)
    const isDown = hasUpper && one.level === 0 ? 1 : 0
    if (next === BATH) return gives + size / 3 + isDown * 3 + (beside.some((other) => other.purpose === BATH) ? 5 : 0)
    if (next === STORE) return gives + size / 3
    if (SLEEPING.includes(next.id)) return (isSleeping(used) ? 0 : gives) + isDown * 4
    return gives + (next === DINING ? (1 - isDown) * 4 : 0) - (next === STUDY ? 0 : size / 10)
  }

  /** Makes the room that suits best to that; `false`: none can be spared. */
  make(next: Purpose, from: readonly Used[] = this.#all, most = LARGEST_BATH): boolean {
    const fits = (used: Used) => {
      const size = sizeOf(used.one)
      return next === STORE || (next === BATH ? size <= most : size >= LITTLE)
    }
    const [best] = from
      .filter((used) => used.purpose.id !== next.id && fits(used) && !this.#isNeeded(used, next))
      .map((used) => ({ used, cost: this.#costOf(used, next) }))
      .toSorted((a, b) => a.cost - b.cost)
    if (best) best.used.purpose = next
    return !!best
  }

  /** Another room to sleep in. */
  sleepIn(): boolean {
    const awake = this.#all.filter((one) => !isSleeping(one))
    if (!this.of('bedroom').length) return this.make(BEDROOM, awake)
    const guests = this.of('guestroom').length ? [] : [GUEST]
    const others = [...[CHILDREN, CHILDREN].slice(this.of('children').length), ...guests]
    return this.make(others.length ? pick(others, this.seed, 'sleeping', this.sleeping.length) : BEDROOM, awake)
  }

  /** One that is too much becomes something the house has least of: first on the ground, then from the top. */
  spare(some: readonly Used[]): boolean {
    const [last] = some
      .filter((used) => !this.#isNeeded(used, STORE))
      .toSorted(
        (a, b) =>
          (a.one.level && b.one.level ? b.one.level - a.one.level : a.one.level - b.one.level) ||
          GIVES_WAY.indexOf(a.purpose.id) - GIVES_WAY.indexOf(b.purpose.id) ||
          sizeOf(a.one) - sizeOf(b.one),
      )
    if (!last) return false
    const others = sizeOf(last.one) < LITTLE ? [STORE] : [STUDY, SITTING, STORE]
    last.purpose = others.toSorted((a, b) => this.of(a.id).length - this.of(b.id).length)[0]!
    return true
  }

  /** Puts the kitchen on that side: it changes places with what is there. `false`: it lies elsewhere. */
  kitchenAt(side: NonNullable<Wishes['kitchen']>): boolean {
    const [kitchen] = this.of('kitchen')
    if (!kitchen) return false
    const { floor } = kitchen.one
    const isThere = ({ one }: Used) => one.floor === floor && liesAt(floor, one.room, SIDES[side])
    if (isThere(kitchen)) return true
    const size = sizeOf(kitchen.one)
    const [best] = this.#all
      .filter((used) => isThere(used) && sizeOf(used.one) >= LITTLE && (used.purpose !== BATH || size <= MOST_BATH))
      .toSorted((a, b) => {
        // The living room stays the larger one of both, if it can.
        const cost = ({ purpose, one }: Used) => (purpose === LIVING ? 20 : 0) + Math.abs(sizeOf(one) - size)
        return cost(a) - cost(b)
      })
    if (best) [best.purpose, kitchen.purpose] = [kitchen.purpose, best.purpose]
    return !!best
  }
}

/** All rooms of a house with what they are for. `units`: those one gets to from one front door each. */
export function settled(units: readonly Given[][], seed: string, wishes: Wishes): Given[] {
  const { bedrooms, baths, rooms = [], kitchen } = wishes
  const all = units.flat()
  const house = new Settling(all, seed, wishes)
  const most = all.length
  for (const id of rooms) if (!house.of(id).length) house.make(OF[id])
  if (bedrooms !== undefined) {
    for (let i = 0; i < most && house.sleeping.length < bedrooms; i++) if (!house.sleepIn()) break
    for (let i = 0; i < most && house.sleeping.length > bedrooms; i++) if (!house.spare(house.sleeping)) break
  }
  if (baths !== undefined) {
    for (let i = 0; i < most && house.of('bath').length < baths; i++) if (!house.make(BATH)) break
    for (let i = 0; i < most && house.of('bath').length > baths; i++) if (!house.spare(house.of('bath'))) break
  } else
    for (const unit of units) {
      const own = new Settling(unit, seed, wishes)
      if (unit.filter(({ one }) => one.kind === 'room').length >= FOR_BATH && !own.of('bath').length)
        own.make(BATH, undefined, MOST_BATH)
    }
  // Each part of a house with doors of its own keeps its own kitchen; one of them on that side is enough.
  if (kitchen !== undefined)
    units.toSorted((a, b) => b.length - a.length).some((unit) => new Settling(unit, seed, wishes).kitchenAt(kitchen))
  return all
}
