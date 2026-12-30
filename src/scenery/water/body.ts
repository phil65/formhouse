/** What the sea, a river and a lake have in common: how far one is from their shore, and how deep the ground is cut there. */
import { pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { aheadOf, corners, farFrom } from '../box.js'
import { nearestOn } from '../ground.js'
import type { Box, Water } from '../schema.js'

/** Metres above the square: one for all water of a place, so that a river can flow into the sea. */
export const LEVEL = -1.1
/** The same section of the quay for walking, paving and the grass at its edge. */
export const QUAY = { depth: 2, wide: 2.55, height: 0.045, lip: 0.42, cap: 0.14 }
/** The ground is drawn so far beyond the edge of the place, and all water with it. */
export const BEYOND = 280

export interface Body {
  /** As it is told; what it is made of comes later. */
  water: Omit<Water, 'surface' | 'level'>
  /** Metres from the shore into the water, less than 0 on land. Far away it is only less than any that matters. */
  into: (p: P2) => number
  /** Metres from the water at which the ground begins to go down. */
  bank: number
  /** Conservative bounds for testing many points against the banks of a river. */
  nearBank?: (p: P2, margin: number) => boolean
  /** How much lower the ground is than the land around, at so many metres into the water: 0 or less. */
  cut: (into: number) => number
  /** Metres from the water to anything that stands on its own. */
  clear: number
}

/** The four sides, as the direction one looks there. */
export const TOWARDS = { north: [0, 1], east: [1, 0], south: [0, -1], west: [-1, 0] } as const satisfies Record<
  string,
  P2
>

/** A place turned so that the first number goes this way, and the second one to its left; and back. */
export const seenTowards = ([x, y]: P2, [ox, oy]: P2): P2 => [x * ox + y * oy, y * ox - x * oy]
export const fromTowards = ([ahead, left]: P2, [ox, oy]: P2): P2 => [
  ahead * ox - left * oy + 0,
  ahead * oy + left * ox + 0,
]

/** Whether a box comes nearer to the water than what stands there may, and so much more. */
export function isTooNear({ water: { outline }, clear }: Body, box: Box, more: number): boolean {
  const far = clear + more
  const radius = far + box.half[0] + box.half[1]
  const [w, s, e, n] = [box.at[0] - radius, box.at[1] - radius, box.at[0] + radius, box.at[1] + radius]
  // Its edges, not only its corners: beyond the ground these are far apart.
  return (
    outline.some((a, i) => {
      const b = outline[i + 1] ?? outline[0]!
      if ((a[0] < w && b[0] < w) || (a[0] > e && b[0] > e) || (a[1] < s && b[1] < s) || (a[1] > n && b[1] > n))
        return false
      if (farFrom(box, a) < far || corners(box).some((p) => nearestOn([a, b], p).far < far)) return true
      const ahead = aheadOf(box, a, [b[0] - a[0], b[1] - a[1]])
      return ahead !== undefined && ahead <= 1
    }) || pointInPolygon(box.at, outline)
  )
}
