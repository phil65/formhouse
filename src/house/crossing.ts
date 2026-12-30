/** Doors, drawers and lids of one piece that go through each other when they are open. */
import { type Leaf, leavesOfThing, openAt } from './leaf.js'
import { depth } from './motion.js'
import type { House, HouseObject } from './schema.js'

/** Leaves may touch, and a door may lie in a rebate of the next one. */
const TOUCH = 0.01
/** Two that turn: tried from wide open down to where they are of little use, in twentieths of their way. */
const TWENTIETHS = 20
const LEAST = 10
/** Of a chest with many drawers as many as one reads. */
const MOST = 3

const deepest = (a: Leaf, b: Leaf, share: number): number => {
  const others = openAt(b, share)
  return Math.max(...openAt(a, share).flatMap((one) => others.map((other) => depth(one, other))))
}

/**
 * What is said about those that cross when both are wide open. What one meets on its way while the other is shut is not
 * told: a drawer behind a door comes out only when that is open.
 */
export function crossingProblems(house: House, piece: HouseObject): string[] {
  const leaves = leavesOfThing(house, piece).filter(({ blocks }) => blocks.length)
  const found = leaves.flatMap((a, i) =>
    leaves.slice(i + 1).flatMap((b) => {
      const allowed = Math.max(0, deepest(a, b, 0)) + TOUCH
      const crosses = (share: number) => deepest(a, b, share) > allowed
      if (!crosses(1)) return []
      return [`"${a.name}" and "${b.name}" go through each other when both are open${advice(a, b, crosses)}`]
    }),
  )
  const more = found.length - MOST
  return more > 0 ? [...found.slice(0, MOST), `${more} more pairs of doors and drawers do so, too`] : found
}

function advice(a: Leaf, b: Leaf, crosses: (share: number) => boolean): string {
  if (!a.hinge || !b.hinge) return ''
  const turns = [a.hinge.turn, b.hinge.turn]
  for (let i = TWENTIETHS - 1; i >= LEAST; i--) {
    const share = i / TWENTIETHS
    if (crosses(share)) continue
    const [one, other] = turns.map((turn) => Math.trunc((turn * share * 180) / Math.PI))
    return `: with turn ${one} and ${other} they don't`
  }
  return ''
}
