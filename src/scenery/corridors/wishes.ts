/** What somebody asks of a large building, checked: which kind, how many of which rooms, which shape. */
import type { P2, Side } from '../../house/schema.js'
import { isRecord } from '../../house/shapes.js'
import { CannotPlan } from '../plans/wishes.js'
import { BUILDING_NAMES, type BuildingKind, type BuildingName, BUILDINGS } from './kinds.js'
import { SHAPE_NAMES, type Shape } from './skeleton.js'

export interface CorridorWishes {
  /** What it is: `school`, the only table so far. */
  kind?: BuildingName
  /** How many of which rooms, by their names in the table of the kind. What isn't named is there as often as usual. */
  rooms?: Record<string, number>
  /** Its corridors: one, one with a wing at the end or in the middle, or several wings. Without it an L or a T. */
  shape?: Shape
  /** The room there is, along the street and back from it, in metres: the building is no larger. */
  size?: P2
  street?: Side
  seed?: number
}

export interface Brief {
  wishes: CorridorWishes
  building: BuildingKind
  /** How many of each kind, all of the table. What nobody counted: as often as usual. */
  rooms: Record<string, number>
  seed: number
  /** Quarter turns from a street in the south. */
  turn: number
}

const compass: Side[] = ['south', 'east', 'north', 'west']
const fields = ['kind', 'rooms', 'shape', 'size', 'street', 'seed']
/** Of one kind, and metres a side of the room there is. */
const MOST = 60
const SIDE: P2 = [10, 500]

function check(w: CorridorWishes) {
  const given: unknown = w
  if (!isRecord(given))
    throw new CannotPlan('wishes', 'give fields such as { kind: "school", rooms: { classroom: 12 } }')
  for (const key of Object.keys(w))
    if (!fields.includes(key)) throw new CannotPlan(key, 'choose from ' + fields.join(', '))
  for (const [key, list] of [
    ['kind', BUILDING_NAMES],
    ['shape', SHAPE_NAMES],
    ['street', compass],
  ] as const)
    if (w[key] !== undefined && !(list as readonly string[]).includes(w[key]!))
      throw new CannotPlan(key, 'choose ' + list.join(', '))
  if (w.seed !== undefined && !(Number.isSafeInteger(w.seed) && w.seed >= 0))
    throw new CannotPlan('seed', 'give a whole number from 0')
  if (
    w.size !== undefined &&
    !(Array.isArray(w.size) && w.size.length === 2 && w.size.every((n) => Number.isFinite(n) && n >= SIDE[0] && n <= SIDE[1])) // prettier-ignore
  )
    throw new CannotPlan('size', `give [along the street, back from it] in metres, each ${SIDE[0]} to ${SIDE[1]}`)
}

export function briefOf(w: CorridorWishes): Brief {
  check(w)
  const building: BuildingKind = BUILDINGS[w.kind ?? 'school']
  const names = Object.keys(building.rooms)
  if (w.rooms !== undefined && !isRecord(w.rooms))
    throw new CannotPlan('rooms', 'give how many of which, such as { classroom: 12, gym: 1 }')
  const said = w.rooms ?? {}
  for (const [name, count] of Object.entries(said)) {
    if (!names.includes(name))
      throw new CannotPlan(
        'rooms',
        `a ${building.name.toLowerCase()} has no "${name}": choose from ${names.join(', ')}`,
      )
    if (!(Number.isSafeInteger(count) && count >= 0 && count <= MOST))
      throw new CannotPlan('rooms', `${name} needs a whole number from 0 to ${MOST}`)
    if (name === building.entrance && count !== 1)
      throw new CannotPlan('rooms', `there is one ${name} with the front door: leave it out`)
  }
  const rooms = Object.fromEntries(names.map((name) => [name, said[name] ?? building.rooms[name]!.usual]))
  return { wishes: w, building, rooms, seed: w.seed ?? 1, turn: compass.indexOf(w.street ?? 'south') }
}
