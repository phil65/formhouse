/**
 * Rooms that a file furnishes, "living.room.ts": what comes out of one, and how it gets into the house for everything that
 * only looks at it. Its things are like those written by hand, called "living.sofa". What runs the files is in `src/props/`.
 */
import { basisOf, changedHouse } from './changes.js'
import { isPlug } from './lines.js'
import { bounds } from './plan.js'
import type { FindProp, PropFault } from './props.js'
import type { Change, Control, Floor, House, HouseObject, Room, Surface } from './schema.js'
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
  /** The other rooms of its house: a lamp may be plugged in next door. */
  others?: FindRoom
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

const namesIn = (house: House, room: Room): Set<string> => {
  const start = idIn(room, '')
  return new Set(house.objects.flatMap(({ id }) => (id.startsWith(start) ? [id.slice(start.length)] : [])))
}
/** What a room makes and the house has under the same id: what somebody wrote stays, and that is told. */
export function twice(house: House, room: Room, { things }: Furnished): PropFault[] {
  const written = namesIn(house, room)
  return things.flatMap(({ id }): PropFault[] => {
    const name = id.slice(idIn(room, '').length)
    if (!written.has(name) || room.changes?.[name] === 'none') return []
    const message = `makes a "${name}" that is left out: the house has an object "${id}" already, give that another id to have both`
    return [{ severity: 'warning', message }]
  })
}

const outletIn = (change: 'none' | Change): unknown => (change === 'none' ? undefined : change.outlet)
const isPluggedIn = (change: 'none' | Change) => typeof outletIn(change) === 'string'

/** The sockets of the house, and those of other rooms that changes of this one name. */
function plugsFor(house: House, room: Room, { others }: Furnished, changes: [string, 'none' | Change][]) {
  const wanted = changes.flatMap(([, change]) => (isPluggedIn(change) ? [String(outletIn(change))] : []))
  const rooms = house.floors.flatMap((floor) => floor.rooms)
  const more = rooms.filter((one) => one.id !== room.id && wanted.some((id) => id.startsWith(idIn(one, ''))))
  const inRooms = more.flatMap((one) => {
    const made = isFurnished(one) ? others?.(house, one) : undefined
    if (!made) return []
    // What is plugged in itself is no socket, whatever it was before.
    const all = Object.entries(one.changes ?? {})
    const plugged = new Set(all.flatMap(([name, change]) => (isPluggedIn(change) ? [idIn(one, name)] : [])))
    const rest = Object.fromEntries(all.filter(([, change]) => !isPluggedIn(change)))
    return thingsOf(house, { ...one, changes: rest }, made).things.filter(({ id }) => !plugged.has(id))
  })
  return [...house.objects, ...inRooms].filter(({ type }) => isPlug(type))
}

/** The things of a room as somebody has changed them by hand, and what is wrong with those changes. */
export function thingsOf(house: House, room: Room, made: Furnished): { things: HouseObject[]; faults: PropFault[] } {
  const written = namesIn(house, room)
  const { length } = idIn(room, '')
  const nameOf = ({ id }: HouseObject) => id.slice(length)
  const things = written.size ? made.things.filter((one) => !written.has(nameOf(one))) : made.things
  const changes = Object.entries(room.changes ?? {}).filter(([name]) => !written.has(name))
  if (!changes.length) return { things, faults: [] }
  const { building: _, lines: __, underlays: ___, films: ____, look: _____, circuits, ...rest } = house
  // What they stand on (`stands`) or are plugged into has its id in the house, here as in the changes.
  const alone: House = { ...rest, floors: [], roofs: [], objects: things.map((one) => ({ ...one, id: nameOf(one) })) }
  const inHouse = {
    ...rest,
    scene: { ...house.scene, zones: [] },
    floors: house.floors.map((floor) => ({ ...floor, walls: [], rooms: [] })),
    roofs: [],
    ...(circuits && { circuits }),
  }
  const plugs = plugsFor(house, room, made, changes)
  const check = ({ objects }: House) =>
    validateHouse({ ...inHouse, objects: [...plugs, ...objects.map((one) => ({ ...one, id: idIn(room, one.id) }))] })
  // What else is wrong with the house is no matter of these changes.
  const known = new Set(check(alone))
  const wrongWith = (one: House) => check(one).find((message) => !known.has(message))
  // One may be plugged into what another change makes a socket.
  const inOrder = [
    ...changes.filter(([, change]) => !isPluggedIn(change)),
    ...changes.filter(([, change]) => isPluggedIn(change)),
  ]
  const { house: next, faults } = changedHouse(alone, Object.fromEntries(inOrder), wrongWith)
  return { things: next.objects.map((one) => ({ ...one, id: idIn(room, one.id) })), faults }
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
  /** By the thing in the draft: another one may have its id by the end. `made`: without the changes there are already. */
  readonly #things = new Map<
    HouseObject,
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
          const name = was.id.slice(idIn(room, '').length)
          this.#things.set(structuredClone(was), { room: room.id, from: room.from!, name, made: all.get(was.id)!, was })
        }
      }
    // Only now: each room is looked up in the house as it was written.
    draft.objects.push(...this.#things.keys())
  }

  /** The ids of the rooms that have other changes now. */
  leave(draft: House): string[] {
    if (!this.#things.size) return []
    const there = new Set(draft.objects)
    const others: string[] = []
    for (const [guest, { room: at, from, name, made, was }] of this.#things) {
      const room = draft.floors.flatMap(({ rooms }) => rooms).find((one) => one.id === at)
      // Another file has other things.
      if (room?.from !== from) continue
      const object = there.has(guest) ? guest : undefined
      // Taking an option away again is a change as well.
      if (object && !Object.keys({ ...without(object, was), ...without(was, object) }).length) continue
      const change = changeOf(made, object)
      const { [name]: _, ...rest } = room.changes ?? {}
      room.changes = { ...rest, ...(change && { [name]: change }) }
      if (!Object.keys(room.changes).length) delete room.changes
      others.push(at)
    }
    draft.objects = draft.objects.filter((object) => !this.#things.has(object))
    return [...new Set(others)]
  }
}

/** What makes this of that, as a change by hand; nothing when it is as it was. */
function changeOf(was: HouseObject, now: HouseObject | undefined): 'none' | Change | undefined {
  if (!now) return 'none'
  const isOther = now.from !== undefined && now.from !== was.from
  was = basisOf(was, now)
  const fields: Change = without(now, was)
  for (const key of Object.keys(was)) if ((now as unknown as Fields)[key] === undefined) fields[key] = null
  if (fields.options && !isOther) {
    // One that its room gave it and that is gone now is again as its room gives it.
    fields.options = without(now.options!, was.options ?? {}) as typeof now.options
    if (!Object.keys(fields.options!).length) delete fields.options
  }
  return Object.keys(fields).length ? fields : undefined
}
