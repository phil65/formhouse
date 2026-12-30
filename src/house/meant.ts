/**
 * What a thing says it is, for the checks: they follow from that, so nobody keeps a list of warnings that are meant to be.
 * Each of these takes notes away and adds none.
 */
import type { HouseObject } from './schema.js'

/** The catalog type whose rules a thing takes: of a piece of one's own the one it names. */
export const actsAs = ({ type, as }: Pick<HouseObject, 'type' | 'as'>): string => as ?? type

/** Whether it is in anybody's way. A beam under the roof, a cable or a void over a room say that they are not. */
export const takesRoom = ({ solid }: Pick<HouseObject, 'solid'>): boolean => solid !== false

/** Whether two are parts of one building, which may touch and stand in each other. */
export const areOne = (a: Pick<HouseObject, 'group'>, b: Pick<HouseObject, 'group'>): boolean =>
  a.group !== undefined && a.group === b.group
