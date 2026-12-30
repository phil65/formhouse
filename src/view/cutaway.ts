/** What in front of the walls is cut open with them when one looks into a storey. */
import { footprint } from '../house/place.js'
import { floorElevation, pointInPolygon, wallLength, wallPoint } from '../house/plan.js'
import { CUT_HEIGHT, type House, type HouseObject, type View } from '../house/schema.js'

/** As near to a wall as this a piece belongs to it. */
const NEAR = 0.4
/** Between two looks at a wall. */
const STEP = 0.3

/** Whether a piece outside stands at the house or around it: a frame of beams, a whole front, a porch. */
function isAtHouse({ floors }: House, object: HouseObject): boolean {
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

/** How high above the ground a thing is cut in this view; undefined for what stays whole, such as trees and all within. */
export function cutOf(house: House, object: HouseObject, view: View): number | undefined {
  if (object.floor !== undefined || !object.parts?.length) return undefined
  if (!house.floors.some(({ id }) => id === view) || !isAtHouse(house, object)) return undefined
  return floorElevation(house, view) + CUT_HEIGHT
}
