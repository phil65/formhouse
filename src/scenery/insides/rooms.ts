/** What the rooms of a house are called, what furnishes them, and with which dice. */
import { entries } from '../../house/find.js'
import { area } from '../../house/plan.js'
import type { House, Room } from '../../house/schema.js'
import { chance, pick } from '../dice.js'
import { HALL, type Inner, LANDING, purposeOf } from './purpose.js'

/** Names that nothing in the house has yet (including prefixes of dotted ids such as "living.sofa"). */
export class Names {
  readonly #taken: Set<string>
  constructor(house: House) {
    this.#taken = new Set<string>()
    for (const { id } of entries(house)) {
      this.#taken.add(id)
      const dot = id.indexOf('.')
      if (dot > 0) this.#taken.add(id.slice(0, dot))
    }
  }
  take(name: string): string {
    let id = name
    for (let i = 2; this.#taken.has(id); i++) id = `${name}-${i}`
    this.#taken.add(id)
    return id
  }
}

const COLORS = ['earth', 'sea', 'berry', 'forest', 'plain']
/** Files of rooms that have these colors. */
const COLORED: readonly string[] = ['living', 'kitchen', 'dining', 'study', 'bedroom', 'children', 'bath']
/** So many rooms of a house are furnished: that takes seconds. The storeys above them stay empty, as flats to let. */
const FURNISHED = 22

/** The storeys from the ground up whose rooms are furnished, the first one in any case. */
function furnishedIn(units: readonly Inner[][]): (level: number) => boolean {
  const counts: number[] = []
  for (const { level, is } of units.flat()) if (is) counts[level] = (counts[level] ?? 0) + 1
  let sum = 0
  const all = counts.map((count, level) => (sum += count) <= FURNISHED || !level)
  return (level) => all[level] ?? true
}

/** Gives the rooms their names, what furnishes them, and dice of their own. `units`: those one gets to from one front door each. */
export function named(units: readonly Inner[][], seed: string, names: Names): void {
  const colors = pick(COLORS, seed, 'colors')
  const isFurnished = furnishedIn(units)
  for (const unit of units) {
    // Of several flats each has its own, and of a house of flats each storey.
    const isOfFlats = unit.filter(({ is }) => is === 'kitchen').length > 1
    const homeOf = (one: Inner) =>
      isOfFlats ? unit.filter(({ level, flat }) => level === one.level && flat === one.flat) : unit
    for (const one of unit) {
      const { room, kind, is, level, flat } = one
      if (kind === 'attic') {
        room.name = 'Attic'
        continue
      }
      const { id, name, from, options } = is ? purposeOf(is) : level && flat === undefined ? LANDING : HALL
      room.id = names.take(id)
      room.name = name
      if (from === undefined || !isFurnished(level)) continue
      const isNew = room.from === undefined
      room.from ??= from
      room.seed ??= `${seed}/${room.id}`
      if (!isNew || room.from !== from) continue
      // One household, but not every room in the same.
      const isColored = COLORED.includes(from) && chance(seed, room.id, 'colors') < 0.7
      const all: Room['options'] = { ...options, ...tableIn(id, homeOf(one)), ...(isColored && { colors }) }
      if (Object.keys(all).length) room.options ??= all
    }
  }
}

/** Square metres of a kitchen in which one eats. */
const EATEN_IN = 13

/** Where the table is: in a room of its own, in the kitchen, or in the living room. */
function tableIn(id: string, home: readonly Inner[]): Room['options'] {
  if (id === 'sitting') return { corner: 'reading' }
  if (id !== 'kitchen' && id !== 'living') return {}
  const kitchen = home.find(({ is }) => is === 'kitchen')
  const isLarge = !!kitchen && Math.abs(area(kitchen.room.outline)) > EATEN_IN * 1.1
  const table = home.some(({ is }) => is === 'dining') ? 'dining' : isLarge ? 'kitchen' : 'living'
  if (id === 'kitchen') return table === 'kitchen' ? {} : { seats: 0 }
  return { corner: table === 'living' ? 'dining' : 'reading' }
}
