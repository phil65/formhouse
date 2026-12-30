/** How high the walls of a storey go and where roofs run into each other: the builders and `quantities` read it. */
import { isUpstairs } from './building.js'
import { edges, type Half, rectOutline } from './clipping.js'
import { PROBE, roomBeside } from './doors.js'
import { floorElevation, wallDirection, wallLength, wallPoint } from './plan.js'
import { hasRidge, planeHeight, ROOF_THICKNESS, roofFootprint, roofHeight, roofPlanes, roofRidge } from './roof.js'
import type { RoofPlane } from './roof.js'
import type { Floor, House, P2, Rect, Roof, Wall } from './schema.js'
import { SLAB } from './schema.js'

/** One floor of a house, between those it touches. */
export interface Storey {
  house: House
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
export const farBelow = (house: House, floor: Floor | undefined): boolean =>
  isUpstairs(house) && floor !== undefined && floorElevation(house, floor.id) < 0

export function storeyOf(house: House, index: number): Storey {
  const floor = house.floors[index]!
  const elevation = floorElevation(house, floor.id)
  const upper = house.floors[index + 1]
  const below = house.floors[index - 1]
  const above = farBelow(house, floor) && !farBelow(house, upper) ? undefined : upper
  const next = above ? floorElevation(house, above.id) : elevation + floor.height + SLAB
  return {
    house,
    floor,
    index,
    elevation,
    next,
    ceiling: Math.min(elevation + floor.height, next - 0.02),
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
  if (roof.type === 'flat') return thickness
  // A round one is steep only at the eaves.
  const pitch = roof.type === 'barrel' ? roof.pitch / 2 : roof.pitch
  return thickness / Math.cos((pitch * Math.PI) / 180)
}

/**
 * A roof with gables whose end meets a neighbour's slope (an L-shaped house) runs on into that slope,
 * until it disappears under it. The rest is cut where the roofs cross.
 */
export function joinRoofs(roofs: Roof[]): Roof[] {
  return roofs.map((roof) => {
    if (!hasRidge(roof)) return roof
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

export function wallTop(context: Storey, wall: Wall, distance: number): Top {
  const { house, elevation, ceiling, next, cut = Infinity, above } = context
  const h = wall.thickness / 2
  const [left, right] = [1, -1].map(
    (side) => above !== undefined && roomBeside(above, wall, distance, side) !== undefined,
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

/**
 * The region of a slope that lies under another roof. A roof's overhang only counts where the two
 * are built into each other, not where it hangs high above a lower part.
 */
export function swallowed(roofs: Roof[], roof: Roof, other: Roof, plane: RoofPlane, upper: boolean): Half[] {
  const overlap = (axis: 0 | 1) =>
    Math.min(roof.rect[axis + 2]!, other.rect[axis + 2]!) - Math.max(roof.rect[axis]!, other.rect[axis]!)
  const joined = overlap(0) > 0.5 && overlap(1) > 0.5 && Math.abs(roof.eaves - other.eaves) < 1.5
  // Of two equal surfaces the first one stays.
  const tie = roofs.indexOf(other) < roofs.indexOf(roof) ? 1e-4 : -1e-4
  const lift = upper ? roofRaise(other) - roofRaise(roof) : 0
  return [
    ...edges(rectOutline(joined ? roofFootprint(other) : other.rect)),
    ...roofPlanes(other).map(
      (q): Half =>
        (p) =>
          planeHeight(q, ...p) + lift + tie - planeHeight(plane, ...p),
    ),
  ]
}

export function facade(wall: Wall): string {
  return wall.surface ?? 'plaster'
}

/** The first floor above the ground: it gets a visible base, and steps to its doors. */
export function standsOnGround({ house, index, elevation }: Storey): boolean {
  return (
    elevation > 0 &&
    !isUpstairs(house) &&
    house.floors.slice(0, index).every((floor) => floorElevation(house, floor.id) < 0)
  )
}
