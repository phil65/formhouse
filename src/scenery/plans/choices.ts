/** Which plans are a choice beside the one that is best overall: they look different, and are really better at one thing. */
import type { House, Rect } from '../../house/schema.js'
import { type Choice, type Group, overlap, search, stressing, type Summed } from './search.js'
import type { Brief } from './wishes.js'

export type Strength = Exclude<Group, 'sizes' | 'rest'>
export const STRENGTHS: Strength[] = ['light', 'ways']
/** A search for more light or lower costs of ways has the taste of the package with that one group of costs counting this many times. */
const TIMES = 3
/**
 * By how many points a sum has to be lower: for light one living or dining room more to the garden or the sun, for ways some ten
 * square metres less hall, or ten metres less between rooms that lead into each other. The sum for ways is costs, not metres walked:
 * two more walls of an open living room that are wide enough for a door give four points, with a door in them or not.
 */
const GAIN: Record<Strength, number> = { light: 1, ways: 3 }

export interface Drawn {
  plan: Summed<Choice>
  house: House
}

const area = ([x, y, u, v]: Rect) => (u - x) * (v - y)

/** Where a room lies in a plan, on whichever storey it is. */
function placeOf({ floors }: Choice, id: string): { level: number; box: Rect } | undefined {
  for (const [level, { order, layout }] of floors.entries()) {
    const i = order.findIndex((n) => n.id === id)
    if (i >= 0) return { level, box: layout.rooms[i]! }
  }
}

const mirror = ([x, y, u, v]: Rect, width: number): Rect => [width - u, y, width - x, v]
const apart = (here: Rect, there: Rect) => overlap(here, there) < 0.5 * Math.min(area(here), area(there))

/** Rooms of which less than half lies where it does in the other plan. One on another storey there, or not there, is elsewhere. */
export function elsewhere(a: Choice, b: Choice, mirrored: boolean): number {
  let count = 0
  for (const [level, { order, layout }] of a.floors.entries())
    for (const [i, { id }] of order.entries()) {
      const other = placeOf(b, id)
      if (other?.level !== level) count++
      else if (apart(layout.rooms[i]!, mirrored ? mirror(other.box, b.shell.width) : other.box)) count++
    }
  return count
}

/**
 * One tells two plans of the same rooms apart at a glance: another type, or a third of the rooms elsewhere, at least two. A shell
 * of other proportions moves its rooms, so it counts by them. A plan and its mirror image are the same.
 */
export function differ(a: Choice, b: Choice): boolean {
  const rooms = a.floors.reduce((n, { order }) => n + order.length, 0)
  const moved = Math.min(elsewhere(a, b, false), elsewhere(a, b, true))
  return a.shell.type !== b.shell.type || moved >= Math.max(2, Math.ceil(rooms / 3))
}

/**
 * Really better at one thing: by enough to see, and still the better plan when that counts `TIMES` as much. So it gives up no more
 * than three points elsewhere for each one it gains.
 */
export function better(plan: Summed, than: Summed, at: Strength): boolean {
  const score = stressing(at, TIMES)
  return plan.sums[at] <= than.sums[at] - GAIN[at] && score(plan) <= score(than)
}

/**
 * The best of a search that stresses one strength, if it is better at it than the first of `chosen`, looks like none of them and
 * passes as a house.
 */
export function otherPlan(
  brief: Brief,
  at: Strength,
  chosen: Summed<Choice>[],
  passes: (plan: Choice) => House | undefined,
): Drawn | undefined {
  for (const plan of search(brief, stressing(at, TIMES))) {
    if (!better(plan, chosen[0]!, at) || !chosen.every((one) => differ(one, plan))) continue
    const house = passes(plan)
    if (house) return { plan, house }
  }
}
