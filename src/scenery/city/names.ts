/** The ways of a city: how many there are, and what they are called. */
import type { Scenery } from '../schema.js'

export const AVENUES = { least: 2, most: 6, usual: 4 }
export const STREETS = { least: 2, most: 8, usual: 4 }

const ENDS = ['th', 'st', 'nd', 'rd']
const numbered = (count: number, what: string) =>
  Array.from({ length: count }, (_, i) => `${i + 1}${ENDS[i + 1] ?? 'th'} ${what}`)

/** `1st Avenue`, `2nd Avenue` … from the west, `1st Street` … from the south, where the file has no names. */
export function namesOf({ avenues = AVENUES.usual, streets = STREETS.usual }: NonNullable<Scenery['city']>): {
  avenues: string[]
  streets: string[]
} {
  return {
    avenues: typeof avenues === 'number' ? numbered(avenues, 'Avenue') : avenues,
    streets: typeof streets === 'number' ? numbered(streets, 'Street') : streets,
  }
}
