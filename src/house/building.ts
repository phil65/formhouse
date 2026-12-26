/** The building around a flat: plain, drawn from a few numbers. The flat itself is `floors`, as in any house. */
import { floorElevation, groundFloor } from './plan.js'
import type { House, Rect } from './schema.js'
import { SLAB } from './schema.js'

/** Outer faces of the building; without a word about it as large as the flat. */
export function buildingRect(house: House): Rect | undefined {
  if (!house.building) return undefined
  if (house.building.rect) return house.building.rect
  const walls = house.floors.flatMap((floor) => floor.walls)
  if (!walls.length) return undefined
  const reach = (i: 0 | 1, sign: 1 | -1) =>
    sign * Math.max(...walls.flatMap((w) => [w.from, w.to].map((p) => sign * p[i] + w.thickness / 2)))
  return [reach(0, -1), reach(1, -1), reach(0, 1), reach(1, 1)]
}

/** From floor to floor. */
export const storeyHeight = (house: House): number => (groundFloor(house)?.height ?? 2.5) + SLAB

/** The storey above the flat, counted from 0 = ground floor; a cellar is none. */
export const storeyAbove = (house: House): number =>
  (house.building?.storey ?? 0) + house.floors.filter((floor) => floorElevation(house, floor.id) >= 0).length

/** Where the ceiling of the flat's highest floor is. */
export function flatTop(house: House): number {
  const last = house.floors.at(-1)!
  return floorElevation(house, last.id) + last.height
}

/** Top of the building's walls: with a roof of its own over the flat that is where the flat ends. */
export function buildingTop(house: House): number {
  const { building } = house
  const own = flatTop(house)
  if (!building) return own
  const above = building.storeys - storeyAbove(house)
  return above > 0 ? own + SLAB + above * storeyHeight(house) : own + SLAB
}

/** A flat that isn't on the ground floor. */
export const isUpstairs = (house: House): boolean => (house.building?.storey ?? 0) > 0
