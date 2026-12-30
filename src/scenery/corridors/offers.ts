/** What one shape has to offer for the rooms that are wished: its smallest skeletons, each with a hall at every end in turn, then larger ones. */
import type { P2, Rect } from '../../house/schema.js'
import { cm } from '../dice.js'
import { type Settled, settle } from './rows.js'
import { endsOf, type Frame, framesOf, type Shape, SHAPES, skeletonOf } from './skeleton.js'
import type { Brief } from './wishes.js'

export interface Plan extends Settled {
  frame: Frame
  /** The corridors, the spine first. */
  lanes: Rect[]
  /** Metres along the street and back from it. */
  size: P2
}

/** The smallest buildings of a shape that take the rooms, whether they fit the room there is or not. */
export interface Offer {
  shape: Shape
  /** Bays a side. */
  pairs: number
  plans: Plan[]
}

/** Bays a side to try, and metres a side: a wall is no longer than the format lets a door be from its beginning. */
const MOST = 90
export const LONGEST = 200
/** More rooms that nobody asked for, in rows with windows, and a shape with wings is too large for what is wished: so many, or this share. */
const LOOSE = 4
const SHARE = 0.1

function sizeOf(parts: Rect[]): P2 {
  const far = (i: number) => parts.map((part) => part[i]!)
  return [cm(Math.max(...far(2)) - Math.min(...far(0))), cm(Math.max(...far(3)) - Math.min(...far(1)))]
}

export const hallsOf = ({ building, rooms }: Brief): number =>
  Object.entries(rooms).reduce((sum, [name, count]) => sum + (building.rooms[name]!.at === 'end' ? count : 0), 0)

/** The first number of bays to try: what the rows must hold, without the rooms where corridors cross. */
function fewest(shape: Shape, { building, rooms }: Brief): number {
  const metres = Object.entries(rooms).reduce(
    (sum, [name, count]) => sum + (building.rooms[name]!.at === 'end' ? 0 : count * building.rooms[name]!.wide),
    0,
  )
  const crossings = SHAPES[shape].spine.length - 1
  const held = crossings * 2 * (2 * building.deep + building.corridor)
  return Math.max(0, Math.floor((metres - held) / building.bay / 2) - 1)
}

/** The rooms for a shape: what nobody counted and lies where corridors meet is there as often as usual at each such place. */
function roomsIn(shape: Shape, { building, rooms, wishes }: Brief): Record<string, number> {
  const crossings = SHAPES[shape].spine.length - 1
  const each = (name: string) => building.rooms[name]!.at === 'junction' && wishes.rooms?.[name] === undefined
  return Object.fromEntries(
    Object.entries(rooms).map(([name, count]) => [name, each(name) ? count * crossings : count]),
  )
}

/** Not a shape with wings that would mostly be empty. */
export const isFull = ({ frame, spare, rooms }: Plan) =>
  !SHAPES[frame.shape].wings || spare <= Math.max(LOOSE, rooms.length * SHARE)

/** The room there is: what is wished, and no side longer than a wall can be. */
const roomOf = ({ wishes: { size } }: Brief): P2 =>
  size ? [Math.min(size[0], LONGEST), Math.min(size[1], LONGEST)] : [LONGEST, LONGEST]

const within = ([wide, deep]: P2, [w, d]: P2) => w <= wide && d <= deep

/** A plan to build: it fits the room there is and is full enough. */
export function goes(brief: Brief): (plan: Plan) => boolean {
  const room = roomOf(brief)
  return (plan) => within(room, plan.size) && isFull(plan)
}

/** All buildings of a shape with so many bays a side that take the rooms. With `room`: only skeletons that fit it. */
function plansAt(shape: Shape, pairs: number, brief: Brief, room?: P2): Plan[] {
  const { building, seed } = brief
  const rooms = roomsIn(shape, brief)
  return framesOf(shape, pairs, building).flatMap((frame) => {
    const skeleton = skeletonOf(frame, building)
    if (room && !within(room, sizeOf(skeleton.parts))) return []
    return skeleton.ends.flatMap((_, turn): Plan[] => {
      const settled = settle(skeleton, rooms, building, seed, turn)
      return settled ? [{ ...settled, frame, lanes: skeleton.lanes, size: sizeOf(settled.parts) }] : []
    })
  })
}

/** None when the shape has too few ends for the halls, or the rooms are too many. */
export function offerOf(shape: Shape, brief: Brief): Offer {
  if (hallsOf(brief) <= endsOf(shape))
    for (let pairs = fewest(shape, brief); pairs <= MOST; pairs++) {
      const plans = plansAt(shape, pairs, brief)
      if (plans.length) return { shape, pairs, plans }
    }
  return { shape, pairs: MOST + 1, plans: [] }
}

/** More bays a side than these, and no skeleton of the shape fits the room there is: its bar and its wings would be too long. */
function mostIn(shape: Shape, brief: Brief): number {
  const { bay, deep, corridor } = brief.building
  const { spine, wings } = SHAPES[shape]
  const across = 2 * deep + corridor
  const crossings = spine.length - 1
  const bays = (metres: number) => Math.max(0, Math.floor(cm(metres / bay)))
  const [wide, far] = roomOf(brief)
  return Math.min(MOST, bays(wide - crossings * across) + (wings ? crossings * bays(far - across) : 0))
}

/**
 * The plans to build with so many bays a side or more, the fewest that go: with longer wings the bar is shorter, so more
 * bays may fit where fewer don't. Only skeletons that fit are filled. It stops where those are so large that all are mostly empty.
 */
export function fitting(shape: Shape, brief: Brief, from = fewest(shape, brief)): Plan[] {
  if (hallsOf(brief) > endsOf(shape)) return []
  const room = roomOf(brief)
  for (let pairs = from, most = mostIn(shape, brief); pairs <= most; pairs++) {
    const plans = plansAt(shape, pairs, brief, room)
    const good = plans.filter(goes(brief))
    if (good.length) return good
    if (plans.length && !plans.some(isFull)) break
  }
  return []
}
