/** What each room of a house is for: by its size, its storey, and the dice of the house. */
import { entries } from '../../house/find.js'
import { area } from '../../house/plan.js'
import type { Floor, House, Room } from '../../house/schema.js'
import { chance, pick } from '../dice.js'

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

export interface Inner {
  floor: Floor
  room: Room
  /** `attic`: under the roof, only reached. */
  kind: 'hall' | 'room' | 'attic'
  /** From the ground up, 0 with the door. */
  level: number
  /** One comes to this storey here. */
  isFirst?: true
}

interface Purpose {
  id: string
  name: string
  from?: string
}
const LIVING: Purpose = { id: 'living', name: 'Living room', from: 'living' }
const KITCHEN: Purpose = { id: 'kitchen', name: 'Kitchen', from: 'kitchen' }
const DINING: Purpose = { id: 'dining', name: 'Dining room', from: 'dining' }
const STUDY: Purpose = { id: 'study', name: 'Study', from: 'study' }
const BEDROOM: Purpose = { id: 'bedroom', name: 'Bedroom', from: 'bedroom' }
const CHILDREN: Purpose = { id: 'children', name: "Children's room", from: 'children' }
const BATH: Purpose = { id: 'bath', name: 'Bathroom', from: 'bath' }
const STORE: Purpose = { id: 'storeroom', name: 'Storeroom' }
const HALL: Purpose = { id: 'hall', name: 'Hall' }
const LANDING: Purpose = { id: 'landing', name: 'Landing' }

const GUEST: Purpose = { id: 'guestroom', name: 'Guest room', from: 'bedroom' }
const SITTING: Purpose = { id: 'sitting', name: 'Sitting room', from: 'living' }

/** Square metres, walls included: less is no room to live in, and more is too much for a bath. */
const LITTLE = 7.5
const MOST_BATH = 18
const COLORS = ['earth', 'sea', 'berry', 'forest', 'plain']

const sizeOf = ({ room }: Inner) => Math.abs(area(room.outline))

/** What else a household may want, each once; what it has is taken out. */
class Wishes {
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
function purposesOf(rooms: Inner[], level: number, isLast: boolean, hasBath: boolean, wishes: Wishes): Purpose[] {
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
    return first[i] ?? wishes.next(({ id }) => level > 0 || id === 'study' || id === 'guestroom', level, i)
  })
}

/** Gives the rooms their names, what furnishes them, and dice of their own. */
export function purposes(inner: Inner[], seed: string, names: Names): void {
  const colors = pick(COLORS, seed, 'colors')
  const top = Math.max(...inner.map(({ level }) => level))
  let hasBath = false
  const wishes = new Wishes(seed)
  const give = ({ room }: Inner, { id, name, from }: Purpose) => {
    room.id = names.take(id)
    room.name = name
    if (from === undefined) return
    room.from ??= from
    room.seed ??= `${seed}/${room.id}`
    // One household, but not every room in the same.
    if (room.from === from && chance(seed, room.id, 'colors') < 0.7) room.options ??= { colors }
  }
  for (let level = 0; level <= top; level++) {
    const all = inner.filter((one) => one.level === level)
    for (const one of all) {
      // So small a room behind the front door is where one takes off one's shoes.
      if (one.isFirst && !level && one.kind === 'room' && sizeOf(one) < LITTLE)
        if (all.some((other) => other.kind === 'room' && sizeOf(other) >= LITTLE)) one.kind = 'hall'
      if (one.kind === 'attic') one.room.name = 'Attic'
      if (one.kind === 'hall') give(one, level ? LANDING : HALL)
    }
    const rooms = all
      .filter(({ kind }) => kind === 'room')
      // One comes into the house through the living room where that isn't the hall.
      .toSorted((a, b) => (level ? 0 : Number(!!b.isFirst) - Number(!!a.isFirst)) || sizeOf(b) - sizeOf(a))
    const isLast = !inner.some((one) => one.level > level && one.kind === 'room')
    const list = purposesOf(rooms, level, isLast, hasBath, wishes)
    if (list.includes(BATH) && level) hasBath = true
    for (const [i, one] of rooms.entries()) give(one, list[i]!)
  }
}
