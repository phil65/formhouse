/** How large ceilings and roofs are: along the slope, not as seen from above. */
import { areaOf, clipAll, edges, type Half, rectOutline, subtractEach } from './clipping.js'
import { stairOpenings } from './place.js'
import { area, clearOutline } from './plan.js'
import { planeHeight, roofItemBounds, type RoofPlane, roofPolygons } from './roof.js'
import type { House, P2, Roof, Room, Surface } from './schema.js'
import { farBelow, joinRoofs, roofTop, type Storey, swallowed } from './tops.js'

/** One slope of a roof: what is left of it, as pieces without dents on the plan. */
interface Slope {
  plane: RoofPlane
  pieces: P2[][]
}

/** So many metres of a slope are above one metre of the plan. */
const steepness = ({ gx, gy }: RoofPlane): number => Math.hypot(1, gx, gy)

const isSame = (a: RoofPlane, b: RoofPlane): boolean =>
  Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy) + Math.abs(a.c - b.c) < 1e-9

/** What no other roof covers of the slopes of one, from above or from below. */
function slopesOf(roofs: Roof[], roof: Roof, isUpper: boolean): Slope[] {
  const slopes = roofPolygons(roof)
  // Without a pitch two or all four of them are the same.
  const single = slopes.filter(({ plane }, i) => slopes.findIndex((one) => isSame(one.plane, plane)) === i)
  return single.map(({ plane, outline }) => {
    const others = roofs.filter((other) => other !== roof)
    const bare = (left: P2[][], other: Roof) => subtractEach(left, swallowed(roofs, roof, other, plane, isUpper))
    return { plane, pieces: others.reduce(bare, [outline]) }
  })
}

/** What the skylights of a roof cover, seen from above. */
const skylightsOf = (roof: Roof): P2[][] =>
  roof.items.flatMap((item) => (item.type === 'skylight' ? [rectOutline(roofItemBounds(roof, item))] : []))

/** The tiles of each roof with what it stands out over the walls, without skylights. */
export function roofAreas({ roofs: written }: House): { surface: Surface; area: number }[] {
  const roofs = joinRoofs(written)
  return roofs.map((roof) => {
    const holes = skylightsOf(roof).map((hole) => edges(hole))
    const slopes = slopesOf(roofs, roof, true).map(({ plane, pieces }) => {
      return areaOf(holes.reduce(subtractEach, pieces)) * steepness(plane)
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

/** The slopes over a storey from below: what of each is lower than the ceiling, and where a skylight is in it. */
function overRooms({ house, ceiling, elevation }: Storey): (Slope & { low: P2[][]; glass: P2[][] })[] {
  const roofs = joinRoofs(house.roofs)
  return roofs
    .filter((roof) => roofTop(roof) > elevation + 0.1)
    .flatMap((roof) =>
      slopesOf(roofs, roof, false).map(({ plane, pieces: all }) => {
        const isLow: Half = (p) => ceiling - planeHeight(plane, ...p)
        const within = (parts: P2[][], region: Half[]) =>
          parts.map((part) => clipAll(part, region)).filter((part) => part.length)
        const pieces = within(all, edges(rectOutline(roof.rect)))
        const glass = skylightsOf(roof).flatMap((hole) => within(pieces, edges(hole)))
        return { plane, pieces, low: within(pieces, [isLow]), glass }
      }),
    )
}

/** The ceilings of the rooms of a storey, in square metres: all of it, and what of that slopes with a roof. */
export function ceilingsOf(storey: Storey): (room: Room) => { ceiling: number; sloped: number } {
  const { house, floor, index, above } = storey
  const slopes = farBelow(house, floor) ? [] : overRooms(storey)
  // A flat roof below the ceiling is one itself.
  const steep = slopes.filter(({ plane }) => steepness(plane) > 1 + 1e-9)
  const glass = slopes.flatMap((slope) => slope.glass.map((one) => edges(one)))
  const lids = above?.rooms.map((room) => room.outline) ?? []
  const stairs = above ? stairOpenings(house, index + 1).map((hole) => edges(hole)) : []
  const under = (part: P2[]) => lids.reduce((sum, lid) => sum + common(part, lid), 0)
  return (room) => {
    const outline = clearOutline(floor, room)
    let flat = stairs.reduce(subtractEach, [outline]).reduce((sum, part) => sum + under(part), 0)
    let sloped = 0
    for (const part of glass.reduce(subtractEach, [outline])) {
      flat += area(part) - under(part)
      for (const { plane, low } of steep)
        for (const piece of low) {
          const there = clipAll(part, edges(piece))
          const open = area(there) - under(there)
          flat -= open
          sloped += open * steepness(plane)
        }
    }
    return { ceiling: Math.max(0, flat) + sloped, sloped }
  }
}
