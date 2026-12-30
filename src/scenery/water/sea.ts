/** A sea on one side: a wavy shore, before it a beach that goes down gently. */
import type { P2 } from '../../house/schema.js'
import type { Core } from '../box.js'
import { bumps, mm } from '../dice.js'
import { HORIZON, STEP } from '../ground.js'
import { type Body, fromTowards, LEVEL, seenTowards, TOWARDS } from './body.js'
import type { Side } from './words.js'

/** From the houses around the square to the water, and from there to the edge of the place, at least. */
const BEACH = 14
const OPEN = 12
/** Where the ground begins to go down, and how deep it is at most. */
const BANK = 26
const DEEPEST = 5

/** Its cut on the land is a part of a parabola, which goes on under water as steep as it is there. */
const cut = (into: number): number => {
  if (into <= -BANK) return 0
  const share = (into + BANK) / BANK
  return into <= 0 ? LEVEL * share * share : LEVEL - Math.min(DEEPEST, 0.085 * into + 0.0012 * into * into)
}

/** Nothing where the place is too small. `core`: what it leaves alone. */
export function seaAt(side: Side, { seed, size, core }: { seed: number; size: number; core: Core }): Body | undefined {
  const half = size / 2
  const to = TOWARDS[side]
  const ring = core.out(to)
  const room = half - OPEN - ring - BEACH
  if (room < 2) return undefined
  const wavy = Math.min(10, room / 2)
  const middle = Math.min(half - OPEN - wavy, Math.max(ring + BEACH + wavy, half / 2))
  const [large, small] = [bumps(70, seed, 'shore'), bumps(24, seed, 'shore', 2)]
  /** How far the shore is from the middle of the place, at so many metres to the left of the direction to the sea. */
  const shore = (left: number) => {
    const at = Math.min(half, Math.max(-half, left))
    return mm(middle + wavy * (1.5 * (large(at, 0) - 0.5) + 0.5 * (small(at, 0) - 0.5)))
  }
  const count = Math.round(size / STEP)
  const along = Array.from({ length: count + 1 }, (_, i) => mm(half - (i / count) * size))
  // To the horizon on all sides: beside the place it goes on along the edge of the land.
  const outer = half + HORIZON
  const line = [outer, ...along, -outer].map((left): P2 => [shore(left), left])
  const all: P2[] = [...line, [outer, -outer], [outer, outer]]
  return {
    water: { id: 'sea', kind: 'sea', outline: all.map((p) => fromTowards(p, to)), side },
    into: (p) => {
      const [ahead, left] = seenTowards(p, to)
      return ahead - shore(left)
    },
    nearBank: (p, margin) => p[0] * to[0] + p[1] * to[1] >= middle - wavy - BANK - margin - 0.001,
    bank: BANK,
    cut,
    clear: 9,
  }
}
