/** What opens and how it moves: the leaves of the doors of rooms, and the doors, drawers and lids of furniture. */
import { objectSize, partBoxes } from './catalog.js'
import { frontsOf } from './fronts.js'
import { frameDepth, hingesOf } from './doors.js'
import { jointsOf, stretchOf } from './joints.js'
import { type Ball, type Block, blocks, corners, loadOf, type Placed, placed, restingPose } from './motion.js'
import { floorElevation, wallDirection, wallPoint } from './plan.js'
import type { Floor, House, HouseObject, Joint, Opening, P3, Part, Wall } from './schema.js'

/** Something that opens, where it is in the plan: its boxes when it is shut, and how they move. */
export interface Leaf {
  /** Of the door, or of the thing it is a part of. */
  id: string
  blocks: Block[]
  /** On a hinge: about an axis (one metre long) through a point, by so many radians when it is wide open. */
  hinge?: { at: P3; axis: P3; turn: number }
  /** Else it slides so far. */
  by?: P3
  /** What is never in its way: what it is a part of, and what lies on that. */
  away: Set<string>
  /** Of furniture: which of its doors. */
  name?: string
  /** The wall it hangs in. */
  wall?: string
}

/** Of the leaf of a room's door, in metres, and how much narrower it is than its opening. */
const THICK = 0.04
const LINING = { inner: 0.03, outer: 0.055 }
/** Off the floor: it goes over a rug. */
const OVER = 0.012

/** The leaf of a room's door that turns; what slides or lifts stays out of everybody's way. */
export function leafOfDoor(house: House, floor: Floor, wall: Wall, opening: Opening): Leaf | undefined {
  const hinges = hingesOf(floor, wall, opening)
  if (!hinges) return undefined
  const { into, atStart, turn } = hinges
  const [dx, dy] = wallDirection(wall)
  const along = atStart ? 1 : -1
  const lining = wall.exterior || opening.type === 'glassdoor' ? LINING.outer : LINING.inner
  const width = opening.width - 2 * lining
  // It lies flush with the side of its frame it opens to.
  const off = into * (frameDepth(wall, opening)[1] - wall.thickness / 2)
  const hinge = wallPoint(wall, opening.at - (along * width) / 2, off)
  const middle = wallPoint(wall, opening.at, off - (into * THICK) / 2)
  const [low, high] = [opening.sill + OVER, opening.sill + opening.height - lining]
  if (width <= 0 || high <= low) return undefined
  const foot = floorElevation(house, floor.id)
  const half: P3 = [width / 2, THICK / 2, (high - low) / 2]
  const axes: Block['axes'] = [[dx, dy, 0], [-dy, dx, 0], [0, 0, 1]] // prettier-ignore
  return {
    id: opening.id,
    blocks: [{ middle: [...middle, foot + (low + high) / 2], axes, half, radius: Math.hypot(...half) }],
    hinge: { at: [...hinge, foot], axis: [0, 0, 1], turn: into * along * turn },
    away: new Set(),
    wall: wall.id,
  }
}

/** Turned about an axis (one metre long) through 0, against the clock when one looks against it. */
function turned([x, y, z]: P3, [a, b, c]: P3, angle: number): P3 {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  const along = (a * x + b * y + c * z) * (1 - cos)
  return [
    x * cos + (b * z - c * y) * sin + a * along,
    y * cos + (c * x - a * z) * sin + b * along,
    z * cos + (a * y - b * x) * sin + c * along,
  ]
}

/** Its boxes when it is open so far. */
export function openAt(
  { blocks, hinge, by = [0, 0, 0] }: Pick<Leaf, 'blocks' | 'hinge' | 'by'>,
  share: number,
): Block[] {
  if (!hinge) {
    return blocks.map((block) => ({ ...block, middle: block.middle.map((v, i) => v + by[i]! * share) as P3 }))
  }
  const { at, axis, turn } = hinge
  const angle = turn * share
  return blocks.map((block) => {
    const arm = turned(block.middle.map((v, i) => v - at[i]!) as P3, axis, angle)
    return {
      ...block,
      middle: arm.map((v, i) => v + at[i]!) as P3,
      axes: block.axes.map((one) => turned(one, axis, angle)) as Block['axes'],
    }
  })
}

/** How far its corner moves that moves most. */
export function wayOf({ blocks, hinge, by = [0, 0, 0] }: Leaf): number {
  if (!hinge) return Math.hypot(...by)
  const { at, axis, turn } = hinge
  const arms = blocks.flatMap(corners).map((corner) => {
    const [x, y, z] = corner.map((v, i) => v - at[i]!) as P3
    const along = x * axis[0] + y * axis[1] + z * axis[2]
    return Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along))
  })
  return Math.abs(turn) * Math.max(...arms)
}

/** Around everything they get to on their way. */
export function ballAround(...leaves: Leaf[]): Ball {
  const points = leaves.flatMap((leaf) => [0, 0.5, 1].flatMap((share) => openAt(leaf, share).flatMap(corners)))
  const [low, high] = [Math.min, Math.max].map((most) => [0, 1, 2].map((i) => most(...points.map((p) => p[i]!))))
  const middle = low!.map((v, i) => (v + high![i]!) / 2) as P3
  // Between the three it may be a little further out.
  return { middle, radius: Math.max(...points.map((p) => Math.hypot(...p.map((v, i) => v - middle[i]!)))) * 1.1 }
}

/** Between two looks at a corner that turns, in radians: what it is further out between them is less than `BULGE` of its arm. */
const [PART, BULGE] = [0.25, 0.01]

/** One box around everything it gets to until it is open so far, along the edges it has when it is shut. */
export function boxAround(leaf: Leaf, until: number): Block {
  const { axes } = leaf.blocks[0]!
  const looks = leaf.hinge ? Math.max(1, Math.ceil(Math.abs(leaf.hinge.turn * until) / PART)) : 1
  const points = Array.from({ length: looks + 1 }, (_, i) => openAt(leaf, (until * i) / looks))
    .flat()
    .flatMap(corners)
  const more = leaf.hinge ? (wayOf(leaf) / Math.abs(leaf.hinge.turn)) * BULGE : 0
  const [middle, half] = [
    [0, 0, 0],
    [0, 0, 0],
  ] as [P3, P3]
  for (const [k, axis] of axes.entries()) {
    const along = points.map((p) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2])
    const [low, high] = [Math.min(...along), Math.max(...along)]
    half[k] = (high - low) / 2 + more
    for (const i of [0, 1, 2]) middle[i]! += (axis[i]! * (low + high)) / 2
  }
  return { middle, axes, half, radius: Math.hypot(...half) }
}

/** Where a joint is with the thing it is a part of. */
function hung({ name, at = [0, 0, 0], axis = 'z', turn = 0, by }: Joint, { axes, origin }: Placed) {
  const turnedTo = ([x, y, z]: P3) => [0, 1, 2].map((i) => axes[0][i]! * x + axes[1][i]! * y + axes[2][i]! * z) as P3
  if (by) return { name, by: turnedTo(by) }
  const there = turnedTo(at).map((v, i) => v + origin[i]!) as P3
  return { name, hinge: { at: there, axis: axes['xyz'.indexOf(axis)]!, turn: (turn * Math.PI) / 180 } }
}

/** What moves on a piece made of parts, with everything that hangs on it, as large as the piece is. */
function leavesOfParts(piece: HouseObject & { parts: Part[] }, where: Placed): Omit<Leaf, 'id' | 'away'>[] {
  const by = stretchOf(piece)
  const larger = (p: P3) => p.map((v, i) => v * by[i]!) as P3
  return jointsOf(piece).map((joint) => {
    const boxes = piece.parts
      .filter((part) => part.joint?.name === joint.name)
      .flatMap(partBoxes)
      .map(({ min, max }) => ({ min: larger(min), max: larger(max) }))
    return { ...hung(joint, where), blocks: blocks(boxes, where) }
  })
}

/** Everything on a thing that opens, where it stands. */
export function leavesOfThing(house: House, object: HouseObject): Leaf[] {
  if (!jointsOf(object).length) return []
  const where = placed(objectSize(object), restingPose(house, object))
  // What stands on it is on a lid, and is taken off before.
  const reach = 2 * Math.hypot(...objectSize(object)) + 1
  const [x, y] = object.position
  const near = house.objects.filter((one) => Math.hypot(one.position[0] - x, one.position[1] - y) < reach)
  const away = new Set([object.id, ...loadOf({ ...house, objects: near }, object.id)])
  const { type, parts } = object
  const leaves =
    type === 'custom'
      ? leavesOfParts({ ...object, parts: parts! }, where)
      : frontsOf(object).fronts.map(({ joint, box }) => ({ ...hung(joint, where), blocks: blocks([box], where) }))
  return leaves.map((leaf) => ({ ...leaf, id: object.id, away }))
}

/** More than a hinge that lies a little behind the front. */
const INTO = 0.03

/** The joints that open into their own piece and would not the other way round. */
function opensIntoItself(parts: Part[]): Joint[] {
  if (!parts.some(({ joint }) => joint)) return []
  const still = parts.filter(({ joint }) => !joint).flatMap(partBoxes)
  if (!still.length) return []
  const [min, max] = [Math.min, Math.max].map((most, end) =>
    [0, 1, 2].map((i) => most(...still.map((box) => (end ? box.max : box.min)[i]!))),
  )
  /** How deep a point is in the box around all that stands still; below 0 it is outside. */
  const depth = (point: P3) => Math.min(...point.map((v, i) => Math.min(v - min![i]!, max![i]! - v)))
  const middleOf = (leaf: Pick<Leaf, 'blocks' | 'hinge' | 'by'>, share: number) => {
    const points = openAt(leaf, share).flatMap(corners)
    return [0, 1, 2].map((i) => {
      const values = points.map((p) => p[i]!)
      return (Math.min(...values) + Math.max(...values)) / 2
    }) as P3
  }
  const here: Placed = { axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], origin: [0, 0, 0] } // prettier-ignore
  const piece = { id: '', type: 'custom', position: [0, 0], rotation: 0, parts } as HouseObject & { parts: Part[] }
  const joints = jointsOf(piece)
  return leavesOfParts(piece, here).flatMap((leaf, i) => {
    const shut = Math.max(0, depth(middleOf(leaf, 0)))
    const isIn = depth(middleOf(leaf, 0.5)) > shut + INTO
    return isIn && depth(middleOf(leaf, -0.5)) < 0 ? [joints[i]!] : []
  })
}

/** What is said about those. */
export const inwardProblems = (parts: Part[]): string[] =>
  opensIntoItself(parts).map(({ name, turn, by }) => {
    const other = by ? `by: [${by.map((v) => -v + 0).join(', ')}]` : `turn: ${-turn!}`
    return `"${name}" opens into the piece itself: the other way is ${other}`
  })
