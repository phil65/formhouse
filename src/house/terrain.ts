/** Where one can stand in a whole house and around it: a grid for each storey, and the stairs that join them. */
import { objectSize } from './catalog.js'
import { stepOffs } from './blocked.js'
import { buildingRect } from './building.js'
import type { Column } from './filled.js'
import { Grid, REACH } from './grid.js'
import { isFlight } from './meant.js'
import { liftOf } from './place.js'
import {
  bounds,
  floorElevation,
  groundsOf,
  pointInPolygon,
  roomAt,
  streetFloor,
  wallDirection,
  wallLength,
  wallPoint,
} from './plan.js'
import type { Floor, House, HouseObject, Opening, P2, Rect, Wall } from './schema.js'
import { isStairs, wayUp } from './stairs.js'
import { AT_DOOR, obstaclesOf } from './ways.js'

/** How far around the house, and around what is asked for, somebody walks outside. */
const AROUND = 5
/** On each side of a door the shoulders need less than what one keeps from a wall. */
const SHOULDER = 0.12
/** So near to the height of a storey stairs in the garden have to end. */
const LANDING = 0.6
/** What frames a door reaches so far before it. */
const BEFORE = 0.5
/** Beside the last step, from its middle. */
const ASIDE = 1
/** Onto what is outside and not higher than the floor of the house one steps: it leads to a door. */
const DOORSTEP = 0.1

/** One storey; that at the street has the garden around it. */
export interface Layer {
  /** None in a garden without a house. */
  floor: Floor | undefined
  isStreet: boolean
  grid: Grid
  free: Uint8Array
  /** What of the things is in the way. */
  things: { object: HouseObject; column: Column }[]
  /** Its first square among those of all storeys. */
  first: number
}

/** Stairs, from a square of a storey to one of the next. */
export interface Climb {
  stairs: HouseObject
  low: number
  high: number
}

export interface Terrain {
  layers: Layer[]
  climbs: Climb[]
}

export const isWalkedThrough = ({ type, sill }: Opening): boolean => type !== 'window' && sill < 0.3

export interface Look {
  /** Outside it reaches so far. */
  spots?: readonly P2[]
  /** As if nothing stood there; the stairs still lead up. */
  empty?: boolean
  /** The whole plot, not only what is near the house: takes longer. */
  wide?: boolean
}

export function terrainOf(house: House, look: Look = {}): Terrain {
  const street = streetFloor(house)
  const floors: (Floor | undefined)[] = house.floors.length ? house.floors : [undefined]
  let first = 0
  const layers = floors.map((floor) => {
    const layer = layerOf(house, floor, floor === street, look)
    const placed = { ...layer, first }
    first += layer.grid.count
    return placed
  })
  const climbs = house.objects.flatMap((stairs): Climb[] => {
    if (!isFlight(stairs)) return []
    const isOutside = stairs.floor === undefined
    const at = layers.findIndex((layer) => (isOutside ? layer.isStreet : layer.floor?.id === stairs.floor))
    const top = liftOf(house, stairs) + objectSize(stairs)[2]
    const low = layers[at]
    const high = isOutside
      ? layers.find(({ floor }, i) => i > at && Math.abs(floorElevation(house, floor!.id) - top) < LANDING)
      : layers[at + 1]
    if (!low || !high) return []
    const [foot, head] = stepOffs(stairs)
    const line = wayUp(stairs)
    const [a, b] = [squareAt(low, foot, line[1]!), squareAt(high, head, line.at(-2)!)]
    return a === undefined || b === undefined ? [] : [{ stairs, low: a, high: b }]
  })
  return { layers, climbs }
}

/** Where one steps off stairs: straight on, or to the side where a wall is before the last step. */
function squareAt({ floor, grid, free, first }: Layer, beyond: P2[], end: P2): number | undefined {
  const open = new Uint8Array(grid.count)
  const reach = AT_DOOR + 1.2
  for (const i of grid.within([end[0] - reach, end[1] - reach, end[0] + reach, end[1] + reach]))
    if (free[i] && !isWalledOff(floor, end, grid.at(i))) open[i] = 1
  for (const point of beyond) {
    const cell = grid.near(open, point, AT_DOOR)
    if (cell >= 0) return first + cell
  }
  const room = floor && roomAt(floor, end)
  if (!room) return undefined
  const own = free.map((is, i) => (is && pointInPolygon(grid.at(i), room.outline) ? 1 : 0))
  const cell = grid.near(own, end, ASIDE)
  return cell < 0 ? undefined : first + cell
}

function layerOf(
  house: House,
  floor: Floor | undefined,
  isStreet: boolean,
  { spots = [], empty = false, wide = false }: Look,
): Omit<Layer, 'first'> {
  const [walls, rooms] = [floor?.walls ?? [], floor?.rooms ?? []]
  const points = [...walls.flatMap(({ from, to }) => [from, to]), ...rooms.flatMap(({ outline }) => outline)]
  const reach = isStreet ? AROUND : 0.5
  const grounds = groundsOf(house)
  const corners: P2[] = [
    [grounds[0], grounds[1]],
    [grounds[2], grounds[3]],
  ]
  const all = isStreet ? [...points, ...spots, ...(wide ? corners : [])] : points
  const [w, s, e, n] = all.length ? bounds(all) : grounds
  // Never further than the grounds and the house, however far off a point is.
  const [west, south, east, north] = bounds([...points, ...corners])
  const grid = new Grid([
    Math.max(w, west) - reach,
    Math.max(s, south) - reach,
    Math.min(e, east) + reach,
    Math.min(n, north) + reach,
  ])
  const free = new Uint8Array(grid.count)

  const below = house.floors[house.floors.indexOf(floor!) - 1]?.id
  const inside = house.objects.filter(
    (one) => one.floor !== undefined && (one.floor === floor?.id || (one.floor === below && isStairs(one.type))),
  )
  const things = inside.flatMap((object) => obstaclesOf(house, object).map((column) => ({ object, column })))
  if (isStreet) {
    for (const i of grid.within(grounds)) free[i] = 1
    const block = buildingRect(house)
    if (block) for (const i of grid.within(block)) free[i] = 0
    // What of it leans into the house is no matter: the rooms are cleared of it below.
    const step = Math.max(0, floor ? floorElevation(house, floor.id) : 0) + DOORSTEP
    const outside = house.objects
      .filter((one) => one.floor === undefined)
      .flatMap((object) => {
        const lift = liftOf(house, object)
        if (lift + objectSize(object)[2] <= step) return []
        return obstaclesOf(house, object)
          .filter(({ high }) => lift + high > step)
          .map((column) => ({ object, column }))
      })
    // Beams and frames around a door leave as much as its walls do.
    const squares = new Set<number>()
    for (const wall of walls)
      for (const opening of wall.openings)
        if (isWalkedThrough(opening)) {
          const outline = doorway(wall, opening, BEFORE)
          for (const i of grid.within(bounds(outline))) if (pointInPolygon(grid.at(i), outline)) squares.add(i)
        }
    if (!empty) for (const { column } of outside) grid.block(free, column, { squares, reach: SHOULDER })
    things.push(...outside)
  }
  for (const wall of walls)
    for (const opening of wall.openings)
      // Upstairs, and through the walls of a building around a flat, only the doorways lead on.
      if (isWalkedThrough(opening) && !(isStreet && !house.building)) {
        const outline = doorway(wall, opening)
        grid.open(free, outline, bounds(outline))
      }
  for (const { outline, open } of rooms) if (!(open && isStreet)) grid.open(free, outline, bounds(outline))
  for (const wall of walls) closeWall(grid, free, wall)
  for (const { object, column } of things) if (object.floor !== undefined && !empty) grid.block(free, column)
  return { floor, isStreet, grid, free, things: empty ? [] : things }
}

/** The walls a straight line goes through, with the doorway where it goes through one. */
export function crossings({ walls }: Floor, a: P2, b: P2): { metres: number; door: Opening | undefined }[] {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  return walls
    .flatMap((wall) => {
      const [dx, dy] = wallDirection(wall)
      const off = ([x, y]: P2) => (y - wall.from[1]) * dx - (x - wall.from[0]) * dy
      const [from, to] = [off(a), off(b)]
      if (from > 0 === to > 0) return []
      const share = from / (from - to)
      const [x, y] = [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]
      const along = (x - wall.from[0]) * dx + (y - wall.from[1]) * dy
      if (along < 0 || along > wallLength(wall)) return []
      const door = wall.openings.find((one) => isWalkedThrough(one) && Math.abs(along - one.at) <= one.width / 2)
      return [{ metres: share * length, door }]
    })
    .sort((one, other) => one.metres - other.metres)
}

/** Whether a wall is between two points, and no doorway. */
export const isWalledOff = (floor: Floor | undefined, a: P2, b: P2): boolean =>
  floor !== undefined && crossings(floor, a, b).some(({ door }) => !door)

/** A doorway with a step before and behind it. */
function doorway(wall: Wall, { at, width }: Opening, before = 0.4): P2[] {
  const [half, off] = [width / 2, wall.thickness / 2 + before]
  return [
    wallPoint(wall, at - half, -off),
    wallPoint(wall, at + half, -off),
    wallPoint(wall, at + half, off),
    wallPoint(wall, at - half, off),
  ]
}

function closeWall(grid: Grid, free: Uint8Array, wall: Wall): void {
  const [dx, dy] = wallDirection(wall)
  const [length, reach] = [wallLength(wall), wall.thickness / 2 + REACH]
  const doors = wall.openings.filter(isWalkedThrough)
  const [w, s, e, n]: Rect = bounds([wall.from, wall.to])
  for (const i of grid.within([w - reach, s - reach, e + reach, n + reach])) {
    if (!free[i]) continue
    const [x, y] = grid.at(i)
    const [px, py] = [x - wall.from[0], y - wall.from[1]]
    const along = px * dx + py * dy
    if (Math.abs(py * dx - px * dy) > reach || along < -REACH || along > length + REACH) continue
    if (!doors.some(({ at, width }) => Math.abs(along - at) < Math.max(0.15, width / 2 - SHOULDER))) free[i] = 0
  }
}
