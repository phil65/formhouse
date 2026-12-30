import type { Floor, House, P2, Room } from '../src/index'
import { openingRooms, roomArea } from '../src/house/place'
import { bounds, groundFloor, pointInPolygon } from '../src/house/plan'
import { isStairs, wayUp } from '../src/house/stairs'
import { Ways } from '../src/house/ways'
import { STOCK, STYLES } from '../src/scenery/index'

/** Styles of cloth: a house has no walls, and each tent is one room. */
export const CAMPS = ['tents', 'festival']
export const LANDMARKS = STOCK.filter(({ level, roles }) => level === 'style' && roles.includes('landmark')).map(
  ({ name }) => name,
)
/** Styles whose houses are divided into rooms. Landmarks and suburb already have their own plans. */
export const HOMES = STYLES.filter((style) => ![...CAMPS, ...LANDMARKS, 'toadstool', 'suburb'].includes(style))

export const roomAt = ({ rooms }: Floor, point: P2): Room | undefined =>
  rooms.find(({ outline, open }) => !open && pointInPolygon(point, outline))

/** The rooms one gets to from the doors to the street, by doors and stairs. */
function reachedIn(house: House): Set<Room> {
  const ways: [Room, Room][] = []
  const reached = new Set<Room>()
  for (const [i, floor] of house.floors.entries()) {
    for (const wall of floor.walls)
      for (const opening of wall.openings) {
        if (opening.type === 'window') continue
        const [a, b] = openingRooms(floor, wall, opening)
        if (a && b) ways.push([a, b])
        else if (wall.exterior && floor === groundFloor(house)) reached.add((a ?? b)!)
      }
    for (const stairs of house.objects.filter((one) => one.floor === floor.id && isStairs(one.type))) {
      const line = wayUp(stairs)
      const [from, to] = [roomAt(floor, line[0]!), roomAt(house.floors[i + 1]!, line.at(-1)!)]
      if (from && to) ways.push([from, to])
    }
  }
  for (let size = -1; size !== reached.size;) {
    size = reached.size
    for (const [a, b] of ways) if (reached.has(a) || reached.has(b)) reached.add(a).add(b)
  }
  return reached
}

/** What of its inside is not as it should be. */
export function wrongInside(house: House): string[] {
  const reached = reachedIn(house)
  return house.floors.flatMap((floor, i) => {
    // A tower or a dormer may have no stairs.
    const shut = floor.rooms.filter((room) => {
      return !room.open && !reached.has(room) && (i === 0 || roomArea(house, floor, room) > 14)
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
