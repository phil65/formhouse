/** What of a storey's walls is to be painted or papered: face by face, as they are drawn, without what nobody sees. */
import { areaOf, clipAll, edges, type Half, rect, subtractEach } from './clipping.js'
import { PROBE, roomBeside } from './doors.js'
import { stairOpenings } from './place.js'
import { floorElevation, roomAt, wallDirection, wallLength, wallPoint } from './plan.js'
import type { P2, Room, Surface, Wall } from './schema.js'
import { facade, standsOnGround, type Storey, storeyOf, topHeight, wallTop } from './tops.js'
import { breaks, joint, lowerRoof, onWall, PLINTH_DEPTH, same, wallBottom, wallHoles } from './wall-faces.js'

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
  return floor.walls.flatMap((wall) => {
    const holes = wallHoles(storey, wall).map(({ outline }) => outline)
    const sides = stretches(storey, wall).flatMap((one) => {
      const taken = [...holes, ...ends(floor.walls, wall, one.side)]
      return facesOf(storey, wall, one, without([one.outline], taken))
    })
    return [...sides, ...caps(storey, wall).flatMap(([cap, one]) => facesOf(storey, cap, one, [one.outline]))]
  })
}

const without = (pieces: P2[][], holes: P2[][]): P2[][] =>
  holes.reduce((left, hole) => subtractEach(left, edges(hole)), pieces)

/** What of a face is in a room and what outdoors: above the roof of what is built onto it, such as a garage, it is that. */
function facesOf(storey: Storey, wall: Wall, one: Stretch, bare: P2[][]): WallArea[] {
  const { side, middle, room } = one
  const face = (s: number) => wallPoint(wall, s, (side * wall.thickness) / 2)
  const lower = wall.exterior ? lowerRoof(storey, wall, middle, side, face) : undefined
  // Under a porch it is outdoors all the same.
  const isIn = room || isOverRoom(storey, wallPoint(wall, middle, side * (wall.thickness / 2 + PROBE)))
  const own = room ? [inRoom(storey, wall, side, room, lower ? bare.map((piece) => clipAll(piece, lower)) : bare)] : []
  if (!wall.exterior || (room && !lower)) return own
  const seen = (lower && isIn ? subtractEach(bare, lower) : bare).map((piece) => clipAll(piece, [(p) => p[1]]))
  return [...own, { outside: facade(wall), area: areaOf(without(seen, behindBase(storey, wall, side))) }]
}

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
      const heights = [lo, hi].map((s) => topHeight(top, wallPoint(wall, s, (side * wall.thickness) / 2))) as P2
      const outline = upTo([lo, hi], low, heights)
      return outline.length ? [{ side, middle, room: roomBeside(floor, wall, middle, side), outline }] : []
    })
  })
}

/** From one place along a wall to another, as high as it is at both. */
function upTo([lo, hi]: P2, low: number, [a, b]: P2): P2[] {
  const slope: Half = (p) => a + ((b - a) * (p[0] - lo)) / (hi - lo) - p[1]
  return clipAll(rect(lo, low, hi, Math.max(a, b, low)), [slope])
}

/**
 * What closes a wall across: at an end that meets nothing, and where a face ends before that of the next wall, as beside a
 * thinner one. Each as a wall without a thickness, with its one side.
 */
function caps(storey: Storey, wall: Wall): [Wall, Stretch][] {
  const { walls } = storey.floor
  const [length, h, [dx, dy]] = [wallLength(wall), wall.thickness / 2, wallDirection(wall)]
  return ([true, false] as const).flatMap((atStart) => {
    const { left, right, leftTip, rightTip, neighbours, butt } = joint(walls, wall, atStart)
    if (butt) return []
    const inwards = atStart ? 0.01 : length - 0.01
    const at = (s: number, t: number) => wallPoint(wall, atStart ? s : length - s, t)
    const top = wallTop(storey, wall, inwards)
    const low = wallBottom(storey, wall, inwards)
    const cap = (from: P2, to: P2, [ox, oy]: P2, room: Room | undefined): [Wall, Stretch][] => {
      const strip: Wall = { ...wall, from, to, thickness: 0, openings: [] }
      const wide = wallLength(strip)
      if (wide < 1e-3) return []
      const [sx, sy] = wallDirection(strip)
      const outline = upTo([0, wide], low, [topHeight(top, from), topHeight(top, to)])
      return [[strip, { side: sx * oy - sy * ox > 0 ? 1 : -1, middle: wide / 2, room, outline }]]
    }
    const tips = ([[leftTip, left, 1], [rightTip, right, -1]] as const).flatMap(([tip, reach, side]) => {
      const corner = at(reach, side * h)
      if (!tip) return []
      const by = side * (atStart ? 1 : -1)
      const out: P2 = [by * (tip[1] - corner[1]), by * (corner[0] - tip[0])]
      return cap(corner, tip, out, roomBeside(storey.floor, wall, inwards, side))
    }) // prettier-ignore
    if (neighbours.length) return tips
    const beyond = roomAt(storey.floor, at(-PROBE, 0))
    return [...tips, ...cap(at(left, h), at(right, -h), atStart ? [-dx, -dy] : [dx, dy], beyond?.open ? undefined : beyond)] // prettier-ignore
  })
}

/** Where other walls end at this side of a wall: behind them it has no surface. */
function ends(walls: Wall[], wall: Wall, side: 1 | -1): P2[][] {
  const face = (side * wall.thickness) / 2
  // One that ends in the wall is none on its other side.
  const beyond = face + side * 0.03
  return walls.flatMap((other) => {
    const meets = [other.from, other.to].some((p) => same(p, wall.from) || same(p, wall.to))
    const [[s0, t0], [s1, t1]] = [onWall(wall, other.from), onWall(wall, other.to)]
    const across = Math.abs(t1 - t0) / (wallLength(other) || 1)
    if (other === wall || meets || across < 0.1 || (t0 - beyond) * (t1 - beyond) > 0) return []
    const middle = s0 + ((s1 - s0) * (face - t0)) / (t1 - t0)
    const half = other.thickness / 2 / across
    return [column([middle - half, middle + half])]
  })
}
/** All above and below a stretch of the wall. */
const column = ([from, to]: P2, top = 1000): P2[] => rect(from, -100, to, top)

function inRoom(storey: Storey, wall: Wall, side: 1 | -1, room: Room, bare: P2[][]): WallArea {
  const { house, index, elevation, ceiling } = storey
  const between = (low: number, high: number): Half[] => [(p) => p[1] - low, (p) => high - p[1]]
  const [low, high] = SKIRTING
  // Where the floor is open right beside the wall.
  const near = side * (wall.thickness / 2 + 0.05)
  const stairs = stairOpenings(house, index).flatMap((hole) => crossed(wall, near, hole).map((one) => column(one)))
  const foot = without(
    bare.map((one) => clipAll(one, between(elevation + low, elevation + high))),
    stairs,
  )
  return {
    room,
    area: areaOf(bare.map((one) => clipAll(one, between(elevation, ceiling)))),
    skirting: areaOf(foot) / (high - low),
  }
}

/** Where a line beside a wall runs through an outline, in metres along the wall. */
function crossed(wall: Wall, off: number, outline: P2[]): P2[] {
  const points = outline.map((p) => onWall(wall, p))
  const stops = points
    .flatMap(([s0, t0], i) => {
      const [s1, t1] = points[(i + 1) % points.length]!
      return t0 < off === t1 < off ? [] : [s0 + ((s1 - s0) * (off - t0)) / (t1 - t0)]
    })
    .sort((a, b) => a - b)
  return stops.flatMap((from, i): P2[] => (i % 2 ? [] : [[from, stops[i + 1]!]]))
}

/** Where the storey above has its base of stone before a wall, or stands over what is before it: from there down one sees only that. */
function behindBase({ house, index }: Storey, wall: Wall, side: 1 | -1): P2[][] {
  const near = side * (wall.thickness / 2 + PLINTH_DEPTH / 2)
  return house.floors.slice(index + 1).flatMap((floor, i) => {
    const storey = storeyOf(house, index + 1 + i)
    if (!standsOnGround(storey)) return []
    const ground = [
      ...floor.rooms.filter(({ open }) => !open).map(({ outline }) => outline),
      ...floor.walls.filter(({ exterior }) => exterior).map(baseOf),
    ]
    return ground.flatMap((outline) => crossed(wall, near, outline).map((one) => column(one, storey.elevation)))
  })
}

/** What the base of a wall covers of the ground, up to the outer corners. */
function baseOf(wall: Wall): P2[] {
  const [length, h] = [wallLength(wall), wall.thickness / 2 + PLINTH_DEPTH]
  return rect(-h, -h, length + h, h).map((p) => wallPoint(wall, ...p))
}

/** Whether there is a room of this storey or of one below at a point; a cellar is none. */
const isOverRoom = ({ house, index }: Storey, p: P2): boolean =>
  house.floors.slice(0, index + 1).some((floor) => floorElevation(house, floor.id) >= 0 && isClosed(roomAt(floor, p)))
const isClosed = (room: Room | undefined): boolean => room !== undefined && !room.open
