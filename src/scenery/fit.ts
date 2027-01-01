/** What of a house lies where on the plan: its walls, and all that is seen of it from outside. */
import { buildingRect } from '../house/building.js'
import { objectSize, partBoxes, partsSize } from '../house/catalog.js'
import { expanded } from '../house/expand.js'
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

const cornersIn = ([w, s, e, n]: Rect): P2[] => [
  [w, s],
  [e, n],
]

const outerOf = ({ floors }: House) => floors.flatMap(({ walls }) => walls.filter((wall) => wall.exterior))

/** Of a house without any walls, such as a tent: the outlines of its rooms, storey by storey. */
const roomsOf = ({ floors }: House): P2[] =>
  floors.some(({ walls }) => walls.length) ? [] : floors.flatMap(({ rooms }) => rooms.flatMap(({ outline }) => outline))

/** Of a shell without walls or rooms: the corners of its outside custom parts. */
const shellCornersOf = ({ floors, objects }: House): P2[] =>
  floors.some(({ walls, rooms }) => walls.length || rooms.length)
    ? []
    : objects
        .filter((object) => object.floor === undefined && object.type === 'custom' && object.parts?.length)
        .flatMap(cornersOf)

/** The rectangle around the outer walls of a house, or without any around its rooms or shell parts. */
export function wallsOf(house: House): Rect {
  const outer = outerOf(house)
  if (outer.length) return bounds(facesOf(outer)).map(mm) as Rect
  const rooms = roomsOf(house)
  return bounds(rooms.length ? rooms : shellCornersOf(house)).map(mm) as Rect
}

/** What a house may stick out of its plot: a step, a gutter, a bay on the street. */
const SLACK = 0.5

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

/** The corners of what it covers, seen from above; the crown of a tree may hang over the edge as far again as the rest. */
function aroundOf(object: HouseObject): P2[] {
  if (object.type !== 'tree' && object.type !== 'parasol') return footprint(object)
  const [w, d, h] = objectSize(object)
  const size = [w - 2 * SLACK, d - 2 * SLACK, h].map((n) => Math.max(0.1, n)) as [number, number, number]
  return footprint({ ...object, type: 'custom', size, rotation: 0 })
}

/** Whole pieces of the catalog have some 2000 triangles, a part or a window 50 to 200. */
const PIECE = 30
/** The fullest house of the styles that come along has less than two thirds of it. */
const MOST = 1500

const mirrors = { x: 2, y: 2, xy: 4 }

/** A furnished house of the largest ones has a quarter of it. */
const MOST_INSIDE = 24_000

/** More than can be drawn for each of a hundred houses; nothing when it is all right. */
const tooFull = (house: House): string | undefined =>
  fuller({ ...house, objects: house.objects.filter(({ floor }) => floor === undefined) }, MOST) ??
  // What is within is only drawn in a house one goes into.
  fuller(house, MOST_INSIDE)

function fuller({ floors, roofs, objects, scene }: House, most: number): string | undefined {
  const parts = objects.flatMap(({ parts }) => parts ?? []).flatMap(expanded)
  const pieces =
    objects.filter(({ type }) => type !== 'custom').length +
    parts.reduce((n, { piece, mirror }) => n + (piece ? (mirror ? mirrors[mirror] : 1) : 0), 0)
  const plain = parts.reduce((n, { piece, mirror }) => n + (piece ? 0 : mirror ? mirrors[mirror] : 1), 0)
  const rest = [...floors.flatMap(({ walls, rooms }) => [...walls, ...rooms, ...walls.flatMap((w) => w.openings)])]
  const all =
    pieces * PIECE + plain + rest.length + roofs.flatMap(({ items }) => [0, ...items]).length + scene.zones.length
  if (all <= most) return undefined
  return `it holds too much: ${all} walls, openings, parts and so on, at most ${most}; a whole piece like a tree counts as ${PIECE}`
}

/** The walls say where a house is, or its rooms or shell parts when it has none. */
export const wallless = (house: House): string | undefined =>
  outerOf(house).length || roomsOf(house).length || shellCornersOf(house).length
    ? undefined
    : 'it has no outer walls: walls with exterior: true, or for a tent and the like none at all and a room'

/** Why a house without errors can't stand on a plot. */
export const misfit = (house: House, plot: StylePlot): string | undefined =>
  wallless(house) ?? tooFull(house) ?? tooLarge(house, plot)

/** What reaches beyond the plot, the part that does so most; nothing when the house has room there. */
function tooLarge(house: House, { wide, deep }: StylePlot): string | undefined {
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
    note(`roof "${roof.id}" with its overhang`, cornersIn(roofFootprint(roof)))
  }
  for (const { id, outline } of house.scene.zones) note(`zone "${id}"`, outline)
  for (const { id, outline } of house.floors.flatMap(({ rooms }) => rooms)) note(`room "${id}"`, outline)
  const building = buildingRect(house)
  if (building) note('its building', cornersIn(building))
  for (const object of house.objects) {
    // Going through all parts takes a while, and few pieces are at the edge.
    const around = aroundOf(object)
    if (over(around)[1] > most) note(`object "${object.id}"`, object.parts?.length ? cornersOf(object) : around)
  }
  return said
}
