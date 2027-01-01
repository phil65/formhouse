/** From where one sees all of a place. */
import { objectSize, partBoxes } from '../src/house/catalog.js'
import { liftOf } from '../src/house/place.js'
import { floorElevation } from '../src/house/plan.js'
import { roofTop, roofRaise } from '../src/house/tops.js'
import type { House } from '../src/house/schema.js'
import { corners as cornersOf } from '../src/scenery/box.js'
import { type Grown, heightAt } from '../src/scenery/index.js'

/** East, north and up, in metres. */
export type Point = readonly [number, number, number]
export interface Outlook {
  at: Point
  to: Point
}

/** Around the middle of a plot, and above the ground. */
const HOUSE = 7
function tallOf(house: House) {
  let high = 0
  for (const floor of house.floors) high = Math.max(high, floorElevation(house, floor.id) + floor.height)
  for (const roof of house.roofs) high = Math.max(high, roofTop(roof) + roofRaise(roof))
  for (const object of house.objects) {
    if (object.floor) continue
    const lift = liftOf(house, object)
    if (object.parts?.length) {
      for (const part of object.parts) for (const box of partBoxes(part)) high = Math.max(high, lift + box.max[2])
    } else high = Math.max(high, lift + objectSize(object)[2])
  }
  return high
}
/** Sides to look from, the first one that is not much worse than the best: the sun is in the south-west. */
const SIDES = [200, 160, 235, 125, 270, 90, 20, 340].map((degrees) => (degrees * Math.PI) / 180)

/** So much lower than its middle a picture has what one looks at, as a share of its height: over it is the sky. */
export const LOWER = 0.09

/** `ids`: the plots that count. The nearest point from which they are all in a picture of this shape. */
export function overview(grown: Grown, ids: ReadonlySet<string>, fov: number, aspect: number): Outlook {
  const plots = grown.plots.filter(({ id }) => ids.has(id))
  const spots = [...grown.square, ...plots.map(({ at }) => at)]
  const [xs, ys] = [spots.map(([x]) => x), spots.map(([, y]) => y)]
  const middle = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] as const
  const ground = heightAt(grown, [middle[0], middle[1]])
  const tall = Math.tan((fov * Math.PI) / 360) * 0.92
  const wide = tall * aspect
  // In a tall picture one looks down more, for the place to fill it; in a wide one there is a bit of sky.
  const down = ((aspect < 1 ? 38 : 19) * Math.PI) / 180
  const [cos, sin] = [Math.cos(down), Math.sin(down)]
  const corners = grown.square.flatMap(([x, y]) => {
    const low = heightAt(grown, [x, y]) - ground
    return [low, low + HOUSE].map((up) => [x - middle[0], y - middle[1], up] as const)
  })
  const houses = new Map(grown.houses.map((h) => [h.id, h]))
  for (const plot of plots) {
    const house = houses.get(plot.id)
    const low = plot.height - ground
    const top = low + (house ? tallOf(house.house) : 10)
    for (const [x, y] of cornersOf(house ?? plot))
      for (const z of [low, top]) corners.push([x - middle[0], y - middle[1], z])
  }
  const looks = SIDES.map((side) => {
    const [sx, sy] = [Math.sin(side), Math.cos(side)]
    const far = corners.map(([x, y, up]) => {
      const near = (x * sx + y * sy + HOUSE) * cos + up * sin
      const right = Math.abs(y * sx - x * sy) + HOUSE
      const above = up * cos - (x * sx + y * sy) * sin
      return near + Math.max(right / wide, above / tall / (1 + 2 * LOWER), -above / tall / (1 - 2 * LOWER))
    })
    return { far: Math.max(...far), way: [sx * cos, sy * cos, sin] as const }
  })
  const least = Math.min(...looks.map(({ far }) => far))
  const { far, way } = looks.find((one) => one.far < least * 1.12)!
  return {
    at: [middle[0] + way[0] * far, middle[1] + way[1] * far, ground + way[2] * far],
    to: [middle[0], middle[1], ground],
  }
}
