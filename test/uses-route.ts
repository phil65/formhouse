import { openingRooms } from '../src/house/place'
import type { Floor } from '../src/house/schema'

/** The rooms one gets to from a room through inner doors, itself first. */
export function route(floor: Floor, from: string): string[] {
  const doors = floor.walls
    .filter(({ exterior }) => !exterior)
    .flatMap((wall) => wall.openings.map((one) => openingRooms(floor, wall, one).flatMap((room) => room?.id ?? [])))
  const all = [from]
  for (const id of all)
    for (const door of doors) if (door.includes(id)) all.push(...door.filter((x) => !all.includes(x)))
  return all
}
