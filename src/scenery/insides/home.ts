/**
 * The best home somebody can have in a house: which place the stairs get, and what is where on each storey. Several households are
 * tried where the first one doesn't go in well. In a house of flats each storey is a home, or several.
 */
import { openingRooms } from '../../house/place.js'
import { bounds, clearArea, clearSize } from '../../house/plan.js'
import type { Floor, P2, Rect, Room } from '../../house/schema.js'
import type { Steps } from '../../steps.js'
import { chance } from '../dice.js'
import type { Wishes } from '../schema.js'
import { type Filled, Filler, type Fixed, type Placed } from './fill.js'
import { doorway, type Frame, framesFrom, type Place, type Storey } from './frames.js'
import { wantsOf } from './household.js'
import type { Stacked } from './index.js'
import { type Edge, EDGES, type Hole, type Shell, spanOf } from './shell.js'
import { THIN } from './walls.js'
import { ASIDE, liesAt, SIDES } from './wishes.js'

/** Square metres a hall takes of a storey: with stairs, and without; and what the walls between rooms take of the rest. */
const HALL = 10
const HALL_FLAT = 4.5
const NET = 0.93
/** How much worse a home may be than the best one, for not all to be the same: by where its stairs are, and by its rooms. */
const TASTE = 5
const TASTE_ROOMS = 3
/** So bad a home is not taken before another household has been tried, and so many of them there are. */
const POOR = 22
const TRIES = 3
/** What it costs that a storey isn't divided, with its stairs in the only room. */
const WHOLE = 12
/** So many ways to divide a home without stairs are tried, and one of several flats on a storey. */
const MOST_WAYS = 12
const MOST_FLAT = 8

/** A storey of a home as it is to be divided. */
export interface Level extends Stacked {
  shell: Shell
  /** From the ground up, 0 where the home begins. */
  level: number
  /** The rooms beside the one that is divided. */
  others: Room[]
  fixed: Fixed[]
}

/** What a room beside the others is like: nobody divides it. */
export function fixedOf(floor: Floor, room: Room, { rect, holes }: Shell, isEntry: boolean): Fixed {
  const [short, long] = clearSize(floor, room).toSorted((a, b) => a - b) as P2
  const isLit = floor.walls.some((wall) =>
    wall.openings.some((one) => one.type !== 'door' && wall.exterior && openingRooms(floor, wall, one).includes(room)),
  )
  const [w, s, e, n] = bounds(room.outline)
  const lines = holes.flatMap(({ kind, edge, from, to }): Rect[] => {
    if (kind !== 'room') return []
    const line: Rect = edge % 2 ? [from, rect[edge], to, rect[edge]] : [rect[edge], from, rect[edge], to]
    return line[0] > w - 0.3 && line[2] < e + 0.3 && line[1] > s - 0.3 && line[3] < n + 0.3 ? [line] : []
  })
  return { lie: { size: clearArea(floor, room), short, long, isLit, isEntry, isFront: false, isBack: true }, lines }
}

/** Square metres of a house that is too large for one family, on so many storeys, and of a storey that is enough for a home. */
const TOO_LARGE = 270
const FOR_FLATS = 3
const FLAT_LEAST = 76

/** Whether each storey is a home of its own. Whoever wishes for rooms has the whole house. */
export function isOfFlats(storeys: readonly (Storey & Stacked)[], { bedrooms, baths, rooms }: Wishes): boolean {
  if (bedrooms !== undefined || baths !== undefined || rooms?.length) return false
  const lived = storeys.filter(({ high, isWay }) => !high && !isWay)
  const sizes = lived.map(({ room }) => sizeOf(room))
  return lived.length >= FOR_FLATS && Math.min(...sizes) > FLAT_LEAST && sizes.reduce((a, b) => a + b, 0) > TOO_LARGE
}

const sizeOf = ({ outline }: Room) => sizeIn(bounds(outline))
const sizeIn = ([w, s, e, n]: Rect) => (e - w) * (n - s)

/** What counts of a storey; one of several flats on it has no rooms beside it. */
type Divided = Pick<Level, 'shell' | 'fixed'> & Partial<Pick<Level, 'floor' | 'others'>>
/** What a home of one storey or more needs, for a household. */
interface Household {
  levels: readonly Divided[]
  /** For each place of the stairs the frames of these storeys, and what is wrong with it. */
  places: readonly Pick<Place, 'cost' | 'storeys'>[]
  hasStairs: boolean
}
interface Found {
  cost: number
  /** So many rooms are missing that every home has. */
  lacks: number
  place: number
  storeys: Filled[]
}

/** Where a kitchen lies at a side of the storey: at an outer wall there and in that half, as `liesAt` sees it later. */
function kitchenAt({ shell, floor, others = [] }: Divided, side: Edge): Filler['kitchen'] {
  const { rect: own, holes } = shell
  const middle = ([w, s, e, n]: Rect) => (side % 2 ? s + n : w + e) / 2
  const whole = floor ? bounds(floor.rooms.flatMap((room) => (room.open ? [] : room.outline))) : own
  const beside = holes.filter(({ kind, edge }) => kind === 'room' && edge === side)
  return {
    isThere(rect) {
      const [from, to] = spanOf(rect, side)
      const isOuter = !beside.some((one) => (from + to) / 2 > one.from && (from + to) / 2 < one.to)
      const off = (middle(rect) - middle(whole)) * (side < 2 ? -1 : 1)
      return isOuter && Math.abs(rect[side] - own[side]) < 0.01 && off > ASIDE + 0.05
    },
    fixed: others.map((room) => !!floor && liesAt(floor, room, side)),
  }
}

function* bestOf({ levels, places, hasStairs }: Household, seed: string, wishes: Wishes): Steps<Found> {
  const kitchen = wishes.kitchen === undefined ? undefined : kitchenAt(levels[0]!, SIDES[wishes.kitchen])
  const spaces = levels.map(({ shell, fixed }) => ({
    size: sizeIn(shell.rect) * NET - (hasStairs ? HALL : HALL_FLAT),
    fixed: fixed.map(({ lie }) => lie.size),
  }))
  let best: Found | undefined
  for (let k = 0; k < 2 * TRIES && !(best && best.cost < POOR * levels.length); k++) {
    // Once more, and all of it, where something is missing that every home has.
    const isThorough = k >= TRIES
    if (isThorough && !best!.lacks) break
    const nth = k % TRIES
    const wants = wantsOf(spaces, wishes, nth ? `${seed} ${nth}` : seed, isThorough && nth > 0)
    const fillers = levels.map(({ shell }, i) => new Filler(shell, wants[i]!, i ? undefined : kitchen, isThorough))
    for (const [p, place] of places.entries()) {
      let cost = chance(seed, 'place', p) * TASTE + place.cost
      const storeys: Filled[] = []
      for (const [i, { fixed, shell }] of levels.entries()) {
        const filler = fillers[i]!
        let least = filler.whole(shell.rect, fixed)
        least.cost += hasStairs ? WHOLE : 0
        for (const [f, frame] of place.storeys[i]!.entries()) {
          const made = yield* filler.filled(frame, fixed, Math.min(least.cost, (best?.cost ?? Infinity) - cost))
          if (!made) continue
          made.cost += chance(seed, 'frame', p, i, f) * TASTE_ROOMS
          if (made.cost < least.cost) least = made
        }
        storeys.push(least)
        cost += least.cost
        if (best && cost >= best.cost) break
      }
      if (!best || cost < best.cost) {
        const lacks = storeys.reduce((sum, one) => sum + one.lacks, 0)
        best = { cost, lacks, place: p, storeys }
      }
    }
  }
  return best!
}

/** `places`: where the stairs may be, none where there are none. */
export function* homeIn(
  levels: readonly Level[],
  places: readonly Place[] | undefined,
  seed: string,
  wishes: Wishes,
  areFlats: boolean,
): Steps<Omit<Found, 'cost'>> {
  if (!places) {
    const around = [{ cost: 0, storeys: [framesFrom(levels[0]!.shell, MOST_WAYS)] }]
    return yield* bestOf({ levels: levels.slice(0, 1), places: around, hasStairs: false }, seed, wishes)
  }
  if (!areFlats) return yield* bestOf({ levels, places, hasStairs: true }, seed, wishes)
  // Where the stairs of a house of flats are is up to its landings.
  const lookOf = ({ cost, storeys }: Place) => storeys.reduce((sum, [one]) => sum + (one?.cost ?? NEVER_FLATS), cost)
  const looks = places.map((one, p) => lookOf(one) + chance(seed, 'place', p) * TASTE)
  const place = looks.indexOf(Math.min(...looks))
  const { storeys: frames } = places[place]!
  const known = new Map<string, Filled>()
  const storeys: Filled[] = []
  for (const [i, level] of levels.entries()) {
    // High up all storeys are alike: there are two plans, one above the other.
    const own = `${seed}/${i < DIFFERENT ? i : DIFFERENT + (i % 2)}`
    const key = `${own} ${JSON.stringify(level.shell)}`
    let made = known.get(key)
    if (!made) {
      const [frame] = frames[i]!
      const wished = i ? {} : wishes
      made =
        frame?.areFlats && !level.fixed.length
          ? yield* flatsAround(level.shell, frame, own, wished)
          : (yield* bestOf(
              { levels: [level], places: [{ cost: 0, storeys: [frames[i]!] }], hasStairs: true },
              own,
              wished,
            )).storeys[0]!
      known.set(key, made)
    }
    storeys.push(made)
  }
  return { place, storeys, lacks: 0 }
}
/** So many storeys from the ground up are each planned by themselves. */
const DIFFERENT = 2
const NEVER_FLATS = 100

/** A flat in each block around a landing. */
function* flatsAround(shell: Shell, frame: Frame, seed: string, wishes: Wishes): Steps<Filled> {
  const rooms: Placed[] = []
  for (const [flat, block] of frame.blocks.entries()) {
    const own = shellIn(shell, block, frame.open)
    const places = [{ cost: 0, storeys: [framesFrom(own, MOST_FLAT)] }]
    const { storeys } = yield* bestOf(
      { levels: [{ shell: own, fixed: [] }], places, hasStairs: false },
      `${seed}/${flat}`,
      flat ? {} : wishes,
    )
    const { frame: inner, hub, kind, rooms: all } = storeys[0]!
    const first = rooms.length
    rooms.push({ rect: inner?.hub ?? block, flat, ...((hub ?? kind) && { kind: hub ?? kind! }) })
    for (const { by, ...room } of all) rooms.push({ ...room, flat, by: by === undefined ? first : first + 1 + by })
  }
  return { cost: 0, lacks: 0, frame, rooms, fixed: [] }
}

/** Part of a storey as a shell of its own, with a door in the middle of where one can walk to it. */
function shellIn({ rect, depth, holes }: Shell, part: Rect, open: readonly Rect[]): Shell {
  const isOuter = EDGES.map((edge) => Math.abs(part[edge] - rect[edge]) < 0.01)
  const own = holes.flatMap(({ isWayIn: _, ...hole }): Hole[] => {
    const [low, high] = spanOf(part, hole.edge)
    const [from, to] = [Math.max(hole.from, low), Math.min(hole.to, high)]
    return isOuter[hole.edge] && to - from > 0.1 ? [{ ...hole, from, to }] : []
  })
  const line = open.toSorted((a, b) => doorway(part, [b]) - doorway(part, [a]))[0]!
  const isUpright = line[2] - line[0] < 0.001
  const edge = EDGES.find(
    (one) => one % 2 === (isUpright ? 0 : 1) && Math.abs(part[one] - line[isUpright ? 0 : 1]) < 0.01,
  )
  if (edge !== undefined) {
    const [low, high] = spanOf(part, edge as Edge)
    const [from, to] = isUpright ? [line[1], line[3]] : [line[0], line[2]]
    const middle = (Math.max(low, from) + Math.min(high, to)) / 2
    own.push({ edge, from: middle - 0.5, to: middle + 0.5, kind: 'door', isWayIn: true })
  }
  return { rect: part, depth: EDGES.map((one) => (isOuter[one] ? depth[one] : THIN / 2)) as Shell['depth'], holes: own }
}
