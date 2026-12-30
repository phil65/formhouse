/** How large ceilings and roofs are: along the slope, not as seen from above. */
import { areaOf, clipAll, edges, type Half, rectOutline, subtractEach } from './clipping.js'
import { stairOpenings } from './place.js'
import { area, clearOutline, pointInPolygon } from './plan.js'
import { planeHeight, roofItemBounds, type RoofPlane, roofPolygons } from './roof.js'
import type { House, P2, Roof, RoofItem, Room, Surface } from './schema.js'
import { farBelow, joinRoofs, roofTop, type Storey, swallowed } from './tops.js'

/** One slope of a roof: what is left of it, as pieces without dents on the plan. */
interface Slope {
  plane: RoofPlane
  pieces: P2[][]
}

/** So many metres of a slope are above one metre of the plan. */
const steepness = ({ gx, gy }: RoofPlane): number => Math.hypot(1, gx, gy)

/** What no other roof covers of the slopes of one, from above or from below. */
function slopesOf(roofs: Roof[], roof: Roof, isUpper: boolean): Slope[] {
  return roofPolygons(roof).map(({ plane, outline }) => {
    const others = roofs.filter((other) => other !== roof)
    const bare = (left: P2[][], other: Roof) => subtractEach(left, swallowed(roofs, roof, other, plane, isUpper))
    return { plane, pieces: others.reduce(bare, [outline]) }
  })
}

const isSkylight = ({ type }: RoofItem): boolean => type === 'skylight'

/** The tiles of each roof with what it stands out over the walls, without skylights. */
export function roofAreas({ roofs: written }: House): { surface: Surface; area: number }[] {
  const roofs = joinRoofs(written)
  return roofs.map((roof) => {
    const holes = roof.items.filter(isSkylight).map((item) => edges(rectOutline(roofItemBounds(roof, item))))
    const slopes = slopesOf(roofs, roof, true).map(({ plane, pieces }) => {
      return areaOf(holes.reduce((left, hole) => subtractEach(left, hole), pieces)) * steepness(plane)
    })
    return { surface: roof.surface, area: slopes.reduce((sum, one) => sum + one, 0) }
  })
}

/** What two outlines have in common, however many corners they have: the triangles from one of them, each with its sign. */
function common(a: P2[], b: P2[]): number {
  const [first, ...others] = b
  return others.slice(1).reduce((sum, p, i) => {
    const triangle = [first!, others[i]!, p]
    return sum + Math.sign(area(triangle)) * area(clipAll(a, edges(triangle)))
  }, 0)
}

function lowSlopes({ house, ceiling, elevation }: Storey): Slope[] {
  const roofs = joinRoofs(house.roofs)
  const isLow =
    (plane: RoofPlane): Half =>
    (p) =>
      ceiling - planeHeight(plane, ...p)
  return roofs
    .filter((roof) => roofTop(roof) > elevation + 0.1)
    .flatMap((roof) =>
      slopesOf(roofs, roof, false).map(({ plane, pieces }) => {
        const region = [...edges(rectOutline(roof.rect)), isLow(plane)]
        return { plane, pieces: pieces.map((piece) => clipAll(piece, region)).filter((piece) => piece.length) }
      }),
    )
}

/** The skylights over a storey, with what each takes: in the slope its own size, over a flat ceiling the shaft up to it. */
const skylightsOf = ({ house, elevation }: Storey, low: Slope[]) =>
  house.roofs
    .filter((roof) => roofTop(roof) > elevation + 0.1)
    .flatMap((roof) =>
      roof.items.filter(isSkylight).map((item) => {
        const { position, size } = item
        const isInSlope = low.some(({ pieces }) => pieces.some((piece) => pointInPolygon(position, piece)))
        const shaft = areaOf([rectOutline(roofItemBounds(roof, item))])
        return { position, isInSlope, takes: isInSlope ? size[0] * size[1] : shaft }
      }),
    )

/** The ceilings of the rooms of a storey, in square metres: all of it, and what of that slopes with a roof. */
export function ceilingsOf(storey: Storey): (room: Room) => { ceiling: number; sloped: number } {
  const { house, floor, index, above } = storey
  const isFar = farBelow(house, floor)
  const low = isFar ? [] : lowSlopes(storey)
  const skylights = isFar ? [] : skylightsOf(storey, low)
  const lids = above?.rooms.map((room) => room.outline) ?? []
  const holes = above ? stairOpenings(house, index + 1) : []
  const under = (part: P2[]) => lids.reduce((sum, lid) => sum + common(part, lid), 0)
  return (room) => {
    const outline = clearOutline(floor, room)
    let [flat, sloped] = [Math.max(0, area(outline)), 0]
    for (const hole of holes) flat -= under(clipAll(outline, edges(hole)))
    for (const { plane, pieces } of low)
      for (const piece of pieces) {
        const part = clipAll(outline, edges(piece))
        const there = area(part) - under(part)
        // A flat roof below the ceiling is one itself.
        if (steepness(plane) < 1 + 1e-9) continue
        flat -= there
        sloped += there * steepness(plane)
      }
    for (const { position, isInSlope, takes } of skylights) {
      if (!pointInPolygon(position, outline) || lids.some((lid) => pointInPolygon(position, lid))) continue
      if (isInSlope) sloped -= takes
      else flat -= takes
    }
    sloped = Math.max(0, sloped)
    return { ceiling: Math.max(0, flat) + sloped, sloped }
  }
}
