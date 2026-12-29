/** A lake: round, with an uneven shore. */
import type { P2 } from '../../house/schema.js'
import { chance, mm, reach, towards } from '../dice.js'
import { type Body, LEVEL } from './body.js'

const BANK = 4.5
const DEEPEST = 2.4
/** Points around it. */
const POINTS = 40
/** Its bays: how often around, and how far they go, as shares of its size. */
const BAYS = [
  [2, 0.13],
  [3, 0.07],
  [5, 0.03],
] as const
/** It reaches no further than this from its middle, as a share of its size. */
export const WIDEST = 1.23

const cut = (into: number): number => {
  if (into <= -BANK) return 0
  const share = (into + BANK) / BANK
  return into <= 0 ? LEVEL * share * (0.4 + 0.6 * share) : LEVEL - Math.min(DEEPEST, 0.36 * into)
}

export function lakeAt(middle: P2, wide: number, name: string | undefined, seed: number): Body {
  const turns = BAYS.map(([n]) => 360 * chance(seed, 'lake', 'bay', n))
  const radius = (degrees: number) =>
    mm(wide * BAYS.reduce((sum, [n, far], i) => sum + far * towards(n * degrees + turns[i]!)[0], 1))
  const outline = Array.from({ length: POINTS }, (_, i): P2 => {
    const degrees = (i * 360) / POINTS
    const [c, s] = towards(degrees)
    const r = radius(degrees)
    return [mm(middle[0] + c * r), mm(middle[1] + s * r)]
  })
  return {
    water: { id: 'lake', kind: 'lake', ...(name !== undefined && { name }), outline },
    into: ([x, y]) => {
      const [dx, dy] = [x - middle[0], y - middle[1]]
      const far = reach(dx, dy)
      // Far away its bays don't matter.
      if (far > 4 * wide + 60) return wide * WIDEST - far
      return radius((Math.atan2(dy, dx) * 180) / Math.PI) - far
    },
    bank: BANK,
    cut,
    clear: 5,
  }
}
