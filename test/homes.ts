import type { Floor, House, P2, Room, Wall } from '../src/index'
import { frontDoor } from '../src/house/names'
import { openingRooms, roomArea } from '../src/house/place'
import { bounds, clearArea, groundFloor, pointInPolygon } from '../src/house/plan'
import { isStairs, wayUp } from '../src/house/stairs'
import { Ways } from '../src/house/ways'
import { kindOf, type KindName, KINDS, SLEEPING } from '../src/scenery/homes/kinds'
import { STOCK, STYLES, type Wishes } from '../src/scenery/index'

/** Styles of cloth: a house has no walls, and each tent is one room. */
export const CAMPS = ['tents', 'festival']
export const LANDMARKS = STOCK.filter(({ level, roles }) => level === 'style' && roles.includes('landmark')).map(
  ({ name }) => name,
)
/** Styles whose houses are divided into rooms. Landmarks and suburb already have their own plans. */
export const HOMES = STYLES.filter((style) => ![...CAMPS, ...LANDMARKS, 'toadstool', 'suburb'].includes(style))

export const roomAt = ({ rooms }: Floor, point: P2): Room | undefined =>
  rooms.find(({ outline, open }) => !open && pointInPolygon(point, outline))

/** From which room one gets to which by a door or by stairs, and where one comes in from outside. */
function waysIn(house: House): { ways: Map<Room, Set<Room>>; entries: Set<Room> } {
  const ways = new Map(house.floors.flatMap(({ rooms }) => rooms.map((room) => [room, new Set<Room>()])))
  const entries = new Set<Room>()
  const join = (a: Room, b: Room) => {
    ways.get(a)!.add(b)
    ways.get(b)!.add(a)
  }
  for (const [i, floor] of house.floors.entries()) {
    for (const wall of floor.walls)
      for (const opening of wall.openings) {
        if (opening.type === 'window') continue
        const [a, b] = openingRooms(floor, wall, opening)
        if (a && b) join(a, b)
        else if (wall.exterior && floor === groundFloor(house)) entries.add((a ?? b)!)
      }
    for (const stairs of house.objects.filter((one) => one.floor === floor.id && isStairs(one.type))) {
      const line = wayUp(stairs)
      const [from, to] = [roomAt(floor, line[0]!), roomAt(house.floors[i + 1]!, line.at(-1)!)]
      if (from && to) join(from, to)
    }
  }
  return { ways, entries }
}

/** All rooms one gets to from these; through one that is shut one doesn't go on. */
function reachedFrom(
  from: Iterable<Room>,
  ways: ReadonlyMap<Room, ReadonlySet<Room>>,
  isShut: (room: Room) => boolean = () => false,
): Set<Room> {
  const reached = new Set(from)
  for (const room of reached) if (!isShut(room)) for (const next of ways.get(room) ?? []) reached.add(next)
  return reached
}

/** The rooms one gets to from the doors to the street, by doors and stairs. */
function reachedIn(house: House): Set<Room> {
  const { ways, entries } = waysIn(house)
  return reachedFrom(entries, ways)
}

/** What of its inside is not as it should be. */
export function wrongInside(house: House): string[] {
  const reached = reachedIn(house)
  return house.floors.flatMap((floor, i) => {
    // A tower or a dormer may have no stairs.
    const shut = floor.rooms.filter((room) => {
      const isKnown = i === 0 || kindOf(room.id) !== undefined || isHall(room)
      return !room.open && !reached.has(room) && (isKnown || roomArea(house, floor, room) > 14)
    })
    const stairs = house.objects.filter((one) => {
      return isStairs(one.type) && [floor.id, house.floors[i - 1]?.id].includes(one.floor)
    })
    const before = stairs.filter((one) => {
      const room = roomAt(floor, one.position)
      return !room || !new Ways(floor, room).leaves([], one)
    })
    return [
      ...shut.map(({ id }) => `nobody gets to ${id} on ${floor.id}`),
      ...before.map(({ id }) => `${id} is in the way on ${floor.id}`),
    ]
  })
}

export const closed = ({ rooms }: Floor): Room[] => rooms.filter(({ open }) => !open)
/** What a room is, without its number and without the half of the house it is in. */
export const nameOf = ({ id }: Room): string => id.replace(/-\d+$/, '').replace(/^(left|right|middle)-/, '')

/** What the rooms of a house are, and in which ninth of their storey they lie; the same for its mirror image. */
export function planOf(house: House): string {
  const of = (isMirrored: boolean) =>
    house.floors
      .map((floor) => {
        const [w, s, e, n] = bounds(closed(floor).flatMap(({ outline }) => outline))
        const third = (at: number, from: number, to: number) => Math.min(2, Math.floor((3 * (at - from)) / (to - from)))
        return closed(floor)
          .map((room) => {
            const [a, b, c, d] = bounds(room.outline)
            const x = third((a + c) / 2, w, e)
            return `${nameOf(room)}${isMirrored ? 2 - x : x}${third((b + d) / 2, s, n)}`
          })
          .sort()
          .join(' ')
      })
      .join(' / ')
  return [of(false), of(true)].sort()[0]!
}

const isPrivate = (room: Room) => [...SLEEPING, 'bath', 'toilet'].includes(nameOf(room))
const isHall = (room: Room) => ['hall', 'landing'].includes(nameOf(room))
/** Whether one puts up with going there through that room: a second bath behind a bedroom, a cupboard behind a bath. */
const mayLieBehind = (room: Room, near: Room) =>
  (KINDS[nameOf(room) as KindName]?.by[nameOf(near) as KindName] ?? Infinity) <= 3
/** From so many square metres on, halls apart, a home has each of these, and from so many a storey has more than one flat. */
const NEEDED: readonly [size: number, ...kinds: string[]][] = [[15, 'kitchen'], [25, 'bath'], [25, 'living'], [40, ...SLEEPING]] // prettier-ignore
const SEVERAL = 180

/**
 * What nobody would move into: a room or stairs behind a bedroom, a bath or the flat of others, and a home without a bath, a
 * kitchen or a place to sleep. For houses that `withInside` has divided and that have one front door for all.
 */
export function wrongHomes(house: House, { bedrooms, baths }: Wishes = {}): string[] {
  const { ways, entries } = waysIn(house)
  const wrong: string[] = []
  const floorOf = (room: Room) => house.floors.find(({ rooms }) => rooms.includes(room))!
  const sizeOf = (rooms: Iterable<Room>) => [...rooms].reduce((sum, room) => sum + roomArea(house, floorOf(room), room), 0) // prettier-ignore
  const has = (rooms: Iterable<Room>, ...names: string[]) => [...rooms].filter((one) => names.includes(nameOf(one)))
  const say = (what: string, rooms: Iterable<Room>) => wrong.push(`${what} (${[...rooms].map(({ id }) => id).join(' ')})`) // prettier-ignore

  /** What is wrong in one home; `from`: where one comes in. */
  const lookAt = (rooms: ReadonlySet<Room>, from: Room[]) => {
    const own = new Map([...rooms].map((room) => [room, new Set([...ways.get(room)!].filter((one) => rooms.has(one)))]))
    const reached = reachedFrom(from, own, isPrivate)
    // What the style has put there itself, such as a turret, is none of a home.
    const small = [...rooms].filter((room) => {
      const kind = kindOf(room.id)
      return kind && KINDS[kind].part && rooms.size > 1 && clearArea(floorOf(room), room) < KINDS[kind].least * 0.7
    })
    if (small.length) say('a closet to live in', small)
    const behind = [...rooms].filter((room) => !reached.has(room) && (kindOf(room.id) || isHall(room)))
    const bad = behind.filter((room) => ![...own.get(room)!].some((one) => reached.has(one) && mayLieBehind(room, one)))
    if (bad.length) say('behind a bedroom or a bath', bad)
    if (has(behind, 'bath').length && !has(reached, 'bath').length && has(rooms, ...SLEEPING).length > 1)
      say('the only bath is behind a bedroom', has(behind, 'bath'))
    const space = sizeOf([...rooms].filter((room) => !isHall(room)))
    for (const [size, ...names] of NEEDED) {
      const isUnwished = (names[0] === 'bath' ? baths : names[0] === SLEEPING[0] ? bedrooms : undefined) === 0
      if (space >= size && !isUnwished && !has(rooms, ...names).length) say(`home without a ${names[0]}`, rooms)
    }
  }

  const seen = new Set<Room>()
  for (const entry of entries) {
    if (seen.has(entry)) continue
    const all = reachedFrom([entry], ways)
    for (const room of all) seen.add(room)
    if (!has(all, 'living', 'kitchen').length) continue
    const door = [...all].find((room) => entries.has(room) && isFront(house, room)) ?? entry
    const storeys = house.floors
      .map(({ rooms }) => rooms.filter((room) => all.has(room)))
      .filter(({ length }) => length)
    if (storeys.filter((rooms) => has(rooms, 'kitchen').length).length < 2 || storeys.length < 3) {
      lookAt(all, [door])
      continue
    }
    // A house of flats: from the door to all the stairs by nothing but halls, and each flat by itself.
    const common = new Set(landingsIn(house).filter((room) => all.has(room)))
    const shared = reachedFrom([door], ways, (room) => !isHall(room) || !(room === door || common.has(room) || !inFlat(room))) // prettier-ignore
    function inFlat(room: Room): boolean {
      const near = new Map([...ways].map(([one, next]) => [one, new Set([...next].filter((other) => !common.has(other)))])) // prettier-ignore
      return has(reachedFrom([room], near), 'kitchen').length > 0
    }
    if (!common.has(door) && inFlat(door)) say('the front door leads into a flat', [door])
    const apart = [...common].filter((room) => !shared.has(room))
    if (apart.length) say('stairs behind a flat', apart)
    for (const rooms of storeys) {
      const landing = rooms.find((room) => common.has(room))
      if (!landing) continue
      // What lies behind one door of the landing: a flat, when one lives and sleeps in there and behind another door as well.
      const left = new Set(rooms.filter((room) => room !== landing))
      const own = new Map([...left].map((room) => [room, new Set([...ways.get(room)!].filter((one) => left.has(one)))]))
      const parts: Set<Room>[] = []
      while (left.size) {
        const part = reachedFrom([[...left][0]!], own)
        for (const room of part) left.delete(room)
        parts.push(part)
      }
      const flats = parts.filter((part) => has(part, 'living', 'kitchen').length && has(part, ...SLEEPING).length)
      if (flats.length < 2 && has(rooms, 'kitchen').length < 2 && sizeOf(rooms) < SEVERAL)
        lookAt(new Set(rooms), [landing])
      else
        for (const part of parts.filter((one) => sizeOf(one) > 12)) {
          const from = [...part].filter((room) => ways.get(room)!.has(landing))
          lookAt(part, from.length ? from : [[...part][0]!])
        }
    }
  }
  return wrong
}

const isFront = (house: House, room: Room) => {
  const floor = groundFloor(house)!
  return floor.walls.some((wall) =>
    wall.openings.some((one) => one.id === frontDoor(house) && openingRooms(floor, wall, one).includes(room)),
  )
}

/** The rooms where stairs begin or end. */
const landingsIn = (house: House): Room[] =>
  house.floors.flatMap((floor, i) =>
    house.objects.flatMap((one) => {
      if (!isStairs(one.type) || ![floor.id, house.floors[i - 1]?.id].includes(one.floor)) return []
      return roomAt(floor, one.position) ?? []
    }),
  )

/** Plain walls around one room on each storey, a window every two metres and the front door in the south. */
export function shellHouse(wide: number, deep: number, storeys = 1): House {
  const corners: P2[] = [[0, 0], [wide, 0], [wide, deep], [0, deep]] // prettier-ignore
  const floors = Array.from({ length: storeys }, (_, i): Floor => {
    const walls = corners.map((from, side): Wall => {
      const to = corners[(side + 1) % 4]!
      const long = side % 2 ? deep : wide
      const count = Math.floor((long - 0.4) / 2)
      const windows = Array.from({ length: count }, (_, k) => (k + 0.5) * (long / count))
      const openings: Wall['openings'] = windows.map((at, k) => {
        const id = `window-${i}-${side}-${k}`
        return { id, type: 'window', at, width: 1, height: 1.3, sill: 0.9 }
      })
      if (!i && !side) {
        const middle = openings.length >> 1
        openings.splice(middle, 1, {
          ...{ id: 'front-door', type: 'door', at: windows[middle] ?? wide / 2 },
          ...{ width: 1, height: 2.1, sill: 0 },
        })
      }
      return { id: `wall-${i}-${side}`, from, to, thickness: 0.2, exterior: true, openings }
    })
    return {
      ...{ id: `floor-${i}`, name: `Floor ${i}`, elevation: i * 2.8, height: 2.6, walls },
      rooms: [{ id: `main-${i}`, name: 'Main', outline: corners, floor: '#a86', walls: '#eee' }],
    }
  })
  const scene: House['scene'] = {
    ...{ time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-10, -10, 60, 50], zones: [] },
  }
  return { version: 1, name: 'Shell', scene, materials: {}, floors, roofs: [], objects: [] }
}
