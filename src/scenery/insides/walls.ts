/** The walls that come into a house: how thick they are, what a door needs of them, and where they may end. */
import type { Edge, Shell } from './shell.js'

/** Of the walls that come into a house. */
export const THIN = 0.12
/** What a door needs of a wall, with its frame. */
export const DOORWAY = 1.06
/** The same between the middles of the walls at both of its ends, with a little to spare. */
export const DOOR_WALL = 1.24

/** Whether a wall can end there: at no window, no door, and where nothing begins. */
export function isFree({ holes }: Shell, edge: Edge, at: number): boolean {
  for (const one of holes)
    if (one.edge === edge && one.kind !== 'room' && at > one.from - 0.12 && at < one.to + 0.12) return false
  return true
}
