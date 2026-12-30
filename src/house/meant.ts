/**
 * What a thing says it is, for the checks: they follow from that, so nobody keeps a list of warnings that are meant to be.
 * Each of these takes notes about the thing away and adds none to it. What takes no room is no way up either.
 */
import type { HouseObject } from './schema.js'
import { isStairs } from './stairs.js'

/** The catalog type whose rules a thing takes: of a piece of one's own the one it names. */
export const actsAs = ({ type, as }: Pick<HouseObject, 'type' | 'as'>): string => as ?? type

/** Things made for a door or a window, also from outside. */
const ON_OPENINGS = ['wreath']
/** Whether it hangs on a door or a window, as a wreath does: there it blocks nothing, and it swings with the door. */
export const hangsOnOpenings = (object: Pick<HouseObject, 'type' | 'as'>): boolean =>
  ON_OPENINGS.includes(actsAs(object))

/** Whether it is in anybody's way. A beam under the roof, a cable or a void over a room say that they are not. */
export const takesRoom = ({ solid }: Pick<HouseObject, 'solid'>): boolean => solid !== false

/** Whether somebody climbs it. Stairs that take no room only open the floor above: nobody gets up through a void. */
export const isFlight = (object: Pick<HouseObject, 'type' | 'solid'>): boolean =>
  isStairs(object.type) && takesRoom(object)

/** Whether two are parts of one building, which may touch and stand in each other. */
export const areOne = (a: Pick<HouseObject, 'group'>, b: Pick<HouseObject, 'group'>): boolean =>
  a.group !== undefined && a.group === b.group
