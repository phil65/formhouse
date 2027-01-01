/** A grown house as it matters for what stands beside it: what is in the way near the ground, and its front door. */
import { liftOf, footprint, outerSide } from '../../house/place.js'
import { type Box, partBoxes } from '../../house/catalog.js'
import { bounds, pointInPolygon, streetFloor, wallDirection, wallPoint } from '../../house/plan.js'
import type { House, HouseObject, P2, Part, Rect } from '../../house/schema.js'
import { onPlan, seenFrom } from '../box.js'
import { towards } from '../dice.js'
import type { GrownHouse, Plot } from '../schema.js'

/** What begins higher is over the heads of people. */
const OVERHEAD = 1.9
/** A door people come in by is no higher above the ground. */
const LOW = 0.5

export interface Door {
  /** The middle of its sill, on the outer face of the wall. */
  at: P2
  /** Away from the house: one step of a metre. */
  out: P2
  wide: number
  isGarage: boolean
}

/** All but `plot` in coordinates of the house: x to the right as seen from the street, y to the back. */
export interface Around {
  plot: Plot
  /** Around the outer walls. */
  walls: Rect
  /** Around the plot. */
  ground: Rect
  door: Door | undefined
  /** Whether a wall or a thing of the house is within so many metres. */
  isBlocked(p: P2, margin: number): boolean
  /** Whether a terrace, a yard or a path of the house is there. */
  isYard(p: P2): boolean
  /** It brings a fence or a hedge of its own. */
  isFenced: boolean
  toPlan(p: P2): P2
  fromPlan(p: P2): P2
}

const wider = ([w, s, e, n]: Rect, by: number): Rect => [w - by, s - by, e + by, n + by]
const isIn = ([w, s, e, n]: Rect, [x, y]: P2): boolean => x > w && x < e && y > s && y < n

/** The same as `partBoxes`, at once for a plain upright box: a timbered house has hundreds. */
function boxesOf(part: Part): Box[] {
  const { shape, size, at = [0, 0, 0], rotate = 0, mirror, repeat } = part
  if (shape !== 'box' || !size || rotate !== 0 || mirror || repeat) return partBoxes(part)
  const [x, y, z] = at
  const [w, d, h] = size
  return [{ min: [x - w / 2, y - d / 2, z], max: [x + w / 2, y + d / 2, z + h] }]
}

/** What a thing covers up to the height of a person, seen from above. */
function coveredBy(house: House, object: HouseObject): Rect[] {
  const lift = liftOf(house, object)
  const { parts, size, position, rotation } = object
  if (!parts?.length || size) return lift < OVERHEAD ? [bounds(footprint(object))] : []
  const [c, s] = towards(rotation)
  // Most of the timber of a house is higher up: that is seen without measuring it.
  const low = parts.filter(({ at, size: own }) => !own || !at || at[2] + lift - Math.max(...own) < OVERHEAD)
  return low.flatMap(boxesOf).flatMap(({ min, max }): Rect[] => {
    if (min[2] + lift >= OVERHEAD) return []
    const corners: P2[] = [min, [max[0], min[1]], max, [min[0], max[1]]].map(([x, y]) => [x!, y!])
    return [bounds(corners.map(([x, y]) => [position[0] + x * c - y * s, position[1] + x * s + y * c]))]
  })
}

/** Free houses have no street side. Keep every low entrance clear, including doors at the back. */
export function doorsOf(house: House, all = true): Door[] {
  const floor = streetFloor(house)
  if (!floor) return []
  return floor.walls.flatMap((wall) => {
    if (!wall.exterior) return []
    const [dx, dy] = wallDirection(wall)
    return wall.openings.flatMap(({ type, at, sill, width }): Door[] => {
      if ((type !== 'door' && type !== 'garage' && !(all && type === 'glassdoor')) || sill > LOW) return []
      const side = outerSide(floor, wall, all ? at : undefined)
      const out: P2 = [-dy * side, dx * side]
      if (!all && out[1] > 0.5) return []
      const middle = wallPoint(wall, at, (side * wall.thickness) / 2)
      return [{ at: middle, out, wide: width, isGarage: type === 'garage' }]
    })
  })
}

/** The one people come in by: at the street, or else at a side. Without one, the gate of a barn. */
export function frontDoor(house: House): Door | undefined {
  // One in a side wall is as good as one that is further back.
  const far = ({ at, out, isGarage }: Door) => at[1] + (out[1] > -0.5 ? 6 : 0) + (isGarage ? 100 : 0)
  return doorsOf(house, false).sort((a, b) => far(a) - far(b))[0]
}

export function aroundOf({ at, rotation, house, walls }: GrownHouse, plot: Plot): Around {
  const middle: P2 = [(walls[0] + walls[2]) / 2, (walls[1] + walls[3]) / 2]
  const box = { at, rotation, half: [0, 0] as P2 }
  const toPlan = ([x, y]: P2) => onPlan(box, [x - middle[0], y - middle[1]])
  const fromPlan = (p: P2): P2 => {
    const [x, y] = seenFrom(box, p)
    return [x + middle[0], y + middle[1]]
  }
  const floor = streetFloor(house)
  const outer = (floor?.walls ?? []).filter(({ exterior }) => exterior)
  const rooms = (floor?.rooms ?? []).map(({ outline }) => outline)
  const blocks = [
    ...outer.map(({ from, to, thickness }) => wider(bounds([from, to]), thickness / 2)),
    ...house.objects.filter((object) => object.floor === undefined).flatMap((object) => coveredBy(house, object)),
    // Timber in front of a wall is as good as the wall.
  ].filter((rect, i) => i < outer.length || !isWithin(rect, wider(walls, 0.12)))
  const yards = house.scene.zones.filter(({ elevation = 0 }) => elevation < LOW).map(({ outline }) => outline)
  const [x, y] = fromPlan(plot.at)
  const [w, d] = plot.half
  return {
    plot,
    walls,
    ground: [x - w, y - d, x + w, y + d],
    door: frontDoor(house),
    isBlocked: (p, margin) =>
      blocks.some((rect) => isIn(wider(rect, margin), p)) || rooms.some((outline) => pointInPolygon(p, outline)),
    isYard: (p) => yards.some((outline) => pointInPolygon(p, outline)),
    isFenced: house.objects.some(({ type }) => type === 'fence' || type === 'hedge'),
    toPlan,
    fromPlan,
  }
}

const isWithin = (inner: Rect, outer: Rect): boolean =>
  inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3]
