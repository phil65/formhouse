/** Balconies and roof terraces: rooms without walls, with a railing where nothing else is. */
import { pointInPolygon, wallDirection, wallLength } from '../house/plan.js'
import type { Floor, P2, Rect, Room } from '../house/schema.js'
import type { Materials } from './types.js'
import { inRect } from './context.js'
import { type Builder, rod } from './geometry.js'

const HIGH = 1
const STEEL = '#4b4f52'

/** Whether something stands at this edge: a wall, another room, or the neighbours. */
function closed(floor: Floor, room: Room, block: Rect | undefined, [x, y]: P2, [ox, oy]: P2): boolean {
  const beyond: P2 = [x + ox * 0.1, y + oy * 0.1]
  if (floor.rooms.some((other) => other !== room && pointInPolygon(beyond, other.outline))) return true
  if (block && inRect(beyond, block, -0.02)) return true
  return floor.walls.some((wall) => {
    const [dx, dy] = wallDirection(wall)
    const [px, py] = [x - wall.from[0], y - wall.from[1]]
    const along = px * dx + py * dy
    return Math.abs(px * -dy + py * dx) < wall.thickness / 2 + 0.05 && along > -0.05 && along < wallLength(wall) + 0.05
  })
}

export function buildBalcony(
  b: Builder,
  lib: Materials,
  floor: Floor,
  room: Room,
  elevation: number,
  underside: number,
  block: Rect | undefined,
): void {
  const slab = lib.get('#cfccc4')
  const steel = lib.get(STEEL)
  room.outline.forEach((p, i) => {
    const q = room.outline[(i + 1) % room.outline.length]!
    const length = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (length < 0.05) return
    const [dx, dy] = [(q[0] - p[0]) / length, (q[1] - p[1]) / length]
    // Counter-clockwise: outside is on the right.
    const out: P2 = [dy, -dx]
    b.strip(p, q, underside, elevation, slab, out)
    const at = (s: number): P2 => [p[0] + dx * s - out[0] * 0.05, p[1] + dy * s - out[1] * 0.05]
    const cells = Math.max(1, Math.round(length / 0.11))
    const free = Array.from({ length: cells }, (_, k) => {
      const s = ((k + 0.5) * length) / cells
      return !closed(floor, room, block, [p[0] + dx * s, p[1] + dy * s], out)
    })
    for (let k = 0; k < cells; k++) {
      if (!free[k]) continue
      let end = k
      while (free[end + 1]) end++
      const [from, to] = [(k * length) / cells, ((end + 1) * length) / cells]
      for (const z of [0.09, HIGH]) {
        const radius = z === HIGH ? 0.024 : 0.012
        rod(b, [...at(from), elevation + z], [...at(to), elevation + z], radius, steel, { sides: 6 })
      }
      for (let j = k; j <= end + 1; j++) {
        const s = (j * length) / cells
        const post = j === k || j === end + 1 || (j - k) % 12 === 0
        const foot = elevation + (post ? 0 : 0.09)
        rod(b, [...at(s), foot], [...at(s), elevation + HIGH], post ? 0.02 : 0.007, steel, { sides: post ? 6 : 4 })
      }
      k = end
    }
  })
}
