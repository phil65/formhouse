/**
 * How good a floor plan is to live in: what is wrong with each room, with two of them together and with the home as a whole. 0 is
 * nothing to complain about, 1 a trifle, 5 a pity, and with 20 one would not move in. It judges what a planner tries as well as a house
 * that is finished, and says why.
 */
import { openingRooms, roomArea } from '../../house/place.js'
import { bounds, clearSize, groundFloor, pointInPolygon } from '../../house/plan.js'
import { isStairs } from '../../house/stairs.js'
import { frontDoor } from '../../house/names.js'
import type { Floor, House, Room } from '../../house/schema.js'
import { type Kind, kindOf, type KindName, KINDS } from './kinds.js'

/** What counts of a room, whatever it is for. */
export interface Lie {
  /** Square metres, and metres of its shorter and its longer side, between the walls. */
  size: number
  short: number
  long: number
  /** Whether it has a window. */
  isLit: boolean
  /** Whether it has an outer wall to the street, and one to the garden behind the house. */
  isFront: boolean
  isBack: boolean
  /** One comes into the house right here. */
  isEntry: boolean
  /** It has another door to the outside. */
  hasDoor?: boolean
}
/** Sizes that are other than usual in this home: a kitchen one eats in, a large living room in a large house. */
export type Sizes = Pick<Kind, 'usual' | 'most'>

/** What one would not put up with. */
export const NEVER = 20
/** No way in but through a room one shouldn't have to go through. */
const THROUGH = 26

type Say = (cost: number, why: string) => void

/** How bad it is that a room is larger than it should be; for closets it is 60. */
const STRICT: Partial<Record<string, number>> = { day: 16, night: 30, bath: 150 }

/** What is wrong with a room for being that. It is asked some ten thousand times for a house, so it makes no texts unless somebody listens. */
export function roomCost(kind: KindName, lie: Lie, { usual, most }: Sizes = KINDS[kind], say?: Say): number {
  const { least, wide, long, part } = KINDS[kind]
  const { size, short } = lie
  let cost = 0
  const add = (more: number, why: string) => {
    cost += more
    if (more > 0.4) say?.(more, why)
  }
  if (size < least) add(5 + (45 * (least - size)) / least, `has ${round(size)} m2, less than ${least}`)
  else if (size < usual)
    add((part ? 8 : 3) * ((usual - size) / (usual - least)) ** 2, `has ${round(size)} m2, rather small`)
  else if (size <= most) add(2.5 * ((size - usual) / (most - usual)) ** 2, `has ${round(size)} m2, rather large`)
  // In a hall of a living room one still lives; a bath like that is a mistake.
  else add(2.5 + (STRICT[part ?? kind] ?? 60) * (size / most - 1), `has ${round(size)} m2, more than ${round(most)}`)
  if (short < wide) add(3 + 25 * (wide - short), `is only ${round(short)} m wide`)
  const ratio = lie.long / short
  if (ratio > long) add(1 + 12 * (ratio - long), `is ${round(lie.long)} m long and ${round(short)} m wide`)
  else if (part && ratio > 1.6) add((ratio - 1.6) * 3, 'is rather long')
  if (!lie.isLit && part) add(kind === 'living' ? 20 : 14, 'has no window')
  else if (!lie.isLit && kind === 'bath') add(1, 'has no window')
  if (part === 'night' && lie.isFront && !lie.isBack) add(0.6, 'lies at the street')
  if (kind === 'living' && !lie.isBack) add(1.5, 'does not lie at the garden')
  if (small(kind) && lie.isLit && lie.isBack) add(0.7, 'takes a window to the garden')
  if (lie.isEntry) add(ENTRY[kind] ?? NEVER, 'is where one comes in')
  else if (lie.hasDoor && part !== 'day' && kind !== 'utility') add(8, 'has a door to the outside')
  return cost
}
const round = (n: number) => Math.round(n * 10) / 10
const small = (kind: KindName) => !KINDS[kind].part
/** Rooms with the front door in them, where there is no hall. */
const ENTRY: Partial<Record<KindName, number>> = {
  living: 4,
  kitchen: 6,
  dining: 8,
  workshop: 8,
  sitting: 8,
  library: 9,
}

/** What is wrong with a hall of so many square metres, stairs apart: one walks through it, more is lost. */
export const hallCost = (size: number): number => Math.max(0, size - 4.5) * 0.8 + Math.max(0, size - 9) * 1.5

/** What is wrong with the way into a room. `from`: the room before it, or the hall. */
export const wayCost = (kind: KindName, from: KindName | 'hall'): number => KINDS[kind].by[from] ?? THROUGH

/** What a wall that these two share is worth. */
export const besideWorth = (a: KindName, b: KindName): number =>
  Math.max(KINDS[a].beside?.[b] ?? 0, KINDS[b].beside?.[a] ?? 0)

export interface Verdict {
  /** Of all its rooms together: a home of twelve has more to complain about than one of four. */
  cost: number
  /** The worst first: `bath-2 has 14 m2, more than 9`. */
  why: string[]
}

const isHall = ({ id }: Room) => /^((left|middle|right)-)?(hall|landing)(-\d+)?$/.test(id)
const nameOf = (room: Room): KindName | 'hall' | undefined => (isHall(room) ? 'hall' : kindOf(room.id))
type Ways = Map<Room, Set<Room>>

/** The rooms of a storey that are parts of a home, how each lies, and through which doors one gets from one to the next. */
function readFloor(house: House, floor: Floor): { lies: Map<Room, Lie>; ways: Ways; beside: Ways } {
  const rooms = floor.rooms.filter((room) => !room.open && nameOf(room))
  const [, s, , n] = bounds(rooms.flatMap(({ outline }) => outline))
  const [ways, beside]: Ways[] = [new Map(), new Map()]
  const join = (all: Ways, a: Room, b: Room) => {
    for (const [p, q] of [[a, b], [b, a]] as const) all.set(p, (all.get(p) ?? new Set()).add(q)) // prettier-ignore
  }
  const [lit, outer] = [new Set<Room>(), new Set<Room>()]
  const door = floor === groundFloor(house) ? frontDoor(house) : undefined
  let entry: Room | undefined
  for (const wall of floor.walls)
    for (const opening of wall.openings) {
      const [a, b] = openingRooms(floor, wall, opening)
      const one = a ?? b
      if (a && b) join(ways!, a, b)
      else if (one && wall.exterior) {
        if (opening.type === 'window' || opening.type === 'glassdoor') lit.add(one)
        if (opening.id === door) entry = one
        else if (opening.type === 'door' && floor === groundFloor(house)) outer.add(one)
      }
    }
  for (const [i, a] of rooms.entries())
    for (const b of rooms.slice(i + 1)) {
      const [p, q] = [bounds(a.outline), bounds(b.outline)]
      const [across, along] = [0, 1].map((k) => Math.min(p[k + 2]!, q[k + 2]!) - Math.max(p[k]!, q[k]!))
      if (Math.min(across!, along!) > -0.02 && Math.max(across!, along!) > 1) join(beside!, a, b)
    }
  const lies = rooms.map((room): [Room, Lie] => {
    const [, low, , high] = bounds(room.outline)
    const [short, long] = clearSize(floor, room).toSorted((a, b) => a - b) as [number, number]
    const [isFront, isBack] = [low - s < 0.1, n - high < 0.1]
    return [room, { size: roomArea(house, floor, room), short, long, isLit: lit.has(room), isEntry: room === entry, hasDoor: outer.has(room), isFront, isBack }] // prettier-ignore
  })
  return { lies: new Map(lies), ways: ways!, beside: beside! }
}

/** Judges the homes in a house that is finished, whoever has planned them. Rooms that are no part of a home don't count. */
export function judged(house: House): Verdict {
  const found: { cost: number; why: string }[] = []
  const say = (cost: number, why: string) => void found.push({ cost, why })
  let count = 0
  for (const floor of house.floors) {
    const { lies, ways, beside } = readFloor(house, floor)
    for (const [room, lie] of lies) {
      const kind = nameOf(room)!
      const of = (more: number, why: string) => say(more, `${room.id} ${why}`)
      if (kind === 'hall') {
        const cost = hallCost(lie.size - (stairsIn(house, floor, room) ? 4 : 0))
        if (cost > 1) of(cost, `has ${round(lie.size)} m2 to walk through`)
        continue
      }
      count++
      // How large a kitchen or a living room is to be is up to the household.
      const { usual, most, part } = KINDS[kind]
      const sizes =
        part === 'day'
          ? { usual: Math.min(usual, Math.max(lie.size, usual * 0.75)), most: most * 1.25 }
          : { usual, most }
      roomCost(kind, lie, sizes, of)
      const from = [...(ways.get(room) ?? [])].flatMap((one) => nameOf(one) ?? [])
      const way = from.map((one) => wayCost(kind, one)).toSorted((a, b) => a - b)[0]
      if (way === undefined && !lie.isEntry && lies.size > 1) of(NEVER * 2, 'has no door')
      else if (way) of(way, `is only reached through the ${from.join(' and the ')}`)
      for (const [other, worth] of Object.entries(KINDS[kind].beside ?? {})) {
        const others = [...lies.keys()].filter((one) => one !== room && nameOf(one) === other)
        if (others.length && !others.some((one) => beside.get(room)?.has(one)))
          of(worth, `does not lie beside the ${other}`)
      }
    }
  }
  const all = new Set(house.floors.flatMap(({ rooms }) => rooms.map(nameOf)))
  if (count > 3) for (const kind of ['living', 'kitchen', 'bath'] as const) if (!all.has(kind)) say(NEVER, `no ${kind}`)
  return {
    cost: round(found.reduce((sum, { cost }) => sum + cost, 0)),
    why: found.toSorted((a, b) => b.cost - a.cost).map(({ why, cost }) => `${why} (${round(cost)})`),
  }
}

const stairsIn = (house: House, floor: Floor, room: Room) => {
  const below = house.floors[house.floors.indexOf(floor) - 1]?.id
  return house.objects.some(
    ({ type, floor: on, position }) =>
      isStairs(type) && on !== undefined && (on === floor.id || on === below) && pointInPolygon(position, room.outline),
  )
}
