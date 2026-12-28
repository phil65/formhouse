/** The square: as large as the ten places around it need, each wide enough for a house. */
import type { P2 } from '../house/schema.js'
import { chance, cm, mm, towards } from './dice.js'
import type { Room } from './style.js'

/**
 * Around the square are ten places, 36 degrees apart. The ways take these, in the order of the file: one more way takes
 * one place and moves none of the others. The rest are plots.
 */
export const PLACES = 10
export const TAKEN = [0, 4, 8, 2, 6]

/** As wide as a place at the square is, where the style has no other wish; and the square that has room for ten. */
const WIDE = 10.6
const RADIUS = 18
/** Houses no deeper than this stand on level ground before the hills begin. */
const DEEP = 12.8

export interface Square {
  /** From its middle to the fronts, and so far the ground is level. */
  radius: number
  /** Between its neighbours each place has so much room. */
  wide: number
  /** From here on the ground may rise. */
  level: number
}

/** Fronts so wide, 36 degrees apart, have room for their roofs between them. */
export function squareFor({ wide: [narrow, broad], deep }: Room): Square {
  const wide = Math.min(broad, Math.max(narrow, WIDE))
  const radius = Math.max(RADIUS, cm((wide / 2 + 0.678) / Math.tan(Math.PI / PLACES) - 0.4))
  return { radius, wide, level: radius + 4 + Math.max(0, deep - DEEP) }
}

/** Where the first of the ten places is, in degrees. */
export const firstPlace = (seed: number): number => mm(360 * chance(seed, 'places'))

/** The paving reaches to the fronts around the square. */
export const paving = (seed: number, { radius, wide }: Square): P2[] =>
  Array.from({ length: PLACES }, (_, i) => {
    const [c, s] = towards(firstPlace(seed) + i * (360 / PLACES))
    const [r, half] = [radius + 0.5, wide / 2]
    return [
      [mm(c * r + s * half), mm(s * r - c * half)],
      [mm(c * r - s * half), mm(s * r + c * half)],
    ] as P2[]
  }).flat()
