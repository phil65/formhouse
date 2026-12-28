/** What of a house lies where on the plan: its walls, and all that is seen of it from outside. */
import { partBoxes, partsSize } from '../house/catalog.js'
import { footprint } from '../house/place.js'
import { bounds } from '../house/plan.js'
import { roofFootprint } from '../house/roof.js'
import type { House, HouseObject, P2, Rect, Wall } from '../house/schema.js'
import { cm, mm, reach, towards } from './dice.js'
import type { StylePlot } from './style.js'

const facesOf = (walls: readonly Wall[]): P2[] =>
  walls.flatMap(({ from, to, thickness }): P2[] => {
    const long = reach(to[0] - from[0], to[1] - from[1]) || 1
    // Half as thick, along the wall and across it.
    const [x, y] = [to[0] - from[0], to[1] - from[1]].map((n) => (n / long) * (thickness / 2)) as P2
    return [-1, 1].flatMap((side): P2[] => [
      [from[0] - x - y * side, from[1] - y + x * side],
      [to[0] + x - y * side, to[1] + y + x * side],
    ])
  })

const outerOf = ({ floors }: House) => floors.flatMap(({ walls }) => walls.filter((wall) => wall.exterior))

/** The rectangle around the outer walls of a house. */
export const wallsOf = (house: House): Rect => bounds(facesOf(outerOf(house))).map(mm) as Rect

/** The corners of the parts of a piece, which may reach less far than the rectangle around its middle. */
function cornersOf({ parts = [], size, position, rotation }: HouseObject): P2[] {
  const natural = partsSize(parts)
  const [sx, sy] = [0, 1].map((i) => (size ?? natural)[i]! / natural[i]!) as P2
  const [c, s] = towards(rotation)
  return parts
    .flatMap(partBoxes)
    .flatMap(({ min, max }): P2[] => [min, [max[0], min[1]], max, [min[0], max[1]]].map(([x, y]) => [x! * sx, y! * sy]))
    .map(([x, y]) => [position[0] + x * c - y * s, position[1] + x * s + y * c])
}

/** What a house may stick out of its plot: a step, a gutter, a bay on the street. */
const SLACK = 0.5

/** What reaches beyond the plot, the part that does so most; nothing when the house has room there. */
export function tooLarge(house: House, { wide, deep }: StylePlot): string | undefined {
  let most = SLACK
  let said: string | undefined
  const over = (points: P2[]) => {
    const [w, s, e, n] = bounds(points)
    const far = { left: -w, front: -s, right: e - wide, back: n - deep }
    return Object.entries(far).sort(([, a], [, b]) => b - a)[0]!
  }
  const note = (what: string, points: P2[]) => {
    const [side, far] = over(points)
    if (far <= most) return
    most = far
    said = `${what} reaches ${cm(far)} m beyond the ${side} of its plot: x is from 0 to plot.wide, y from 0 at the front to plot.deep`
  }
  for (const wall of house.floors.flatMap(({ walls }) => walls)) note(`wall "${wall.id}"`, facesOf([wall]))
  for (const roof of house.roofs) {
    const [w, s, e, n] = roofFootprint(roof)
    note(`roof "${roof.id}" with its overhang`, [
      [w, s],
      [e, n],
    ])
  }
  for (const { id, outline } of house.scene.zones) note(`zone "${id}"`, outline)
  for (const object of house.objects) {
    // Going through all parts takes a while, and few pieces are at the edge.
    const around = footprint(object)
    if (over(around)[1] > most) note(`object "${object.id}"`, object.parts?.length ? cornersOf(object) : around)
  }
  return said
}
