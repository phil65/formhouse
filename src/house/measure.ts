/** Measuring between two points that were tapped: what people mean, not where exactly they hit. */
import { floorElevation, wallDirection } from './plan.js'
import type { House, P2, P3 } from './schema.js'

/** Near a wall its face is meant. */
const NEAR = 0.15

/** A point on a floor drawn to the faces of the walls beside it; in a corner to both. */
export function atWalls(house: House, floorId: string | undefined, point: P3): P3 {
  const floor = house.floors.find((f) => f.id === floorId)
  if (!floor || point[2] < floorElevation(house, floor.id) - 0.1) return point
  let [x, y] = point
  for (const wall of floor.walls) {
    const [dx, dy] = wallDirection(wall)
    const [px, py] = [x - wall.from[0], y - wall.from[1]]
    const along = px * dx + py * dy
    const length = Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1])
    if (along < -NEAR || along > length + NEAR) continue
    const off = -px * dy + py * dx
    const face = (Math.sign(off) || 1) * (wall.thickness / 2)
    if (Math.abs(off - face) > NEAR) continue
    x += -dy * (face - off)
    y += dx * (face - off)
  }
  return [x, y, point[2]]
}

/** The second point so that the line is level, upright, or straight along the house when it nearly is. */
export function straight(from: P3, to: P3): P3 {
  const [dx, dy, dz] = to.map((n, i) => n - from[i]!) as P3
  const flat = Math.hypot(dx, dy)
  if (Math.abs(dz) > 4 * flat) return [from[0], from[1], to[2]]
  const level = Math.abs(dz) < flat / 4 ? from[2] : to[2]
  const slim = Math.tan((4 * Math.PI) / 180)
  if (Math.abs(dy) < Math.abs(dx) * slim) return [to[0], from[1], level]
  if (Math.abs(dx) < Math.abs(dy) * slim) return [from[0], to[1], level]
  return [to[0], to[1], level]
}

export const distance = (a: P3 | P2, b: P3 | P2): number => Math.hypot(...a.map((n, i) => n - b[i]!))
