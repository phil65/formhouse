/** What of a storey's walls is to be painted or papered: face by face, as they are drawn, without what nobody sees. */
import { areaOf, clipAll, edges, type Half, rect, subtractEach } from './clipping.js'
import { PROBE, roomBeside } from './doors.js'
import { stairOpenings } from './place.js'
import { bounds, floorElevation, roomAt, wallLength, wallPoint } from './plan.js'
import type { P2, Room, Surface, Wall } from './schema.js'
import { facade, standsOnGround, type Storey, storeyOf, topHeight, wallTop } from './tops.js'
import { breaks, joint, lowerRoof, onWall, same, wallBottom, wallHoles } from './wall-faces.js'

/** Where a skirting board is, in metres above the floor: a door goes through it, a sill higher than that doesn't. */
const SKIRTING = [0.05, 0.1] as const

/** Square metres and metres of a face, in the room it belongs to or outdoors. */
export type WallArea = { room: Room; area: number; skirting: number } | { outside: Surface; area: number }

/** A stretch of one side of a wall that belongs to one room or to none: [metres along the wall, metres above the ground]. */
interface Stretch {
  side: 1 | -1
  middle: number
  room: Room | undefined
  outline: P2[]
}

export function wallAreas(storey: Storey): WallArea[] {
  const { floor } = storey
  const isSeen = isAboveGround(storey)
  return floor.walls.flatMap((wall) => {
    const holes = wallHoles(storey, wall).map(({ outline }) => outline)
    return stretches(storey, wall).flatMap((one): WallArea[] => {
      const taken = [...holes, ...ends(floor.walls, wall, one.side)]
      const bare = taken.reduce((left, hole) => subtractEach(left, edges(hole)), [one.outline])
      const own = one.room ? [inRoom(storey, wall, one, one.room, bare)] : []
      if (!isSeen || !wall.exterior) return own
      return [...own, { outside: facade(wall), area: areaOf(outdoors(storey, wall, one, bare)) }]
    })
  })
}

/** Under a storey with a base of stone one sees only that. */
const isAboveGround = ({ house, index }: Storey): boolean =>
  !house.floors.some((_, i) => i > index && standsOnGround(storeyOf(house, i)))

function stretches(storey: Storey, wall: Wall): Stretch[] {
  const { floor } = storey
  const length = wallLength(wall)
  const [start, end] = [joint(floor.walls, wall, true), joint(floor.walls, wall, false)]
  const stops = breaks(storey, wall, [])
  return stops.slice(1).flatMap((to, i) => {
    const from = stops[i]!
    const top = wallTop(storey, wall, (from + to) / 2)
    const low = wallBottom(storey, wall, (from + to) / 2)
    return ([1, -1] as const).flatMap((side): Stretch[] => {
      const key = side === 1 ? 'left' : 'right'
      const lo = i === 0 ? start[key] : Math.max(from, start[key])
      const hi = i === stops.length - 2 ? length - end[key] : Math.min(to, length - end[key])
      if (hi - lo < 1e-4) return []
      const middle = Math.min(Math.max((lo + hi) / 2, 0.001), length - 0.001)
      const [a, b] = [lo, hi].map((s) => topHeight(top, wallPoint(wall, s, (side * wall.thickness) / 2))) as P2
      const slope: Half = (p) => a + ((b - a) * (p[0] - lo)) / (hi - lo) - p[1]
      const outline = clipAll(rect(lo, low, hi, Math.max(a, b, low)), [slope])
      return outline.length ? [{ side, middle, room: roomBeside(floor, wall, middle, side), outline }] : []
    })
  })
}

/** Where other walls end at this side of a wall: behind them it has no surface. */
function ends(walls: Wall[], wall: Wall, side: 1 | -1): P2[][] {
  const off = side * (wall.thickness / 2 + 0.03)
  return walls.flatMap((other) => {
    const meets = [other.from, other.to].some((p) => same(p, wall.from) || same(p, wall.to))
    const [[s0, t0], [s1, t1]] = [onWall(wall, other.from), onWall(wall, other.to)]
    const across = Math.abs(t1 - t0) / (wallLength(other) || 1)
    if (other === wall || meets || across < 0.1 || (t0 - off) * (t1 - off) > 0) return []
    const middle = s0 + ((s1 - s0) * (off - t0)) / (t1 - t0)
    return [column(middle, other.thickness / 2 / across)]
  })
}
/** All above and below a stretch of the wall. */
const column = (middle: number, half: number): P2[] => rect(middle - half, -100, middle + half, 1000)

function inRoom(storey: Storey, wall: Wall, { side }: Stretch, room: Room, bare: P2[][]): WallArea {
  const { house, index, elevation, ceiling } = storey
  const between = (low: number, high: number): Half[] => [(p) => p[1] - low, (p) => high - p[1]]
  const [low, high] = SKIRTING
  const stairs = stairOpenings(house, index).flatMap((hole) => beside(wall, side, hole))
  const foot = stairs.reduce(
    (left, hole) => subtractEach(left, edges(hole)),
    bare.map((one) => clipAll(one, between(elevation + low, elevation + high))),
  )
  return {
    room,
    area: areaOf(bare.map((one) => clipAll(one, between(elevation, ceiling)))),
    skirting: areaOf(foot) / (high - low),
  }
}

/** Where the floor is open right beside a wall. */
function beside(wall: Wall, side: 1 | -1, hole: P2[]): P2[][] {
  const near = wall.thickness / 2
  const strip = clipAll(
    hole.map((p) => onWall(wall, p)),
    [(p) => side * p[1] - near, (p) => near + 0.1 - side * p[1]],
  )
  if (!strip.length) return []
  const [from, , to] = bounds(strip)
  return [column((from + to) / 2, (to - from) / 2)]
}

/** The part of a face that is outdoors: above the ground, and above the roof of what is built onto it, such as a garage. */
function outdoors(storey: Storey, wall: Wall, { side, middle, room }: Stretch, bare: P2[][]): P2[][] {
  const seen = bare.map((one) => clipAll(one, [(p) => p[1]])).filter((one) => one.length)
  const face = (s: number) => wallPoint(wall, s, (side * wall.thickness) / 2)
  const lower = lowerRoof(storey, wall, middle, side, face)
  if (!lower) return room ? [] : seen
  // Under a porch it is outdoors all the same.
  return room || isOverRoom(storey, wallPoint(wall, middle, side * (wall.thickness / 2 + PROBE)))
    ? subtractEach(seen, lower)
    : seen
}

/** Whether there is a room of this storey or of one below at a point; a cellar is none. */
const isOverRoom = ({ house, index }: Storey, p: P2): boolean =>
  house.floors.slice(0, index + 1).some((floor) => floorElevation(house, floor.id) >= 0 && isClosed(roomAt(floor, p)))
const isClosed = (room: Room | undefined): boolean => room !== undefined && !room.open
