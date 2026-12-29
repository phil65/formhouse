/** What the things outside are called. */
import type { Way } from '../schema.js'

/** The lamps around the square; those along a way have its id before them. */
export const squareLamp = (n: number): string => `square-lamp-${n}`
export const wayLamp = ({ id }: Pick<Way, 'id'>, n: number): string => `${id}-lamp-${n}`
export const signpost = ({ id }: Pick<Way, 'id'>): string => `${id}-signpost`
export const bridge = ({ id }: Pick<Way, 'id'>): string => `${id}-bridge`
export const jetty = ({ id }: Pick<Way, 'id'>): string => `${id}-jetty`

/** Whether a change with this id is for all houses along a way: a thing with the same name comes first. */
export const isWayChange = (id: string, ways: readonly string[]): boolean => ways.includes(id) && !isThingId(id, [])
/** The benches of a park. */
export const parkBench = (block: string, n: number): string => `${block}-bench-${n}`

/** Whether something outside may have this id, whatever is there. */
export const isThingId = (id: string, ways: readonly Pick<Way, 'id'>[]): boolean =>
  /^(fountain|well|(bench|stall|field|square-lamp|rowboat|block-\d+-\d+-bench)-\d+)$/.test(id) ||
  ways.some(
    (way) =>
      [signpost, bridge, jetty].some((idOf) => id === idOf(way)) ||
      (id.startsWith(`${way.id}-lamp-`) && /-lamp-\d+$/.test(id)),
  )
