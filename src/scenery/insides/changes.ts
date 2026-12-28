/** Which changes to a house are for its inside: what one can only see in there. */
import { entries } from '../../house/find.js'
import { isFurnished } from '../../house/rooms.js'
import type { Change, Changes, House, Room } from '../../house/schema.js'

export const idsIn = (house: House) => new Set(entries(house).map(({ id }) => id))
/** "living.sofa" is something in the room "living". */
const roomIn = (id: string): [room: string, thing: string] | undefined => {
  const at = id.indexOf('.')
  return at > 0 && at < id.length - 1 ? [id.slice(0, at), id.slice(at + 1)] : undefined
}

/** Another file for a room, by hand; `null`: none any more. */
const fileFor = (id: string, changes: Changes) => {
  const change = Object.hasOwn(changes, id) ? changes[id]! : 'none'
  return change === 'none' ? undefined : change.from
}

/** Whether a change that nothing outside has is for something in here: that, or a thing in a room that something furnishes. */
export function isWithin(whole: House, id: string, changes: Changes): boolean {
  const name = roomIn(id)?.[0]
  const room = whole.floors.flatMap(({ rooms }) => rooms).find((one) => one.id === name)
  return idsIn(whole).has(id) || (!!room && (isFurnished(room) || !!fileFor(room.id, changes)))
}

/** Rooms somebody has another file for: what the first one was set to is none of its business. */
export function forOthers(given: House, changes: Changes): House {
  const isOther = ({ id, from }: Room) => {
    const file = fileFor(id, changes)
    return file !== undefined && file !== from
  }
  if (!given.floors.some(({ rooms }) => rooms.some(isOther))) return given
  const without = ({ options: _, ...room }: Room): Room => room
  const floors = given.floors.map((floor) => ({
    ...floor,
    rooms: floor.rooms.map((room) => (isOther(room) ? without(room) : room)),
  }))
  return { ...given, floors }
}

/** The changes for walls, doors, stairs and rooms by their ids, and those for the things of a room by its id. */
export function within(whole: House, outer: House, changes: Changes) {
  const [inside, before] = [idsIn(whole), idsIn(outer)]
  const own: Changes = {}
  const inRooms = new Map<string, Record<string, 'none' | Change>>()
  for (const [id, change] of Object.entries(changes)) {
    if (before.has(id)) continue
    if (inside.has(id)) own[id] = change
    else {
      const [room, thing] = roomIn(id) ?? []
      if (room !== undefined) inRooms.set(room, { ...inRooms.get(room), [thing!]: change })
    }
  }
  return { own, inRooms }
}
