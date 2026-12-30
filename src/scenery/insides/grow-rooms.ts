/** The rooms of a household in the empty house at hand, for an agent or the program of a house. What is there already stays. */
import { isFlight } from '../../house/meant.js'
import { frontDoor } from '../../house/names.js'
import { outerSide } from '../../house/place.js'
import { bounds, dedupeOutline, groundFloor, sideOf, wallDirection } from '../../house/plan.js'
import { floorWays } from '../../house/room-free.js'
import { isFurnished } from '../../house/rooms.js'
import type { Floor, House, HouseObject, P2, Room, Side } from '../../house/schema.js'
import { isRecord } from '../../house/shapes.js'
import { validateHouse } from '../../house/validate.js'
import type { Steps } from '../../steps.js'
import { fieldFaults } from '../check.js'
import { WISHES } from '../fields.js'
import type { Wishes } from '../schema.js'
import { withInside } from './index.js'
import type { Edge } from './shell.js'
import { liesAt, SIDES, SLEEPING, unmet } from './wishes.js'

export interface RoomWishes extends Wishes {
  /** Another one is another household; default 1. */
  seed?: number
}

/** Largest span (west-east or south-north, in metres) a home storey can have before frame search gets too large. */
const MAX_SPAN = 35
/** Most distinct corners (after dropping collinear points) an empty room outline can have before `largestIn` gets slow. */
const MAX_CORNERS = 24
/** Doors with a sill at or above this height can't be walked through (`terrain.ts`). */
const STEP_SILL = 0.3
const EDGES: Record<Side, Edge> = { west: 0, south: 1, east: 2, north: 3 }
const closed = ({ rooms }: Floor): Room[] => rooms.filter(({ open }) => !open)
const quoted = (all: readonly { id: string }[]) => all.map(({ id }) => `"${id}"`).join(', ')

/** Drop redundant collinear points along straight edges so subdivided rectangles count as 4 corners. */
function cornersOf(outline: P2[]): P2[] {
  const pts = dedupeOutline(outline)
  if (pts.length <= 3) return pts
  return pts.filter((p, i) => {
    const prev = pts[(i - 1 + pts.length) % pts.length]!
    const next = pts[(i + 1) % pts.length]!
    return Math.abs((p[0] - prev[0]) * (next[1] - p[1]) - (p[1] - prev[1]) * (next[0] - p[0])) > 1e-4
  })
}

const isStairsOn = (storeys: readonly Floor[], object: HouseObject) =>
  isFlight(object) && storeys.some(({ id }) => id === object.floor)

/** The storeys to divide, from the ground up. Throws when one of them is more than an empty room. */
function emptyStoreys(house: House): Floor[] {
  const ground = house.floors.indexOf(groundFloor(house)!)
  if (ground < 0) throw new Error('there is no storey yet: shell({size: [10, 8]}) makes an empty house')
  const storeys = house.floors.slice(ground)
  const taken = storeys.filter((floor) => closed(floor).length > 1).flatMap(closed)
  if (taken.length)
    throw new Error(
      `${quoted(taken)} are rooms already, and it divides only a house with one empty room on each storey. For another division take the last one back (undo, or mark()/back()), or begin with the empty house again, and give another seed. To change these rooms: split and join; for a whole new home: growPlan`,
    )
  for (const floor of storeys) {
    const [room] = closed(floor)
    if (!room || !floor.walls.some(({ exterior }) => exterior))
      throw new Error(`"${floor.id}" needs outer walls and one room within them: add("wall", …), then add("room", {at: [x, y]}, "${floor.id}")`) // prettier-ignore
    if (isFurnished(room)) {
      const clear = [
        'from: null',
        ...(room.seed !== undefined ? ['seed: null'] : []),
        ...(room.options !== undefined ? ['options: null'] : []),
        ...(room.changes !== undefined ? ['changes: null'] : []),
      ].join(', ')
      throw new Error(`"${room.id}" furnishes itself as "${room.from}": set("${room.id}", {${clear}}) empties it`)
    }
    const inner = floor.walls.filter(({ exterior }) => !exterior)
    if (inner.length) throw new Error(`${quoted(inner)} stand in "${room.id}" already: remove them, or go on with split`) // prettier-ignore
    const [w, s, e, n] = bounds(room.outline)
    if (e - w > MAX_SPAN || n - s > MAX_SPAN)
      throw new Error(`"${floor.id}" is ${Math.round(e - w)} x ${Math.round(n - s)} m, larger than the ${MAX_SPAN} m growRooms divides: divide large buildings with split`) // prettier-ignore
    const corners = cornersOf(room.outline)
    if (corners.length > MAX_CORNERS)
      throw new Error(`"${room.id}" has ${corners.length} corners, more than the ${MAX_CORNERS} growRooms divides: divide complex outlines with split`) // prettier-ignore
  }
  const below = house.objects.filter((one) => isStairsOn(house.floors.slice(0, ground), one))
  if (below.length)
    throw new Error(`${quoted(below)} come up from below, and it knows no way around them: divide the storeys with split`) // prettier-ignore
  return storeys
}

/** Where one comes in: the front door, or else another passable way through an outer wall. */
function entryOf(house: House, ground: Floor): { id: string; side: Edge } {
  const ways = ground.walls.flatMap((wall) =>
    wall.exterior
      ? wall.openings
          .filter(({ type, sill }) => type !== 'window' && type !== 'garage' && sill < STEP_SILL)
          .map((one) => ({ one, wall }))
      : [],
  )
  const front = frontDoor(house)
  const way = ways.find(({ one }) => one.id === front) ?? ways[0]
  if (!way)
    throw new Error(`it begins at the front door, and "${ground.id}" has no passable exterior door (sill below ${STEP_SILL} m): add("door", {id: "front-door", at: metres from its first point}, wallId) first`) // prettier-ignore
  const [dx, dy] = wallDirection(way.wall)
  const left = outerSide(ground, way.wall)
  return { id: way.one.id, side: EDGES[sideOf([-dy * left, dx * left])] }
}

/**
 * As the planner takes it: it puts in the stairs itself, minds no things, and comes in by the only outer door.
 * Cellar floors and open balconies keep their ids and elevations, without interior doors or `from` that would trigger `hasInside`.
 */
const asShell = (house: House, storeys: readonly Floor[], objects: HouseObject[], entry: string): House => ({
  ...house,
  objects: objects.map((one) => ({ ...one, floor: undefined })),
  floors: house.floors.map((floor) => {
    if (!storeys.includes(floor)) {
      return {
        ...floor,
        rooms: floor.rooms.map(({ from: _, options: __, seed: ___, changes: ____, ...room }) => room),
        walls: floor.walls.map((wall) => (wall.exterior ? wall : { ...wall, exterior: true })),
      }
    }
    return {
      ...floor,
      // Drop notes on planned rooms (else every new room gets it) and strip `from` on open balconies so `hasInside` stays false.
      rooms: floor.rooms.map(({ note, from: _, options: __, seed: ___, changes: ____, ...room }) =>
        room.open && note !== undefined ? { ...room, note } : room,
      ),
      walls: floor.walls.map((wall) => ({
        ...wall,
        openings: wall.openings.map((one) => {
          const type = one.id === entry ? 'door' : one.type === 'door' ? 'passage' : one.type
          return { ...one, type }
        }),
      })),
    }
  }),
})

const isLit = ({ walls }: Floor) =>
  walls.some(({ openings }) => openings.some(({ type }) => type === 'window' || type === 'glassdoor'))

/** What one may not expect, beside the wishes that haven't come true. `side`: where the kitchen is to lie. */
function remarks(storeys: readonly Floor[], { bedrooms, baths, kitchen }: RoomWishes, side?: Edge): string[] {
  const all = storeys.flatMap((floor) => floor.rooms.map((room) => ({ floor, room })))
  const those = (kinds: readonly string[]) => all.filter(({ room: { from } }) => from && kinds.includes(from))
  const kitchens = those(['kitchen'])
  const missing = [
    ...(kitchens.length ? [] : ['kitchen']),
    ...(baths !== undefined || those(['bath']).length ? [] : ['bath']),
    ...(bedrooms !== undefined || those(SLEEPING).length ? [] : ['bedroom']),
  ]
  const dark = storeys.filter((floor) => !isLit(floor))
  return [
    ...(missing.length ? [`no place for a ${missing.join(' or a ')}: another seed may have one, or the house is too small`] : []), // prettier-ignore
    ...(side !== undefined && kitchens.length && !kitchens.some(({ floor, room }) => liesAt(floor, room, side))
      ? [`no place for a kitchen ${kitchen}, as one sees the house from its front door`]
      : []),
    ...(dark.length ? [`no windows in ${quoted(dark)}: put them in before, for rooms to live in go where windows are`] : []), // prettier-ignore
  ]
}

/** `notes`: what could not be done, and what one may not expect. Throws when the house isn't empty or a wish can't be read. */
export function* growRooms(house: House, given: unknown = {}): Steps<{ house: House; notes: string[] }> {
  if (!isRecord(given)) throw new Error('give fields such as {bedrooms: 2, seed: 1}')
  const { seed = 1, ...rooms } = given as RoomWishes
  const [wrong] = fieldFaults('', rooms, WISHES)
  if (wrong) throw new Error(wrong.message)
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('seed must be a whole number from 0')
  const storeys = emptyStoreys(house)
  const ground = storeys[0]!
  const entry = entryOf(house, ground)

  // The planner knows only houses with their front in the south.
  const { kitchen, ...others } = rooms
  const side = kitchen && (((SIDES[kitchen] + entry.side + 3) % 4) as Edge)
  const turned = (Object.keys(SIDES) as (keyof typeof SIDES)[]).find((one) => SIDES[one] === side)
  // Only replace stairs on storeys that lead up to another planned storey; keep stairs on the top/only storey.
  const between = storeys.slice(0, -1)
  const things = house.objects.filter((one) => !isStairsOn(between, one))
  const wished = { ...others, ...(turned && { kitchen: turned }) }
  const made = yield* withInside(asShell(house, storeys, things, entry.id), String(seed), wished)

  const newStairs = made.objects.filter((one) => isStairsOn(between, one))
  const grown: House = {
    ...house,
    objects: [...things, ...newStairs],
    floors: house.floors.map((old, i) => {
      if (!storeys.includes(old)) return old
      const { rooms, walls } = made.floors[i]!
      const note = closed(old)[0]?.note
      const first = rooms.find(({ open }) => !open)
      const openRooms = new Map(old.rooms.filter(({ open }) => open).map((room) => [room.id, room]))
      return {
        ...old,
        rooms: rooms.map((room) =>
          room.open
            ? (openRooms.get(room.id) ?? room)
            : note !== undefined && room === first
              ? { ...room, note }
              : room,
        ),
        walls: [...old.walls, ...walls.slice(old.walls.length)],
      }
    }),
  }
  const shut = storeys.slice(1).find((_, i) => !newStairs.some((one) => isStairsOn([storeys[i]!], one)))
  const isWhole = grown.floors.every(({ walls }, i) => walls.length === house.floors[i]!.walls.length)
  if (shut || (isWhole && storeys.length < 2))
    throw new Error(`it found no ${shut ? `place for stairs up to "${shut.id}"` : `way to divide "${ground.id}"`}: that is too small, or its walls don't meet at right angles. split cuts any room`) // prettier-ignore
  const [broken] = validateHouse(grown)
  if (broken) throw new Error(broken)

  // Ensure every generated room can be reached from its floor's entry (e.g. a very low roof can block all interior doors).
  const plannedStoreys = grown.floors.filter((_, i) => storeys.includes(house.floors[i]!))
  const bare: House = { ...grown, objects: newStairs }
  const isolated = plannedStoreys.flatMap((floor) => {
    const reached = floorWays(bare, floor)
    return closed(floor).filter((room) => !reached.has(room))
  })
  if (isolated.length)
    throw new Error(`it could not put doors into ${quoted(isolated)} (the ceiling or roof may be too low for an interior door): raise the storey or roof, or divide with split`) // prettier-ignore

  const plannedHouse: House = { ...grown, floors: plannedStoreys }
  const notes = unmet(plannedHouse, others, false, 'another seed or a larger house').map(({ message }) => message)
  return { house: grown, notes: [...notes, ...remarks(plannedStoreys, rooms, side)] }
}
