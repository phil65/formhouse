/** Rectangles that stand at any angle on the plan. */
import type { P2, Rect } from '../house/schema.js'
import { reach, towards } from './dice.js'
import type { Box, Plot } from './schema.js'

export const isAtSquare = (plot: Plot) => !plot.way && !plot.site && !plot.free

/** A point as the box sees it: from its middle, to its right-hand side (east at rotation 0) and to its back. */
export function seenFrom({ at, rotation }: Box, [x, y]: P2): P2 {
  const [c, s] = towards(rotation)
  const [dx, dy] = [x - at[0], y - at[1]]
  return [dx * c + dy * s, dy * c - dx * s]
}

/** The other way round. */
export function onPlan({ at, rotation }: Pick<Box, 'at' | 'rotation'>, [x, y]: P2): P2 {
  const [c, s] = towards(rotation)
  return [at[0] + x * c - y * s, at[1] + x * s + y * c]
}

export function corners(box: Box): P2[] {
  const [w, d] = box.half
  return (
    [
      [-w, -d],
      [w, -d],
      [w, d],
      [-w, d],
    ] as P2[]
  ).map((p) => onPlan(box, p))
}

/** How far a point is from the box, 0 in it. */
export function farFrom(box: Box, point: P2): number {
  const [x, y] = seenFrom(box, point)
  return reach(Math.max(0, Math.abs(x) - box.half[0]), Math.max(0, Math.abs(y) - box.half[1]))
}

/** Whether two come closer than `gap`: seen from one of them, the other is on no side of it. */
export function meet(a: Box, b: Box, gap = 0): boolean {
  if (reach(a.at[0] - b.at[0], a.at[1] - b.at[1]) > reach(...a.half) + reach(...b.half) + gap) return false
  return [
    [a, b],
    [b, a],
  ].every(([one, other]) => {
    const seen = corners(other!).map((p) => seenFrom(one!, p))
    return ([0, 1] as const).every((k) => {
      const side = seen.map((p) => p[k])
      return Math.min(...side) < one!.half[k] + gap && Math.max(...side) > -one!.half[k] - gap
    })
  })
}

/** How far one gets from a point in a direction before the box, or nothing when one passes it. */
export function aheadOf(box: Box, from: P2, [dx, dy]: P2): number | undefined {
  const p = seenFrom(box, from)
  const q = seenFrom(box, [from[0] + dx, from[1] + dy])
  let [near, far] = [0, Infinity]
  for (const k of [0, 1] as const) {
    const [start, step] = [p[k], q[k] - p[k]]
    if (Math.abs(step) < 1e-9) {
      if (Math.abs(start) > box.half[k]) return undefined
      continue
    }
    const [a, b] = [(-box.half[k] - start) / step, (box.half[k] - start) / step]
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
  }
  return near <= far ? near : undefined
}

/** The middle of a place, where its houses are. */
export interface Core {
  /** How far a point is outside of it. */
  off(p: P2): number
  /** How far it goes in one of the four directions. */
  out(to: P2): number
  /** What comes past it may bend around it. */
  isRound: boolean
}

export const roundCore = (radius: number): Core => ({
  off: (p) => reach(...p) - radius,
  out: () => radius,
  isRound: true,
})

export const rectCore = ([west, south, east, north]: Rect): Core => ({
  off: ([x, y]) => reach(Math.max(0, west - x, x - east), Math.max(0, south - y, y - north)),
  out: ([x, y]) => (x ? (x > 0 ? east : -west) : y > 0 ? north : -south),
  isRound: false,
})
