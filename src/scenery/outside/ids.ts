/** What the things outside are called. */
import type { Way } from '../schema.js'

/** The lamps around the square; those along a way have its id before them. */
export const squareLamp = (n: number): string => `square-lamp-${n}`
export const wayLamp = ({ id }: Pick<Way, 'id'>, n: number): string => `${id}-lamp-${n}`
export const signpost = ({ id }: Pick<Way, 'id'>): string => `${id}-signpost`

/** Whether something outside may have this id, whatever is there. */
export const isThingId = (id: string, ways: readonly Pick<Way, 'id'>[]): boolean =>
  /^(fountain|well|(bench|stall|field|square-lamp)-\d+)$/.test(id) ||
  ways.some((way) => id === signpost(way) || (id.startsWith(`${way.id}-lamp-`) && /-lamp-\d+$/.test(id)))
