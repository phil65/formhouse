/** What the sea, a river and a lake have in common: how far one is from their shore, and how deep the ground is cut there. */
import { pointInPolygon } from '../../house/plan.js'
import type { P2 } from '../../house/schema.js'
import { aheadOf, corners, farFrom } from '../box.js'
import { reach } from '../dice.js'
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
  const pts = corners(box)
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!
    const b = outline[(i + 1) % outline.length]!
    if (
      Math.max(a[0], b[0]) < box.at[0] - radius ||
      Math.min(a[0], b[0]) > box.at[0] + radius ||
      Math.max(a[1], b[1]) < box.at[1] - radius ||
      Math.min(a[1], b[1]) > box.at[1] + radius
    )
      continue
    if (farFrom(box, a) < far) return true
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const hit = aheadOf(box, a, [dx, dy])
    if (hit !== undefined && hit <= 1) return true
    const len2 = dx * dx + dy * dy
    for (const [x, y] of pts) {
      const t = len2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2)) : 0
      if (reach(x - a[0] - dx * t, y - a[1] - dy * t) < far) return true
    }
  }
  return pointInPolygon(box.at, outline)
}
