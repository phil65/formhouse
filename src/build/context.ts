/** What all builders of one view share, and the questions they ask about heights and rooms. */
import type * as THREE from 'three'
import { isUpstairs } from '../house/building.js'
import { buried, floorElevation, roomAt, wallDirection, wallLength, wallPoint } from '../house/plan.js'
import { planeHeight, ROOF_THICKNESS, roofHeight, roofPlanes, roofRidge } from '../house/roof.js'
import type { Floor, House, P2, Rect, Roof, Room, View, Wall } from '../house/schema.js'
import { CUT_HEIGHT, SLAB } from '../house/schema.js'
import type { Materials } from './types.js'

/** How far off a wall's face the room in front of it is looked up. */
export const PROBE = 0.02
export const CAP = '#3c3a3d'
export const CEILING = '#f7f4ec'
export const TRIM = '#f5f2ea'

export interface Context {
  house: House
  view: View
  lib: Materials
  /** The roofs that are shown, extended into each other where they meet. */
  roofs: Roof[]
  winter: boolean
  /** Warm light behind the windows. */
  lit: boolean
}

/** Everything as if seen through: one pale material for all, with nothing behind the windows. */
export const seeThrough = (material: THREE.Material): Materials => ({
  get: () => material,
  glass: () => material,
  glow: () => material,
})

export interface FloorContext extends Context {
  floor: Floor
  index: number
  elevation: number
  /** Lower edge of the slab above. */
  ceiling: number
  /** Surface of the next floor; the ceiling plus a slab if there is none. */
  next: number
  /** Height above the ground where this floor is cut open. */
  cut?: number
  below?: Floor
  above?: Floor
}

/** A cellar that belongs to a flat upstairs: other people's storeys are between them. */
const farBelow = (house: House, floor: Floor | undefined): boolean =>
  isUpstairs(house) && floor !== undefined && floorElevation(house, floor.id) < 0

export function floorContext(context: Context, index: number): FloorContext {
  const { house, view } = context
  const floor = house.floors[index]!
  const elevation = floorElevation(house, floor.id)
  const upper = house.floors[index + 1]
  const below = house.floors[index - 1]
  const above = farBelow(house, floor) && !farBelow(house, upper) ? undefined : upper
  const next = above ? floorElevation(house, above.id) : elevation + floor.height + SLAB
  return {
    ...context,
    floor,
    index,
    elevation,
    next,
    ceiling: Math.min(elevation + floor.height, next - 0.02),
    ...(floor.id === view && { cut: elevation + CUT_HEIGHT }),
    ...(below && (farBelow(house, floor) || !farBelow(house, below)) && { below }),
    ...(above && { above }),
  }
}

export function inRect([x, y]: P2, [w, s, e, n]: Rect, slack = 0): boolean {
  return x >= w - slack && x <= e + slack && y >= s - slack && y <= n + slack
}

/** The highest point of a roof's underside. */
export function roofTop(roof: Roof): number {
  const [w, s, e, n] = roof.rect
  const points: P2[] = [
    [(w + e) / 2, (s + n) / 2],
    [w, s],
    [e, n],
  ]
  return Math.max(...points.map((p) => roofHeight(roof, ...p)))
}

/** How much higher the roof's surface is than its underside. */
export function roofRaise(roof: Roof): number {
  const thickness = roof.thickness ?? ROOF_THICKNESS
  return roof.type === 'flat' ? thickness : thickness / Math.cos((roof.pitch * Math.PI) / 180)
}

/** Whether a roof is part of the view: a floor view leaves out what covers that floor or a higher one. */
export function roofVisible(house: House, roof: Roof, view: View): boolean {
  const index = house.floors.findIndex((f) => f.id === view)
  if (index < 0) return true
  // Over a cellar that is looked at there is nothing: a porch roof would hang in the air.
  if (buried(house, view)) return false
  const [w, s, e, n] = roof.rect
  for (const floor of house.floors.slice(index)) {
    const elevation = floorElevation(house, floor.id)
    for (let i = 0.5; i < 12; i++) {
      for (let j = 0.5; j < 12; j++) {
        const p: P2 = [w + ((e - w) * i) / 12, s + ((n - s) * j) / 12]
        if (roomAt(floor, p) && roofHeight(roof, ...p) > elevation) return false
      }
    }
  }
  return true
}

/**
 * A gable roof whose end meets a neighbour's slope (an L-shaped house) runs on into that slope,
 * until it disappears under it. The rest is cut where the roofs cross.
 */
export function joinRoofs(roofs: Roof[]): Roof[] {
  return roofs.map((roof) => {
    if (roof.type !== 'gable') return roof
    const extended: Rect = [...roof.rect]
    const [w, s, e, n] = roof.rect
    const alongX = roofRidge(roof) === 'x'
    const ridge = roofTop(roof)
    const ends: { side: 0 | 1 | 2 | 3; from: P2; step: P2 }[] = alongX
      ? [
          { side: 0, from: [w, (s + n) / 2], step: [-0.05, 0] },
          { side: 2, from: [e, (s + n) / 2], step: [0.05, 0] },
        ]
      : [
          { side: 1, from: [(w + e) / 2, s], step: [0, -0.05] },
          { side: 3, from: [(w + e) / 2, n], step: [0, 0.05] },
        ]
    for (const { side, from, step } of ends) {
      for (const other of roofs) {
        if (other === roof || other.type === 'flat') continue
        const at = (i: number): P2 => [from[0] + step[0] * i, from[1] + step[1] * i]
        if (!inRect(at(1), other.rect, 0.3) || roofHeight(other, ...from) >= ridge) continue
        // As long as the neighbour's slope rises, up to where it is as high as this ridge.
        // A slope that ends before (a lean-to below the gable) stays outside.
        let i = 1
        while (
          roofHeight(other, ...at(i)) < ridge &&
          roofHeight(other, ...at(i + 1)) > roofHeight(other, ...at(i)) + 1e-9
        ) {
          i++
          if (!inRect(at(i), other.rect, 0.3)) {
            i = 0
            break
          }
        }
        // Nor does a roof run out over a lower one that it wouldn't disappear under.
        if (i > 1 && roofHeight(other, ...at(i)) > (roof.eaves + ridge) / 2) extended[side] = at(i)[side % 2]!
      }
    }
    return { ...roof, rect: extended }
  })
}

/** Where a wall (piece) ends at the top. */
export interface Top {
  limit: number
  roofs: Roof[]
  /** Another floor stands on it. */
  covered: boolean
}

export function wallTop(context: FloorContext, wall: Wall, distance: number): Top {
  const { house, elevation, ceiling, next, cut = Infinity, above } = context
  const h = wall.thickness / 2
  const [left, right] = [h + PROBE, -h - PROBE].map(
    (t) => above !== undefined && indoors(above, wallPoint(wall, distance, t)) !== undefined,
  )
  if (left && right) return { limit: Math.min(ceiling, cut), roofs: [], covered: true }
  const covered = Boolean(left || right)
  if (covered && wall.exterior) return { limit: Math.min(next, cut), roofs: [], covered }
  // An outer wall above reaches half its thickness further than its room, and stands on this one there, too.
  const middle = wallPoint(wall, distance)
  if (wall.exterior && above?.walls.some((other) => other.exterior && isUnder(other, middle)))
    return { limit: Math.min(next, cut), roofs: [], covered: true }
  const points = [0, h, -h].map((t) => wallPoint(wall, distance, t))
  const roofs = (farBelow(house, context.floor) ? [] : house.roofs).filter(
    (roof) => points.some((p) => inRect(p, roof.rect, PROBE)) && roofTop(roof) > elevation + 0.1,
  )
  const limit = wall.exterior && roofs.length > 0 ? Infinity : ceiling
  return { limit: Math.min(limit, cut), roofs, covered }
}

/** Whether a point of the plan lies under a wall, up to the outer corners at its ends. */
function isUnder(wall: Wall, [x, y]: P2): boolean {
  const [dx, dy] = wallDirection(wall)
  const [px, py] = [x - wall.from[0], y - wall.from[1]]
  const along = px * dx + py * dy
  const h = wall.thickness / 2
  return Math.abs(py * dx - px * dy) < h && along > -h && along < wallLength(wall) + h
}

export function topHeight(top: Top, p: P2): number {
  if (top.roofs.length === 0) return top.limit
  return Math.min(top.limit, Math.max(...top.roofs.map((roof) => roofHeight(roof, ...p))))
}

/** The space under the roof that counts at a point, as heights to stay below. */
export function planesAt(top: Top, p: P2): ((q: P2) => number)[] {
  const [first, ...others] = top.roofs
  if (!first) return []
  const best = others.reduce((a, b) => (roofHeight(b, ...p) > roofHeight(a, ...p) ? b : a), first)
  return roofPlanes(best).map((plane) => (q: P2) => planeHeight(plane, ...q))
}

/** The room with walls at a point; a balcony is outdoors. */
const indoors = (floor: Floor, p: P2): Room | undefined => {
  const room = roomAt(floor, p)
  return room?.open ? undefined : room
}

/** The room a wall's side faces; side 1 = left of its direction, -1 = right. */
export function roomBeside(floor: Floor, wall: Wall, distance: number, side: number): Room | undefined {
  return indoors(floor, wallPoint(wall, distance, side * (wall.thickness / 2 + PROBE)))
}

/** The side of the wall that is outdoors (or, between two rooms, the wall's right side). */
export function outerSide(floor: Floor, wall: Wall, distance: number): 1 | -1 {
  const left = roomBeside(floor, wall, distance, 1)
  const right = roomBeside(floor, wall, distance, -1)
  return right && !left ? 1 : -1
}

/** What the wall's side is covered with at this place. */
export function sideMaterial(context: FloorContext, wall: Wall, distance: number, side: number): THREE.Material {
  const { lib, floor } = context
  const room = roomBeside(floor, wall, distance, side)
  return lib.get(room?.walls ?? (wall.exterior ? facade(wall) : CEILING))
}

export function facade(wall: Wall): string {
  return wall.surface ?? 'plaster'
}

/** The first floor above the ground: it gets a visible base, and steps to its doors. */
export function standsOnGround({ house, index, elevation }: FloorContext): boolean {
  return (
    elevation > 0 &&
    !isUpstairs(house) &&
    house.floors.slice(0, index).every((floor) => floorElevation(house, floor.id) < 0)
  )
}
