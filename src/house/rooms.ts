/**
 * Rooms that a file furnishes, "living.room.ts": what comes out of one, and how it gets into the house for everything that
 * only looks at it. Its things are like those written by hand, called "living.sofa". What runs the files is in `src/props/`.
 */
import { basisOf, changedHouse, changesOver } from './changes.js'
import { entries } from './find.js'
import { isPlug } from './lines.js'
import { bounds } from './plan.js'
import type { FindProp, PropFault } from './props.js'
import { readStands } from './rests.js'
import type { Change, Changes, Control, Floor, House, HouseObject, Room, Surface } from './schema.js'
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

/** A house with nothing in it but what one room is furnished by. Its things stand where they stand in the whole house. */
export interface Told {
  house: House
  floor: Floor
  room: Room
}

/** Of the garden only what a thing can look at. */
const sceneOf = ({ zones }: House['scene']): House['scene'] => ({
  time: 'day',
  season: 'summer',
  snowfall: false,
  ground: '',
  plot: [0, 0, 0, 0],
  zones: zones.map(({ id, name, outline }) => ({ id, name, outline, surface: '' })),
})
/** Of other rooms only where they are: doors open by that, a ceiling ends there, and a thing can look there. */
const placeOf = ({ id, name, outline, open }: Room): Room => ({
  id,
  name,
  outline,
  floor: '',
  walls: '',
  ...(open && { open }),
})
/** Something further away than this from a room is in nobody's way in it. */
const NEAR = 2

/**
 * All that a room and the places in it hear of a house: whoever furnishes it gets this and nothing else, so what isn't in
 * here can't change what comes of it. Whole houses and those with the parts of their pieces have the same things in it.
 */
export function toldOf(house: House, floor: Floor, room: Room): Told {
  // Laid over what is made, or taking no part in it.
  const { changes: _, note: __, floor: ___, walls: ____, ...rest } = room
  const own: Room = { ...rest, floor: '', walls: '' }
  const on: Floor = {
    ...floor,
    name: '',
    walls: floor.walls.map(({ surface: _, ...wall }) => wall),
    rooms: floor.rooms.map((one) => (one === room ? own : placeOf(one))),
  }
  const others = ({ id, height, elevation, rooms }: Floor): Floor => ({
    id,
    name: '',
    height,
    ...(elevation !== undefined && { elevation }),
    walls: [],
    rooms: rooms.map(placeOf),
  })
  const [w, s, e, n] = bounds(room.outline)
  let byId: Map<string, HouseObject> | undefined
  const baseOf = ({ stands }: HouseObject) => {
    if (stands === undefined) return undefined
    byId ??= new Map(house.objects.map((one) => [one.id, one]))
    return byId.get(readStands(stands).id)
  }
  const there = new Set<HouseObject>()
  for (const one of house.objects) {
    const [x, y] = one.position
    const isNear = one.floor === floor.id && x > w - NEAR && x < e + NEAR && y > s - NEAR && y < n + NEAR
    // With all it stands on, which says how high it is.
    let next: HouseObject | undefined = isNear || isStairs(one.type) ? one : undefined
    while (next && !there.has(next)) {
      there.add(next)
      next = baseOf(next)
    }
  }
  return {
    house: {
      version: house.version,
      name: '',
      scene: sceneOf(house.scene),
      materials: {},
      floors: house.floors.map((one) => (one === floor ? on : others(one))),
      roofs: house.roofs,
      ...(house.building && { building: house.building }),
      objects: house.objects.filter((one) => there.has(one)),
    },
    floor: on,
    room: own,
  }
}

/** All that decides how a room is furnished: another text, another arrangement. The looks are for its pieces. */
export const roomKey = (house: House, floor: Floor, room: Room): string =>
  JSON.stringify([room.id, house.look, Object.keys(house.materials), toldOf(house, floor, room).house])

/** What there is of the house itself under ids that things of this room would have, a wall or a window too: ids are there once. */
const namesIn = (house: House, room: Room): Set<string> => {
  const start = idIn(room, '')
  return new Set(entries(house).flatMap(({ id }) => (id.startsWith(start) ? [id.slice(start.length)] : [])))
}
/** What a room makes and the house has under the same id: what somebody wrote stays, and that is told. */
export function twice(house: House, room: Room, { things }: Furnished): PropFault[] {
  const written = namesIn(house, room)
  return things.flatMap(({ id }): PropFault[] => {
    const name = id.slice(idIn(room, '').length)
    if (!written.has(name) || room.changes?.[name] === 'none') return []
    const message = `makes a "${name}" that is left out: the house has a "${id}" of its own, give that another id to have both`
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
  const { building: _, lines: __, underlays: ___, films: ____, look: _____, circuits, ...whole } = house
  // Nothing in it but the things: changes find them by their names alone.
  const rest = { ...whole, scene: { ...house.scene, zones: [] } }
  // What they stand on (`stands`) or are plugged into has its id in the house, here as in the changes.
  const alone: House = { ...rest, floors: [], roofs: [], objects: things.map((one) => ({ ...one, id: nameOf(one) })) }
  const inHouse = {
    ...rest,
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
  // First all others: one may be plugged into what another change makes a socket.
  const [first, then] = [false, true].map((is) =>
    Object.fromEntries(changes.filter(([, change]) => isPluggedIn(change) === is)),
  ) as [Changes, Changes]
  const others = changedHouse(alone, first, wrongWith)
  const { house: next, faults } = changedHouse(others.house, then, wrongWith)
  return {
    things: next.objects.map((one) => ({ ...one, id: idIn(room, one.id) })),
    faults: [...others.faults, ...faults],
  }
}

/** The rooms as they are in a house to look at: no file has these. Each with the error of its file, if that left it empty. */
const filledRooms = new WeakMap<Room, PropFault | undefined>()
export const isFilledRoom = (room: Room): boolean => filledRooms.has(room)
/** Why the file of a room in a house to look at put nothing there; a file that ran and made an empty room has none. */
export const failureOf = (room: Room): PropFault | undefined => filledRooms.get(room)
const failureIn = ({ things, faults }: Furnished): PropFault | undefined =>
  things.length ? undefined : faults.find(({ severity }) => severity === 'error')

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
      if (!settled) filledRooms.set(next, failureIn(made))
      return next
    })
    return rooms.every((room, i) => room === floor.rooms[i]) ? floor : { ...floor, rooms }
  })
  if (floors.every((floor, i) => floor === house.floors[i])) return house
  return { ...house, floors, objects: [...house.objects, ...things] }
}

const isInRoom = (house: House, id: string): boolean =>
  house.floors.some(({ rooms }) => rooms.some((room) => isFurnished(room) && id.startsWith(idIn(room, ''))))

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

  /** The rooms whose things are known, one that has none left too, as they were. */
  readonly #known = new Map<string, string>()
  readonly #of: FindProp['room']

  constructor(draft: House, of: FindProp | undefined) {
    if (!of?.room) return
    this.#of = of.room
    for (const { rooms } of draft.floors)
      for (const room of rooms) {
        const made = isFurnished(room) ? of.room(draft, room) : undefined
        if (!made) continue
        this.#known.set(room.id, JSON.stringify(room))
        const all = new Map(made.things.map((one) => [one.id, one]))
        for (const was of thingsOf(draft, room, made).things) {
          const name = was.id.slice(idIn(room, '').length)
          this.#things.set(structuredClone(was), { room: room.id, from: room.from!, name, made: all.get(was.id)!, was })
        }
      }
    // Only now: each room is looked up in the house as it was written.
    draft.objects.push(...this.#things.keys())
  }

  /** What was plugged in since `before` where a room has no socket: with its things there that can be told. */
  lost(before: House, draft: House): string[] {
    if (!this.#known.size) return []
    const old = new Map(before.objects.map(({ id, outlet }) => [id, outlet]))
    const own = { ...draft, objects: draft.objects.filter((one) => !this.#things.has(one)) }
    const ids = ({ objects }: Pick<House, 'objects'>) => new Set(objects.map(({ id }) => id))
    const [there, written] = [ids(draft), ids(own)]
    const rooms = draft.floors.flatMap((floor) => floor.rooms.filter(isFurnished))
    return draft.objects.flatMap(({ id, outlet }) => {
      if (outlet === undefined || outlet === old.get(id) || written.has(outlet)) return []
      const room = rooms.find((one) => outlet.startsWith(idIn(one, '')))
      if (!room) return []
      let has = there.has(outlet)
      if (this.#known.get(room.id) !== JSON.stringify(room)) {
        // These ops have changed the room itself: what is in it now, if that is known already.
        const made = this.#of?.(own, room)
        has = !made || thingsOf(own, room, made).things.some((one) => one.id === outlet)
      }
      return has ? [] : [`object "${id}": there is no socket "${outlet}" in that room`]
    })
  }

  /** The ids of the rooms that have other changes now, and of what was plugged in in one that has no things any more. */
  leave(draft: House): string[] {
    if (!this.#things.size) return []
    const there = new Set(draft.objects)
    const others: string[] = []
    // Somebody's own may have such an id by now.
    const own = new Set(draft.objects.flatMap((one) => (this.#things.has(one) ? [] : [one.id])))
    const gone = new Set([...this.#things.keys()].flatMap(({ id }) => (isInRoom(draft, id) || own.has(id) ? [] : [id])))
    for (const object of draft.objects) {
      if (object.outlet === undefined || !gone.has(object.outlet)) continue
      delete object.outlet
      if (!this.#things.has(object)) others.push(object.id)
    }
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
export function changeOf(was: HouseObject, now: HouseObject | undefined): 'none' | Change | undefined {
  if (!now) return 'none'
  const isOther = now.from !== undefined && now.from !== was.from
  was = basisOf(was, now)
  const fields: Change = without(now, was)
  for (const key of Object.keys(was)) if ((now as unknown as Fields)[key] === undefined) fields[key] = null
  if (now.changes && was.changes && fields.changes) fields.changes = changesOver(was.changes, now.changes)
  if (fields.options && !isOther) {
    // One that its room gave it and that is gone now is again as its room gives it.
    fields.options = without(now.options!, was.options ?? {}) as typeof now.options
    if (!Object.keys(fields.options!).length) delete fields.options
  }
  return Object.keys(fields).length ? fields : undefined
}
