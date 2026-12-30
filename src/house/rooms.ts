/**
 * Rooms that a file furnishes, "living.room.ts": what comes out of one, and how it gets into the house for everything that
 * only looks at it. Its things are like those written by hand, called "living.sofa". What runs the files is in `src/props/`.
 */
import { asOther, changedHouse } from './changes.js'
import { bounds } from './plan.js'
import type { FindProp, PropFault } from './props.js'
import type { Change, Control, Floor, House, HouseObject, Room, Surface } from './schema.js'
import { readStands } from './rests.js'
import { isStairs } from './stairs.js'
import { validateHouse } from './validate.js'

/** What the file of a room made of it, without the changes by hand. */
export interface Furnished {
  /** In the house as if they were written there; each names its file in `from`. */
  things: HouseObject[]
  walls?: Surface
  floor?: Surface
  /** What can be set, with the values of now. */
  controls: Control[]
  /** The file it came out of, where a look says which one stands for the kind. */
  file?: string
  /** What there was no room for, by the names in the file, what matters most first. */
  left: string[]
  faults: PropFault[]
}
export type FindRoom = (house: House, room: Room) => Furnished | undefined

export const isFurnished = (room: Room): room is Room & { from: string } => room.from !== undefined
export const idIn = (room: Room, name: string): string => `${room.id}.${name}`

/** All that decides how a room is furnished: another text, another arrangement. */
export function roomKey(house: House, floor: Floor, room: Room): string {
  const { id, from, options, seed, look, outline } = room
  const [w, s, e, n] = bounds(outline)
  const below = house.floors[house.floors.indexOf(floor) - 1]?.id
  const there = house.objects.filter(({ floor: on, position: [x, y], type }) =>
    on === floor.id ? x > w - 1 && x < e + 1 && y > s - 1 && y < n + 1 : on === below && isStairs(type),
  )
  const walls = floor.walls.map(({ from, to, thickness, openings }) => [from, to, thickness, openings])
  return JSON.stringify([
    id,
    from,
    options,
    seed,
    [house.look, look],
    outline,
    floor.height,
    floor.elevation,
    walls,
    there,
  ])
}

/** The things of a room as somebody has changed them by hand, and what is wrong with those changes. */
export function thingsOf(
  house: House,
  room: Room,
  { things }: Furnished,
): { things: HouseObject[]; faults: PropFault[] } {
  if (!room.changes || !Object.keys(room.changes).length) return { things, faults: [] }
  const length = idIn(room, '').length
  const alone: House = {
    ...house,
    scene: { ...house.scene, zones: [] },
    floors: house.floors.map((floor) => ({ ...floor, walls: [], rooms: [] })),
    roofs: [],
    objects: things.map((one) =>
      standingOn({ ...one, id: one.id.slice(length) }, (id) => (id.startsWith(idIn(room, '')) ? id.slice(length) : id)),
    ),
  }
  for (const key of ['building', 'lines', 'circuits', 'underlays', 'films', 'look'] as const) delete alone[key]
  // What else is wrong with the house is no matter of these changes.
  const known = new Set(validateHouse(alone))
  const wrongWith = (one: House) => validateHouse(one).find((message) => !known.has(message))
  const { house: next, faults } = changedHouse(alone, room.changes, wrongWith)
  const own = new Set(next.objects.map(({ id }) => id))
  const back = (id: string) => (own.has(id) ? idIn(room, id) : id)
  return { things: next.objects.map((one) => standingOn({ ...one, id: idIn(room, one.id) }, back)), faults }
}

/** The same thing on the same surface, where what it stands on is called otherwise. */
function standingOn(object: HouseObject, idOf: (id: string) => string): HouseObject {
  if (object.stands === undefined) return object
  const { id, name } = readStands(object.stands)
  return { ...object, stands: name === undefined ? idOf(id) : `${idOf(id)}/${name}` }
}

/** The rooms as they are in a house to look at: no file has these. */
const filledRooms = new WeakSet<Room>()
export const isFilledRoom = (room: Room): boolean => filledRooms.has(room)

/**
 * The house with the things of its rooms among its own. `settled`: as a file, in which they are written down and the rooms
 * name no program any more; else it is one to look at.
 */
export function withRooms(house: House, of: FindProp | undefined, settled?: (room: Room) => boolean): House {
  const things: HouseObject[] = []
  const floors = house.floors.map((floor) => {
    const rooms = floor.rooms.map((room) => {
      const made = isFurnished(room) && (!settled || settled(room)) ? of?.room?.(house, room) : undefined
      // Where nothing came of it the name of the file has to stay.
      if (!made || (settled && !made.things.length)) return room
      things.push(...thingsOf(house, room, made).things)
      const { from, options, seed, changes, ...own } = room
      const painted = { ...own, ...(made.walls && { walls: made.walls }), ...(made.floor && { floor: made.floor }) }
      const next: Room = settled ? painted : { ...room, ...painted }
      if (!settled) filledRooms.add(next)
      return next
    })
    return rooms.every((room, i) => room === floor.rooms[i]) ? floor : { ...floor, rooms }
  })
  if (floors.every((floor, i) => floor === house.floors[i])) return house
  return { ...house, floors, objects: [...house.objects, ...things] }
}

type Fields = Record<string, unknown>
const without = <T extends object>(own: T, other: T): Fields =>
  Object.fromEntries(
    Object.entries(own).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify((other as Fields)[key])),
  )

/**
 * The things of the rooms among those of a house while that is changed by hand, as any other. Then they are taken out again,
 * and what has changed about them is in the `changes` of their room.
 */
export class RoomGuests {
  /** `made`: without the changes there are already. */
  readonly #things = new Map<
    string,
    { room: string; from: string; name: string; made: HouseObject; was: HouseObject }
  >()

  constructor(draft: House, of: FindProp | undefined) {
    if (!of?.room) return
    for (const { rooms } of draft.floors)
      for (const room of rooms) {
        const made = isFurnished(room) ? of.room(draft, room) : undefined
        if (!made) continue
        const all = new Map(made.things.map((one) => [one.id, one]))
        for (const was of thingsOf(draft, room, made).things) {
          draft.objects.push(structuredClone(was))
          const name = was.id.slice(idIn(room, '').length)
          this.#things.set(was.id, { room: room.id, from: room.from!, name, made: all.get(was.id)!, was })
        }
      }
  }

  /** The ids of the rooms that have other changes now. */
  leave(draft: House): string[] {
    if (!this.#things.size) return []
    const now = new Map(draft.objects.map((object) => [object.id, object]))
    const others: string[] = []
    for (const [id, { room: at, from, name, made, was }] of this.#things) {
      const room = draft.floors.flatMap(({ rooms }) => rooms).find((one) => one.id === at)
      // Another file has other things.
      if (room?.from !== from) continue
      const object = now.get(id)
      // Taking an option away again is a change as well.
      if (object && !Object.keys({ ...without(object, was), ...without(was, object) }).length) continue
      const change = changeOf(made, object)
      const { [name]: _, ...rest } = room.changes ?? {}
      room.changes = { ...rest, ...(change && { [name]: change }) }
      if (!Object.keys(room.changes).length) delete room.changes
      others.push(at)
    }
    draft.objects = draft.objects.filter(({ id }) => !this.#things.has(id))
    return [...new Set(others)]
  }
}

/** What makes this of that, as a change by hand; nothing when it is as it was. */
function changeOf(was: HouseObject, now: HouseObject | undefined): 'none' | Change | undefined {
  if (!now) return 'none'
  const isOther = now.from !== undefined && now.from !== was.from
  if (isOther) was = asOther(was)
  const fields: Change = without(now, was)
  for (const key of Object.keys(was)) if ((now as unknown as Fields)[key] === undefined) fields[key] = null
  if (fields.options && !isOther) {
    // One that its room gave it and that is gone now is again as its room gives it.
    fields.options = without(now.options!, was.options ?? {}) as typeof now.options
    if (!Object.keys(fields.options!).length) delete fields.options
  }
  return Object.keys(fields).length ? fields : undefined
}
