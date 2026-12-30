/** A room furnished otherwise, looked at and forgotten: so a program of an agent can make many and take the best. */
import { applyOps } from '../house/edit.js'
import { find } from '../house/find.js'
import { placementFaults } from '../house/place.js'
import { filled, type FindProp, roomFaults, type WrittenHouse } from '../house/props.js'
import { emptySpot, freeFloor } from '../house/room-free.js'
import { isFurnished, thingsOf } from '../house/rooms.js'
import type { House, Room } from '../house/schema.js'
import { propRunner } from '../props/edit.js'
import type { ReadProp } from '../props/fill.js'
import { isBag } from './program.js'
import { describeRoom } from './text.js'

/** What a program hears of a room it tried. */
export interface TriedRoom {
  /** The ids its things would have. */
  things: string[]
  /** As in `room-free.ts`. */
  freeFloor: number
  emptySpot: number
  /** What there was no place for, and what stands badly. */
  problems: string[]
  /** The room as `house.text(id)` would tell it, with where its things stand: something to judge it by. */
  text: string
}

const roomIn = (house: House, id: string) => find(house, id, 'room')!.item as Room

/** `known`: what has run of the house already. Throws when the fields are wrong or the file of the room fails. */
export async function tryRoom(
  house: WrittenHouse,
  id: string,
  fields: unknown,
  { read, known, signal }: { read: ReadProp; known: FindProp | undefined; signal?: AbortSignal | undefined },
): Promise<TriedRoom> {
  if (!isBag(fields)) throw new Error(`the fields are missing, as in tryRoom("${id}", {from: "living", seed: 2})`)
  const { house: next } = applyOps(house, [{ op: 'set', id, item: fields }])
  const room = roomIn(next, id)
  if (!isFurnished(room)) throw new Error(`nothing furnishes "${id}": say what does, as in {from: "living", seed: 2}`)
  const props = await propRunner(next, read, { signal })([], known, next)
  const [wrong] = roomFaults(next, room, props, 'error')
  if (wrong) throw new Error(wrong.message)
  const full = filled(next, props)
  const made = props.room?.(next, room)
  const things = made ? thingsOf(next, room, made).things.map((one) => one.id) : []
  return {
    things,
    freeFloor: freeFloor(full, id),
    emptySpot: emptySpot(full, id),
    problems: [...roomFaults(next, room, props, 'warning'), ...placementFaults(full, things)].map(
      ({ message }) => message,
    ),
    text: describeRoom(full, id),
  }
}
