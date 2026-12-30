/** How far something opens before it meets something, and what is said when that isn't far. */
import { objectSize } from './catalog.js'
import { columnsNear } from './filled.js'
import { find } from './find.js'
import { jointsOf } from './joints.js'
import { ballAround, boxAround, type Leaf, leafOfDoor, leavesOfThing, openAt, wayOf } from './leaf.js'
import {
  type Block,
  type Hit,
  hitsAt,
  isInColumns,
  restingPose,
  STEP,
  type Surroundings,
  surroundings,
  TOUCH,
} from './motion.js'
import { isUnder } from './place.js'
import { SIDE_VECTOR, wallPoint } from './plan.js'
import { liftOf } from './rests.js'
import type { Floor, House, HouseObject, Opening, P2, Side } from './schema.js'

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

/** All that can be in the way of these leaves, of one door or one thing. */
function aroundThem(house: House, leaves: Leaf[], isAway = (_: HouseObject) => false): Surroundings {
  const others = house.objects.flatMap((one) => (MOVING.has(one.type) || isAway(one) ? one.id : []))
  return surroundings(house, { away: new Set([...leaves[0]!.away, ...others]), near: ballAround(...leaves) })
}

/** A thing by itself, as high as it is in the house: what it stands on isn't there to say so. */
const alone = (house: Pick<House, 'objects'>, object: HouseObject): HouseObject[] => [
  object.stands === undefined ? object : { ...object, stands: undefined, lift: liftOf(house, object) },
]

/** What a leaf meets that it isn't in when it is shut. */
interface Sweep {
  /** At this share of its way. */
  at(share: number): Hit | undefined
  /** False if it may meet something on its way up to there: that takes a closer look. Mostly nothing is near. */
  isFree(until: number): boolean
}

function sweepOf(leaf: Leaf, around: Surroundings): Sweep {
  const { house } = around
  const inTheWay = (moved: Block[]) =>
    hitsAt(moved, around).filter(
      ({ kind, id, tight }) =>
        !tight && kind !== 'opening' && !(kind === 'wall' && id === leaf.wall) && (kind !== 'thing' || isIn(moved, id)),
    )
  /** Of a piece the boxes around its parts were asked for only: a leaning one leaves most of it free. */
  const isIn = (moved: Block[], id: string) => {
    const object = house.objects.find((one) => one.id === id)!
    if (object.type !== 'custom') return true
    const { z } = restingPose(house, object)
    return moved.some((block) => {
      const columns = columnsNear(object, block)
      return !columns || isInColumns(block, columns, z)
    })
  }
  const key = ({ kind, id }: Hit) => `${kind} ${id}`
  let shut: Map<string, number> | undefined
  // What it is deep in when it is shut is around it, such as a roof over a porch: another warning, or none.
  const whenShut = () =>
    (shut ??= new Map(
      inTheWay(openAt(leaf, 0)).map((hit) => [key(hit), hit.amount > DEEP ? Infinity : hit.amount] as const),
    ))
  const first = (moved: Block[]) =>
    inTheWay(moved).find((hit) => hit.amount > (whenShut().get(key(hit)) ?? -Infinity) + TOUCH.wall)
  return {
    at: (share) => first(openAt(leaf, share)),
    isFree: (until) => !first([boxAround(leaf, until)]),
  }
}

/** How far it opens until it meets something. */
export function reachOf(house: House, leaf: Leaf, around = aroundThem(house, [leaf])): Reach {
  const sweep = sweepOf(leaf, around)
  if (sweep.isFree(1)) return { share: 1 }
  const steps = Math.max(1, Math.ceil(wayOf(leaf) / STEP))
  for (let i = 1; i <= steps; i++) {
    let hit = sweep.at(i / steps)
    if (!hit) continue
    let [free, stuck] = [(i - 1) / steps, i / steps]
    for (let half = 0; half < 6; half++) {
      const share = (free + stuck) / 2
      const at = sweep.at(share)
      if (at) [stuck, hit] = [share, at]
      else free = share
    }
    return { share: free, meets: { kind: hit.kind, id: hit.id } }
  }
  return { share: 1 }
}

/** The same for all that opens on a thing: they have the same around them, without the chairs. */
function reachesOf(house: House, object: HouseObject): (Reach & { leaf: Leaf })[] {
  const leaves = leavesOfThing(house, object)
  if (!leaves.length) return []
  const around = aroundThem(house, leaves, isLight)
  return leaves.map((leaf) => ({ leaf, ...reachOf(house, leaf, around) }))
}

/** Between two looks at a leaf where many places are tried for something: only what is thinner may slip through. */
const COARSE = 0.15

/** Whether it opens so far: `reachOf` looks closer, and takes longer. */
function opensBy(leaf: Leaf, enough: number, around: Surroundings): boolean {
  const sweep = sweepOf(leaf, around)
  if (sweep.isFree(enough)) return true
  // Mostly it is the end where something is in the way.
  const steps = Math.max(1, Math.ceil((wayOf(leaf) * enough) / COARSE))
  for (let i = steps; i > 0; i--) if (sweep.at((enough * i) / steps)) return false
  return true
}

/**
 * How far the door of a room with this id opens as the house stands, from 0 to 1, and what it meets then; of a piece of
 * furniture the door, drawer or lid with this name, or the first one. Undefined for what has none, and for doors of rooms
 * without hinges: one that slides, a garage door, a window.
 */
export function opensTo(house: House, id: string, name?: string): Reach | undefined {
  const found = find(house, id, 'opening', 'object')
  const leaf =
    found?.kind === 'object'
      ? leavesOfThing(house, found.item).find((one) => name === undefined || one.name === name)
      : found && leafOfDoor(house, found.floor, found.wall, found.item)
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
  /** Whether it has been said already that this thing stands before that door, or in that other thing. */
  isSaid(object: HouseObject, other: string): boolean
  /** Whether a thing would stand there as well as it does now. */
  fits(object: HouseObject): boolean
}

export interface SwingFault {
  key: string
  message: string
  item: object
}

/** Between two places that are tried for what is in the way, and how far off the last one is; of what has the door itself. */
const TRIED = 0.05
export const FARTHEST = 1.5
const FARTHEST_ITSELF = 0.6

/** What opens too little to be of use, of the things with these ids and of what these are in the way of. */
export function swingFaults(house: House, ids: ReadonlySet<string>, asked: Asked): SwingFault[] {
  const moved = house.objects.filter(({ id }) => ids.has(id))
  const isNear = (at: P2, reach: number) =>
    moved.some((o) => Math.hypot(o.position[0] - at[0], o.position[1] - at[1]) < reach + Math.hypot(...objectSize(o)))
  const doors = doorsIn(house, (opening, at) => ids.has(opening.id) || isNear(at, opening.width))
  const furniture = house.objects.filter(
    (one) => jointsOf(one).length > 0 && (ids.has(one.id) || isNear(one.position, 2 * Math.hypot(...objectSize(one)))),
  )
  return [
    ...doors.flatMap((told) => doorFault(house, ids, asked, told)),
    ...furniture.flatMap((object) => thingFaults(house, ids, asked, object)),
  ]
}

const thingIn = (house: House, { kind, id }: Stop) =>
  kind === 'thing' ? house.objects.find((one) => one.id === id) : undefined

function doorFault(house: House, ids: ReadonlySet<string>, asked: Asked, told: Told): SwingFault[] {
  const { leaf, name, item, enough } = told
  const { share, meets } = reachOf(house, leaf)
  if (!meets || share >= enough || !(ids.has(leaf.id) || ids.has(meets.id))) return []
  const object = thingIn(house, meets)
  if (object && asked.isSaid(object, leaf.id)) return []
  const off = object && movedOff(object, FARTHEST, asked, (there) => isFree(house, there, [{ leaf, enough }]))
  const helps = [off && `move that ${off}`, told.or?.(meets)].filter(Boolean).join(', or ')
  const so = `${name} opens ${far(leaf, share)} only, then meets ${object ? asked.label(object) : inWords(meets)}`
  return [{ key: `${leaf.id} opens ${meets.id}`, message: `${so}: ${helps || 'more room is needed there'}`, item }]
}

const far = ({ hinge, by }: Leaf, share: number): string =>
  hinge
    ? `${Math.round((Math.abs(hinge.turn) * share * 180) / Math.PI)}°`
    : `${Math.round(Math.hypot(...by!) * share * 100) / 100} m`

const inWords = ({ kind, id }: Stop): string =>
  kind === 'wall' ? `the wall ${id}` : kind === 'ceiling' ? `the ceiling or roof of ${id}` : id

/** Whether these open far enough when only this thing is there. */
const isFree = (house: House, there: HouseObject, leaves: { leaf: Leaf; enough: number }[]): boolean =>
  leaves.every(({ leaf, enough }) => reachOf({ ...house, objects: alone(house, there) }, leaf).share >= enough)

/** How far and where to something has to go for that: the shortest way that was tried. */
function movedOff(
  object: HouseObject,
  farthest: number,
  { fits }: Asked,
  helps: (there: HouseObject) => boolean,
): string | undefined {
  for (let i = 1; i * TRIED <= farthest; i++) {
    for (const [side, [dx, dy]] of Object.entries(SIDE_VECTOR) as [Side, P2][]) {
      const off = i * TRIED
      const there = { ...object, position: [object.position[0] + dx * off, object.position[1] + dy * off] as P2 }
      if (helps(there) && fits(there)) return `${Math.round(off * 100) / 100} m to the ${side}`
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
        opensBy(leaf, enough, aroundThem({ ...empty, objects: alone(house, object) }, [leaf])),
    )
  }
}

// ---------------------------------------------------------------- doors, drawers and lids of furniture

/** One gets at what is inside from here on: of a hinge in degrees, or as a share of what it turns; of a slide as a share. */
const USEFUL = { turn: 70, share: 0.75, slide: 0.6 }
/** Chairs are pulled away before one opens something. One from a file is known by its name once its parts are filled in. */
const isLight = ({ type, from = '', name = '' }: HouseObject) =>
  type === 'chair' || /(^|\/)chair(\.prop\.ts)?$/.test(from) || /^chair\b/i.test(name)

function usefulOf({ hinge }: Leaf): number {
  if (!hinge) return USEFUL.slide
  return Math.min(USEFUL.share, (USEFUL.turn * Math.PI) / 180 / Math.abs(hinge.turn))
}

/** Of a thing, for each other one that is in the way of its doors one sentence. */
function thingFaults(house: House, ids: ReadonlySet<string>, asked: Asked, object: HouseObject): SwingFault[] {
  const stuckIn = (all: House, one: HouseObject) =>
    reachesOf(all, one).flatMap(({ leaf, share, meets }) => {
      const enough = usefulOf(leaf)
      return meets && share < enough ? [{ leaf, enough, share, meets }] : []
    })
  const groups = new Map<string, ReturnType<typeof stuckIn>>()
  const all = stuckIn(house, object)
  for (const one of all) {
    const by = `${one.meets.kind} ${one.meets.id}`
    groups.set(by, [...(groups.get(by) ?? []), one])
  }
  return [...groups.values()].flatMap((stuck): SwingFault[] => {
    const { meets } = stuck[0]!
    if (!ids.has(object.id) && !ids.has(meets.id)) return []
    const other = thingIn(house, meets)
    if (other && asked.isSaid(object, other.id)) return []
    // Those that open now have to do so afterwards, too.
    const leaves = leavesOfThing(house, object)
      .filter(({ name }) => !all.some(({ leaf }) => leaf.name === name))
      .map((leaf) => ({ leaf, enough: usefulOf(leaf) }))
    const off = other && movedOff(other, FARTHEST, asked, (there) => isFree(house, there, [...stuck, ...leaves]))
    const itself = () =>
      movedOff(object, FARTHEST_ITSELF, asked, (there) => {
        const objects = house.objects.map((one) => (one.id === there.id ? there : one))
        return !stuckIn({ ...house, objects }, there).length
      })
    const how = off ? `move that ${off}` : `move ${object.id} ${itself() ?? 'to where there is more room before it'}`
    const what = `${listed(stuck)}, then ${other ? asked.label(other) : inWords(meets)} is in the way`
    return [
      {
        key: `${object.id} opens ${meets.id}`,
        message: `${asked.label(object)} doesn't open far enough: ${what}: ${how}`,
        item: object,
      },
    ]
  })
}

/**
 * Whether the furniture of a room still opens far enough when a thing is put there, and the thing itself among the
 * others: for whoever looks for a place.
 */
export function leavesFurniture(house: House, others: readonly HouseObject[]): (object: HouseObject) => boolean {
  const heavy = others.filter((one) => !isLight(one))
  const around = { ...house, objects: [...others] }
  const all = heavy
    .flatMap((one) => leavesOfThing(around, one))
    .map((leaf) => ({ leaf, ball: ballAround(leaf), enough: usefulOf(leaf) }))
  const empty = { ...house, floors: house.floors.map((one) => ({ ...one, walls: [] })) }
  const isOn = (object: HouseObject, id: string) => isUnder({ ...house, objects: [...others, object] }, { id }, object)
  return (object) => {
    const [reach, [x, y]] = [Math.hypot(...objectSize(object)) / 2, object.position]
    const leavesAll =
      isLight(object) ||
      all.every(
        ({ leaf, ball, enough }) =>
          Math.hypot(ball.middle[0] - x, ball.middle[1] - y) > ball.radius + reach ||
          opensBy(leaf, enough, aroundThem({ ...empty, objects: alone(around, object) }, [leaf])) ||
          isOn(object, leaf.id),
      )
    if (!leavesAll) return false
    const leaves = leavesOfThing(around, object)
    const there = leaves.length ? aroundThem(around, leaves, isLight) : undefined
    return leaves.every((leaf) => opensBy(leaf, usefulOf(leaf), there!))
  }
}

/** Of many as many as one reads. */
const MOST_NAMES = 4

/** "left door 20° only, drawer 0.1 m". */
function listed(stuck: { leaf: Leaf; share: number }[]): string {
  const names = stuck.slice(0, MOST_NAMES).map(({ leaf, share }) => `${leaf.name} ${far(leaf, share)}`)
  const more = stuck.length - names.length
  return `${names.join(', ')}${more ? ` and ${more} more` : ''} only`
}
