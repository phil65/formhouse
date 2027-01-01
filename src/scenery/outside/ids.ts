/** What the things outside are called. */
import type { P2 } from '../../house/schema.js'
import type { Way } from '../schema.js'

/** The lamps around the square; those along a way have its id before them. */
export const squareLamp = (n: number): string => `square-lamp-${n}`
export const wayLamp = ({ id }: Pick<Way, 'id'>, n: number): string => `${id}-lamp-${n}`
export const signpost = ({ id }: Pick<Way, 'id'>): string => `${id}-signpost`
export const bridge = ({ id }: Pick<Way, 'id'>): string => `${id}-bridge`
export const jetty = ({ id }: Pick<Way, 'id'>): string => `${id}-jetty`
export const secondJetty = (way: Pick<Way, 'id'>): string => jetty(way) + '-2'

/** Whether a change with this id is for all houses along a way: a thing with the same name comes first. */
export const isWayChange = (id: string, ways: readonly string[]): boolean => ways.includes(id) && !isThingId(id, [])
/** The benches of a park. */
export const parkBench = (block: string, n: number): string => `${block}-bench-${n}`
/** A car beyond the last ways of a city. */
export const parkedCar = (n: number): string => `outskirts-car-${n}`
export const isParked = (id: string): boolean => /^outskirts-car-\d+$/.test(id)

/** What stands along the ways. */
export const STREET_KINDS = ['trafficlight', 'car', 'hydrant', 'mailbox', 'busstop', 'newsstand'] as const
export type StreetKind = (typeof STREET_KINDS)[number]
export const streetThing = ({ id }: Pick<Way, 'id'>, kind: StreetKind, n: number): string => `${id}-${kind}-${n}`
const ALONG = new RegExp(`^-(bridge|lamp|${STREET_KINDS.join('|')})-\\d+$`)

/** Whether something outside may have this id, whatever is there. */
export const isThingId = (id: string, ways: readonly Pick<Way, 'id'>[], garden = false): boolean =>
  (garden && /^(swing|shed|shops)-\d+$/.test(id)) ||
  /^(fountain|well|(bench|stall|field|square-lamp|rowboat|barge|outskirts-car|block-\d+-\d+-bench)-\d+)$/.test(id) ||
  ways.some(
    (way) =>
      [signpost, bridge, jetty, secondJetty].some((idOf) => id === idOf(way)) ||
      (id.startsWith(way.id) && ALONG.test(id.slice(way.id.length))),
  )

/** Conservative half-extents `[width/2, depth/2]` in metres for known outside pieces. */
export function thingHalf(from: string, options?: Record<string, number | string | boolean>): P2 {
  switch (from) {
    case 'busstop': {
      if (options?.shelter === 'none') return [0.3, 0.3]
      const width =
        typeof options?.shelterWidth === 'number' && Number.isFinite(options.shelterWidth)
          ? Math.max(2.4, Math.min(5, options.shelterWidth))
          : 3.6
      const depth =
        typeof options?.shelterDepth === 'number' && Number.isFinite(options.shelterDepth)
          ? Math.max(1, Math.min(1.8, options.shelterDepth))
          : 1.3
      return [width / 2 + 0.1, depth / 2 + 0.1]
    }
    case 'newsstand':
      return [1.45, 1.05]
    case 'fountain':
      return [1.45, 1.45]
    case 'bench':
      return [0.95, 0.45]
    case 'mailbox':
      return [0.35, 0.35]
    case 'hydrant':
      return [0.28, 0.28]
    case 'stall':
      return [1.4, 1.0]
    case 'well':
      return [1.2, 1.2]
    case 'signpost':
      return [0.7, 0.3]
    default:
      return [0.6, 0.6]
  }
}
