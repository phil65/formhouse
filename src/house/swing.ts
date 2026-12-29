/** How far something opens before it meets something, and what is said when that isn't far. */
import { objectSize } from './catalog.js'
import { frameDepth, hingesOf } from './doors.js'
import { columnsOf } from './filled.js'
import { find } from './find.js'
import {
  type Ball,
  type Block,
  corners,
  depthInColumns,
  type Hit,
  hitsAt,
  restingPose,
  STEP,
  surroundings,
  TOUCH,
} from './motion.js'
import { floorElevation, SIDE_VECTOR, wallDirection, wallPoint } from './plan.js'
import type { Floor, House, HouseObject, Opening, P2, P3, Side, Wall } from './schema.js'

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
  /** The wall it hangs in. */
  wall?: string
}

/** As much as two things may be in each other without a word. */
const DEEP = 0.05

/** What stops it. */
export type Stop = Pick<Hit, 'kind' | 'id'>
export interface Reach {
  /** From 0 to 1: so far it opens. */
  share: number
  /** What it meets then; nothing if it opens wide. */
  meets?: Stop
}

/** Animals get out of the way. */
const MOVING = new Set(['cat', 'dog'])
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
export function openAt({ blocks, hinge, by = [0, 0, 0] }: Leaf, share: number): Block[] {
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
function wayOf({ blocks, hinge, by = [0, 0, 0] }: Leaf): number {
  if (!hinge) return Math.hypot(...by)
  const { at, axis, turn } = hinge
  const arms = blocks.flatMap(corners).map((corner) => {
    const [x, y, z] = corner.map((v, i) => v - at[i]!) as P3
    const along = x * axis[0] + y * axis[1] + z * axis[2]
    return Math.sqrt(Math.max(0, x * x + y * y + z * z - along * along))
  })
  return Math.abs(turn) * Math.max(...arms)
}

/** Around everything it gets to on its way. */
export function ballAround(leaf: Leaf): Ball {
  const points = [0, 0.5, 1].flatMap((share) => openAt(leaf, share).flatMap(corners))
  const [low, high] = [Math.min, Math.max].map((most) => [0, 1, 2].map((i) => most(...points.map((p) => p[i]!))))
  const middle = low!.map((v, i) => (v + high![i]!) / 2) as P3
  // Between the three it may be a little further out.
  return { middle, radius: Math.max(...points.map((p) => Math.hypot(...p.map((v, i) => v - middle[i]!)))) * 1.1 }
}

/** How far it opens until it is in something it isn't in when it is shut. */
export function reachOf(house: House, leaf: Leaf): Reach {
  const near = ballAround(leaf)
  const away = new Set([...leaf.away, ...house.objects.flatMap(({ id, type }) => (MOVING.has(type) ? id : []))])
  const around = surroundings(house, { away, near })
  const inTheWay = (share: number) => {
    const moved = openAt(leaf, share)
    return hitsAt(moved, around).filter(
      ({ kind, id, tight }) =>
        !tight && kind !== 'opening' && !(kind === 'wall' && id === leaf.wall) && (kind !== 'thing' || isIn(moved, id)),
    )
  }
  /** Of a piece the boxes around its parts were asked for only: a leaning one leaves most of it free. */
  const isIn = (moved: Block[], id: string) => {
    const object = house.objects.find((one) => one.id === id)!
    if (object.type !== 'custom') return true
    const [columns, { z }] = [columnsOf(object), restingPose(house, object)]
    return !columns || moved.some((block) => depthInColumns(block, columns, z) > TOUCH.thing)
  }
  const key = ({ kind, id }: Hit) => `${kind} ${id}`
  // What it is deep in when it is shut is around it, such as a roof over a porch: another warning, or none.
  const shut = new Map(inTheWay(0).map((hit) => [key(hit), hit.amount > DEEP ? Infinity : hit.amount]))
  const first = (share: number) =>
    inTheWay(share).find((hit) => hit.amount > (shut.get(key(hit)) ?? -Infinity) + TOUCH.wall)
  const steps = Math.max(1, Math.ceil(wayOf(leaf) / STEP))
  for (let i = 1; i <= steps; i++) {
    let hit = first(i / steps)
    if (!hit) continue
    let [free, stuck] = [(i - 1) / steps, i / steps]
    for (let half = 0; half < 6; half++) {
      const share = (free + stuck) / 2
      const at = first(share)
      if (at) [stuck, hit] = [share, at]
      else free = share
    }
    return { share: free, meets: { kind: hit.kind, id: hit.id } }
  }
  return { share: 1 }
}

/**
 * How far the door of a room with this id opens as the house stands, from 0 to 1, and what it meets then. Undefined for
 * what has no hinges: a door that slides, a garage door, a window.
 */
export function opensTo(house: House, id: string): Reach | undefined {
  const found = find(house, id, 'opening')
  const leaf = found && leafOfDoor(house, found.floor, found.wall, found.item)
  return leaf && reachOf(house, leaf)
}

// ---------------------------------------------------------------- what is said about it

/** A leaf with what it takes to say something about it. */
interface Told {
  leaf: Leaf
  /** The thing in the file, and its name in a sentence. */
  item: object
  name: string
  /** It has to open so far. */
  enough: number
  /** What else would help, if it does: in words. */
  or?: (stop: Stop) => string | undefined
}

/** What only the check of places knows. */
export interface Asked {
  label(object: HouseObject): string
  /** Whether it has been said already that this thing stands before that door. */
  isBefore(object: HouseObject, opening: string): boolean
  /** Whether a thing would stand there as well as it does now. */
  fits(object: HouseObject): boolean
}

export interface SwingFault {
  key: string
  message: string
  item: object
}

/** Between two places that are tried for what is in the way, and how far off the last one is. */
const TRIED = 0.05
const FARTHEST = 1.5

/** What opens too little to be of use, of the things with these ids and of what these are in the way of. */
export function swingFaults(house: House, ids: ReadonlySet<string>, asked: Asked): SwingFault[] {
  const moved = house.objects.filter(({ id }) => ids.has(id))
  const isNear = (at: P2, reach: number) =>
    moved.some((o) => Math.hypot(o.position[0] - at[0], o.position[1] - at[1]) < reach + Math.hypot(...objectSize(o)))
  return doorsIn(house, (opening, at) => ids.has(opening.id) || isNear(at, opening.width)).flatMap((told) => {
    const { leaf, name, item } = told
    const { share, meets } = reachOf(house, leaf)
    if (!meets || share >= told.enough || !(ids.has(leaf.id) || ids.has(meets.id))) return []
    const object = meets.kind === 'thing' ? house.objects.find(({ id }) => id === meets.id) : undefined
    if (object && asked.isBefore(object, leaf.id)) return []
    const helps = [object && movedOff(house, told, object, asked), told.or?.(meets)].filter(Boolean).join(', or ')
    const so = `${name} opens ${far(leaf, share)} only, then meets ${object ? asked.label(object) : inWords(meets)}`
    return [{ key: `${leaf.id} opens ${meets.id}`, message: `${so}: ${helps || 'more room is needed there'}`, item }]
  })
}

const far = ({ hinge, by }: Leaf, share: number): string =>
  hinge
    ? `${Math.round((Math.abs(hinge.turn) * share * 180) / Math.PI)}°`
    : `${Math.round(Math.hypot(...by!) * share * 100) / 100} m`

const inWords = ({ kind, id }: Stop): string =>
  kind === 'wall' ? `the wall ${id}` : kind === 'ceiling' ? `the ceiling or roof of ${id}` : id

/** How far and where to something has to go for this leaf to open far enough: the shortest way that was tried. */
function movedOff(house: House, { leaf, enough }: Told, object: HouseObject, { fits }: Asked): string | undefined {
  for (let i = 1; i * TRIED <= FARTHEST; i++) {
    for (const [side, [dx, dy]] of Object.entries(SIDE_VECTOR) as [Side, P2][]) {
      const off = i * TRIED
      const position: P2 = [object.position[0] + dx * off, object.position[1] + dy * off]
      const there = { ...object, position }
      if (reachOf({ ...house, objects: [there] }, leaf).share < enough || !fits(there)) continue
      return `move that ${Math.round(off * 100) / 100} m to the ${side}`
    }
  }
  return undefined
}

/**
 * A room's door has to open so far, in degrees: then one gets past its leaf, as past a thing that stands beside a door.
 * Many a wardrobe stands so that a door opens 60°, and nobody minds.
 */
const PASSABLE = 50

const enoughOf = (door: Leaf) => Math.min(1, (PASSABLE * Math.PI) / 180 / Math.abs(door.hinge!.turn))

/** The doors on hinges that `wanted` asks for. */
function doorsIn(house: House, wanted: (opening: Opening, at: P2) => boolean): Told[] {
  return house.floors.flatMap((floor) =>
    floor.walls.flatMap((wall) =>
      wall.openings.flatMap((opening): Told[] => {
        const leaf = wanted(opening, wallPoint(wall, opening.at)) && leafOfDoor(house, floor, wall, opening)
        if (!leaf) return []
        const enough = enoughOf(leaf)
        const name = `${opening.type === 'glassdoor' ? 'glass door' : 'door'} ${opening.id}`
        const hinge = opening.hinge === 'right' ? 'left' : 'right'
        const other = () => {
          if (opening.type !== 'door') return undefined
          const turned = leafOfDoor(house, floor, wall, { ...opening, hinge })!
          return reachOf(house, turned).share >= enough ? `set its hinge to "${hinge}"` : undefined
        }
        return [{ leaf, item: opening, name, enough, or: other }]
      }),
    ),
  )
}

/** Whether the doors of a floor, or only these of them, still open far enough when a thing stands there. */
export function leavesDoors(house: House, floor: Floor, only?: readonly Opening[]): (object: HouseObject) => boolean {
  const leaves = floor.walls.flatMap((wall) =>
    wall.openings.flatMap((one) => (!only || only.includes(one) ? (leafOfDoor(house, floor, wall, one) ?? []) : [])),
  )
  const all = leaves.map((leaf) => ({ leaf, ball: ballAround(leaf), enough: enoughOf(leaf) }))
  const empty = { ...house, floors: house.floors.map((one) => ({ ...one, walls: [] })) }
  return (object) => {
    const reach = Math.hypot(...objectSize(object)) / 2
    const [x, y] = object.position
    return all.every(
      ({ leaf, ball, enough }) =>
        Math.hypot(ball.middle[0] - x, ball.middle[1] - y) > ball.radius + reach ||
        reachOf({ ...empty, objects: [object] }, leaf).share >= enough,
    )
  }
}
