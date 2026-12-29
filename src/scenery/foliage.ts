/** How the trees of a place look: beside how many there are, that is all a file says about them. */
import { joined } from '../sandbox/words.js'

export const TREE_KINDS = ['simple', 'leafy'] as const
export const TREE_SEASONS = ['summer', 'autumn'] as const

/** What a file may say about its trees. */
export interface TreesSaid {
  /** How many; default what suits the ground. */
  count?: number
  /** `simple`: balls and cones, the default. `leafy`: crowns of leaves, for those with leaves and the firs. */
  kind?: (typeof TREE_KINDS)[number]
  /** Default summer. On a ground of snow it is winter. */
  season?: (typeof TREE_SEASONS)[number]
}
/** What of that is about their look; only what isn't usual. */
export interface Foliage {
  kind?: 'leafy'
  season?: 'autumn'
}

export const MOST_TREES = 400
const COUNT = `a whole number from 0 to ${MOST_TREES}`
const oneOf = (words: readonly string[]) => (v: unknown) =>
  words.includes(v as string) ? undefined : joined(words.map((word) => `"${word}"`))
export const treeKindFault = oneOf(TREE_KINDS)
export const treeSeasonFault = oneOf(TREE_SEASONS)

/** Of a number alone; what is wrong within the fields is said about each. */
export function treesFault(v: unknown): string | undefined {
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) return undefined
  if (typeof v !== 'number') return `${COUNT}, or fields such as { count: 60, kind: leafy }`
  return Number.isInteger(v) && v >= 0 && v <= MOST_TREES ? undefined : COUNT
}

export const treesOfFile = (said: number | TreesSaid = {}): TreesSaid =>
  typeof said === 'number' ? { count: said } : said

export function foliageOf({ kind, season }: TreesSaid): Foliage | undefined {
  if (kind !== 'leafy' && season !== 'autumn') return undefined
  return { ...(kind === 'leafy' && { kind }), ...(season === 'autumn' && { season }) }
}
