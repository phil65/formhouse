/** All the buildings that take what is wished: the smallest skeletons of a shape, each with a hall at every end in turn. */
import type { P2, Rect } from '../../house/schema.js'
import { chance, cm } from '../dice.js'
import { CannotPlan } from '../plans/wishes.js'
import { type Settled, settle } from './rows.js'
import { endsOf, type Frame, framesOf, SHAPE_NAMES, type Shape, SHAPES, skeletonOf } from './skeleton.js'
import type { Brief } from './wishes.js'

export interface Plan extends Settled {
  frame: Frame
  /** The corridors, the spine first. */
  lanes: Rect[]
  /** Metres along the street and back from it. */
  size: P2
}

/** Bays a side to try, and metres a side: a wall is no longer than the format lets a door be from its beginning. */
const MOST = 90
const LONGEST = 200
/** More rooms that nobody asked for, in rows with windows, and a shape with wings is too large for what is wished: so many, or this share. */
const LOOSE = 4
const SHARE = 0.1
/** Without a wish for one: a bar with a wing where there are rooms enough for that. */
const TIERS: Shape[][] = [['L', 'T'], ['bar'], ['U', 'comb']]

function sizeOf(parts: Rect[]): P2 {
  const far = (i: number) => parts.map((part) => part[i]!)
  return [cm(Math.max(...far(2)) - Math.min(...far(0))), cm(Math.max(...far(3)) - Math.min(...far(1)))]
}

const hallsOf = ({ building, rooms }: Brief): number =>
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

/** The smallest buildings of a shape for these rooms. None when it has too few ends for the halls, or would be too long. */
export function plansOf(shape: Shape, brief: Brief): Plan[] {
  const { building, seed } = brief
  const rooms = roomsIn(shape, brief)
  if (hallsOf(brief) > endsOf(shape)) return []
  for (let pairs = fewest(shape, brief); pairs <= MOST; pairs++) {
    const plans = framesOf(shape, pairs, building).flatMap((frame) => {
      const skeleton = skeletonOf(frame, building)
      return skeleton.ends.flatMap((_, turn): Plan[] => {
        const settled = settle(skeleton, rooms, building, seed, turn)
        return settled ? [{ ...settled, frame, lanes: skeleton.lanes, size: sizeOf(settled.parts) }] : []
      })
    })
    if (plans.length) return plans.filter(({ size }) => Math.max(...size) <= LONGEST)
  }
  return []
}

const a = (shape: Shape) => (shape === 'L' ? 'an L' : `a ${shape}`)
const fitsIn = (size: P2 | undefined, plan: Plan) => !size || (plan.size[0] <= size[0] && plan.size[1] <= size[1])
/** Not a shape with wings that would mostly be empty. */
const isFull = ({ frame, spare, rooms }: Plan) =>
  !SHAPES[frame.shape].wings || spare <= Math.max(LOOSE, rooms.length * SHARE)

/** Why no shape of these takes the rooms, and what would. */
function refusal(brief: Brief, tried: Shape[], found: Plan[]): CannotPlan {
  const { size, shape } = brief.wishes
  const halls = hallsOf(brief)
  const ends = Math.max(...tried.map(endsOf))
  if (halls > ends) {
    const more = shape && SHAPE_NAMES.find((one) => endsOf(one) >= halls)
    const has = shape ? `${a(shape)} has ${ends}` : `no shape has more than ${ends}`
    return new CannotPlan(
      'rooms',
      `${halls} halls each need the end of a corridor, and ${has}: ask for ${ends} at most${more ? `, or choose shape: "${more}"` : ''}`,
    )
  }
  if (!found.length) return new CannotPlan('rooms', `too many rooms for one storey: ask for fewer`)
  if (shape && !found.some(isFull))
    return new CannotPlan(
      'shape',
      `too few rooms for ${a(shape)}, most of its rows would be storerooms: ask for more rooms, or leave out shape`,
    )
  const [wide, deep] = size!
  const over = ({ size: [w, d] }: Plan) => Math.max(0, w - wide) + Math.max(0, d - deep)
  const nearest = tried.flatMap((one) => {
    const plans = found.filter((plan) => plan.frame.shape === one && isFull(plan))
    if (!plans.length) return []
    const best = plans.reduce((best, plan) => (over(plan) < over(best) ? plan : best))
    return [`${best.size[0]} by ${best.size[1]} m as ${a(one)}`]
  })
  const other = SHAPE_NAMES.find(
    (one) => !tried.includes(one) && plansOf(one, brief).some((plan) => fitsIn(size, plan)),
  )
  return new CannotPlan(
    'size',
    `these rooms need ${nearest.join(', or ')}, and size is ${wide} by ${deep}: ${other ? `choose shape: "${other}", ` : ''}give more room, or ask for fewer rooms`,
  )
}

/** The buildings to try, in the order of the seed. What can't be is refused with what would go. */
export function search(brief: Brief): Plan[] {
  const { size, shape } = brief.wishes
  const tiers = shape ? [[shape]] : TIERS
  const found: Plan[] = []
  for (const tier of tiers) {
    const plans = tier.flatMap((one) => plansOf(one, brief))
    found.push(...plans)
    const fitting = plans.filter((plan) => fitsIn(size, plan) && isFull(plan))
    if (fitting.length)
      return fitting
        .map((plan, i) => ({ plan, at: chance(brief.seed, 'plan', i) }))
        .sort((a, b) => a.at - b.at)
        .map(({ plan }) => plan)
  }
  throw refusal(brief, tiers.flat(), found)
}
