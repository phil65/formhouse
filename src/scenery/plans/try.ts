/** A floor plan looked at and forgotten: so a program can make several and keep the one it likes, by its own rule. */
import { openingRooms, outerSide, roomArea } from '../../house/place.js'
import { clearSize, sideOf, wallDirection } from '../../house/plan.js'
import type { Floor, P2, Room, Side } from '../../house/schema.js'
import { cm } from '../dice.js'
import { growPlan, type PlanWishes } from './index.js'

export interface TriedPlanRoom {
  id: string
  /** The id of its floor. */
  floor: string
  /** In square metres, between the walls. */
  area: number
  /** How far it goes from west to east and from south to north, between the walls: a hall with a bend fills only a part of that. */
  size: P2
  /** The sides it has windows to. */
  windows: Side[]
  /** The rooms one has to walk through to get there from the hall or the landing: none is best. */
  through: string[]
}
export interface TriedPlan {
  rooms: TriedPlanRoom[]
  /** Which wishes it doesn't meet, and what is unusual in it. */
  problems: string[]
}

const roomsAt = (floor: Floor, isWanted: (type: string) => boolean) =>
  floor.walls.flatMap((wall) =>
    wall.openings
      .filter(({ type }) => isWanted(type))
      .map((opening) => ({ wall, rooms: openingRooms(floor, wall, opening).filter((one) => one !== undefined) })),
  )

/** From the first room of a floor, its hall or landing, through as few others as there can be. */
function waysIn(floor: Floor): Map<Room, string[]> {
  const doors = roomsAt(floor, (type) => type !== 'window')
  const ways = new Map<Room, string[]>([[floor.rooms[0]!, []]])
  // A map goes on to what is added while one walks through it.
  for (const [room, way] of ways)
    for (const { rooms } of doors)
      if (rooms.includes(room))
        for (const next of rooms) if (!ways.has(next)) ways.set(next, room === floor.rooms[0] ? [] : [...way, room.id])
  return ways
}

/** Throws with the reason when there is no plan for these wishes. */
export function tryPlan(wishes: PlanWishes): TriedPlan {
  const { house, problems } = growPlan(wishes)
  if (!house) throw new Error(problems[0]!.message)
  const rooms = house.floors.flatMap((floor) => {
    const ways = waysIn(floor)
    const windows = roomsAt(floor, (type) => type === 'window' || type === 'glassdoor').filter(
      ({ wall }) => wall.exterior,
    )
    const sideOfWall = (wall: Floor['walls'][number]) => {
      const [x, y] = wallDirection(wall)
      const left = outerSide(floor, wall)
      return sideOf([-y * left, x * left])
    }
    return floor.rooms.map((room): TriedPlanRoom => {
      const lit = windows.filter((one) => one.rooms.includes(room)).map(({ wall }) => sideOfWall(wall))
      const [wide, deep] = clearSize(floor, room)
      return {
        id: room.id,
        floor: floor.id,
        area: cm(roomArea(house, floor, room)),
        size: [cm(wide), cm(deep)],
        windows: [...new Set(lit)],
        through: ways.get(room) ?? [],
      }
    })
  })
  return { rooms, problems: problems.map(({ message }) => message) }
}
