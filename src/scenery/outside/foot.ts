/** Where a thing touches the ground: a signpost does so at one end of itself. */
import { partBoxes } from '../../house/catalog.js'
import type { Part, Rect } from '../../house/schema.js'

/** What of it is no higher than this stands on the ground. */
const LOW = 0.1

/** In its own coordinates, from above; the middle of a thing that hangs in the air. */
export function footOf(parts: readonly Part[]): Rect {
  const boxes = parts.flatMap(partBoxes).filter(({ min }) => min[2] < LOW)
  if (!boxes.length) return [0, 0, 0, 0]
  const [west, south] = [0, 1].map((k) => Math.min(...boxes.map(({ min }) => min[k]!)))
  const [east, north] = [0, 1].map((k) => Math.max(...boxes.map(({ max }) => max[k]!)))
  return [west!, south!, east!, north!]
}
