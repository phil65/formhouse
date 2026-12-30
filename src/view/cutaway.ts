/** What in front of the walls is cut open with them when one looks into a storey. */
import { isAtHouse } from '../house/at-house.js'
import { floorElevation } from '../house/plan.js'
import { CUT_HEIGHT, type House, type HouseObject, type View } from '../house/schema.js'

/** How high above the ground a thing is cut in this view; undefined for what stays whole, such as trees and all within. */
export function cutOf(house: House, object: HouseObject, view: View): number | undefined {
  if (object.floor !== undefined || !object.parts?.length) return undefined
  if (!house.floors.some(({ id }) => id === view) || !isAtHouse(house, object)) return undefined
  return floorElevation(house, view) + CUT_HEIGHT
}
