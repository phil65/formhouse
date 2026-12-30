/** The rooms of one storey and the doors between them, without a walk: cheap enough for every plan that is tried. */
import { openingRooms } from '../../house/place.js'
import type { Floor, Room } from '../../house/schema.js'
import { isWalkedThrough } from '../../house/terrain.js'

/**
 * The rooms nobody gets into from the room behind this door, going from room to room through doors and passages. Nobody walks
 * here, so it is right while the rooms are empty and every door is wide enough: `shutRooms` is the walk, and it also goes around
 * the house, which this doesn't.
 */
export function behindNoDoor(floor: Floor, door: string): Room[] {
  const next = new Map<Room, Room[]>()
  const join = (a: Room, b: Room) => next.set(a, [...(next.get(a) ?? []), b])
  const waiting: Room[] = []
  for (const wall of floor.walls)
    for (const opening of wall.openings) {
      if (!isWalkedThrough(opening)) continue
      const [left, right] = openingRooms(floor, wall, opening)
      if (opening.id === door) waiting.push(...[left, right].filter((room) => room !== undefined))
      if (!left || !right) continue
      join(left, right)
      join(right, left)
    }
  const reached = new Set<Room>()
  while (waiting.length) {
    const room = waiting.pop()!
    if (reached.has(room)) continue
    reached.add(room)
    waiting.push(...(next.get(room) ?? []))
  }
  return floor.rooms.filter((room) => !reached.has(room))
}
