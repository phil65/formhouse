/** What stands outside but belongs to the house itself. */
import { footprint } from './place.js'
import { pointInPolygon, wallLength, wallPoint } from './plan.js'
import type { House, HouseObject } from './schema.js'

/** As near to a wall as this a piece belongs to it. */
const NEAR = 0.4
/** Between two looks at a wall. */
const STEP = 0.3

/** Whether a piece outside stands at the house or around it: a frame of beams, a whole front, a porch. */
export function isAtHouse({ floors }: House, object: HouseObject): boolean {
  const outline = footprint(object, NEAR)
  return floors.some(({ walls }) =>
    walls.some((wall) => {
      if (!wall.exterior) return false
      const length = wallLength(wall)
      const count = Math.ceil(length / STEP)
      return Array.from({ length: count + 1 }, (_, i) => wallPoint(wall, (length * i) / count)).some((point) =>
        pointInPolygon(point, outline),
      )
    }),
  )
}
