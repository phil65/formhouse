/** Whole houses of a place, to go into: rooms, stairs, doors and furniture, as plain data. Made for those one asks for. */
import { changedHouse, keptBelow } from '../../house/changes.js'
import { checkHouse } from '../../house/check.js'
import { wrongInLook } from '../../house/files.js'
import { overlaid, rolled } from '../../house/look.js'
import { type Fault, problemsIn } from '../../house/problem.js'
import { errorsIn, propFaults } from '../../house/props.js'
import { isFurnished, thingsOf, withRooms } from '../../house/rooms.js'
import type { Changes, House, Look, Room } from '../../house/schema.js'
import { reader, type ReadProp, runHouse, type Text } from '../../props/fill.js'
import type { Signal } from '../../sandbox/code.js'
import { Turns } from '../../steps.js'
import { lastOf, toldOf } from '../districts.js'
import { withParts } from '../finish.js'
import type { Growth } from '../grow.js'
import { inChanges, looksAt, seedAt } from '../household.js'
import { Reasons } from '../reasons.js'
import type { Grown, GrownHouse, Scenery } from '../schema.js'
import { isUse } from '../uses.js'
import { forOthers, idsIn, isWithin, within } from './changes.js'
import { isUnmade } from './business.js'
import { hasInside, withInside } from './index.js'
import { unmet } from './wishes.js'

export interface InsideOptions {
  /** The plots; default all, which takes a while. One without a house is passed over. */
  ids?: readonly string[]
  /** Reads the files of looks, pieces and rooms, as for `growScenery`. */
  read?: ReadProp
  /** Milliseconds for the furniture of one house; default 15000. */
  timeout?: number
  /** An `AbortSignal`: rejects when it says so. */
  signal?: Signal
}

/**
 * The same place with whole houses on some plots: `growScenery` gives what one sees from outside, this adds rooms, stairs,
 * inner doors and furniture in the look of the scenery, with the wishes and the changes that are for them (`living.sofa`). Outside each stays
 * as it is. `buildScenery` with `apart` draws them, `freezeScenery` keeps them.
 */
export async function growInsides(
  scenery: Scenery,
  grown: Grown,
  { ids, read, timeout, signal }: InsideOptions = {},
): Promise<Required<Omit<Growth, 'used'>>> {
  const turns = new Turns(signal)
  const textOf = reader({}, read)
  const found: Fault[] = []
  const reasons = new Reasons()
  const place = await looksAt(scenery, textOf)
  const houses: GrownHouse[] = []
  for (const one of grown.houses) {
    if (ids && !ids.includes(one.id)) {
      houses.push(one)
      continue
    }
    const plot = grown.plots.find(({ id }) => id === one.id)
    const told = toldOf(scenery, plot ?? { ...one })
    const looks = [...place]
    for (const { change } of told) looks.push(...(await looksAt(change, textOf)))
    const seed = seedAt(grown.seed, one.id, { seed: lastOf(told, 'seed') })
    const wishes = lastOf(told, 'wishes') ?? {}
    const { changes = {} } = told.find(({ id }) => id === one.id)?.change ?? {}
    const house = await turns.run(withInside(one.house, seed, wishes))
    for (const { key, message } of one.heard ? [] : unmet(house, wishes, hasInside(one.house)))
      found.push({ message: `changes "${one.id}", wishes: ${message}`, item: wishes, key })
    const all = { id: one.id, seed, looks, changes, found, reasons }
    houses.push({ ...one, house: await furnished(house, one.house, all, { textOf, timeout, signal }) })
    await turns.next()
  }
  return { grown: { ...grown, houses }, problems: problemsIn(scenery, found, 'warning'), style: reasons.list() }
}

export interface Household {
  id: string
  seed: string
  looks: Look[]
  changes: Changes
  found: Fault[]
  reasons: Reasons
}

/** `outer`: as it was without its inside, where some of the changes are in it already. */
export async function furnished(
  given: House,
  outer: House,
  { id: plot, seed, looks, changes, found, reasons }: Household,
  { textOf, ...options }: { textOf: (name: string) => Promise<Text>; timeout?: number; signal?: Signal },
): Promise<House> {
  const say = (id: string, message: string) =>
    void found.push({ message: inChanges(plot, message), item: changes, key: id })
  const { own, inRooms } = within(given, outer, changes)
  const isBroken = (house: House) =>
    checkHouse(house, { placement: false }).find(({ severity }) => severity === 'error')?.message
  const { house, faults } = changedHouse(forOthers(given, own), own, isBroken)
  for (const { change, message } of faults) say(change[0]!, `"${change.join('.')}": ${message}`)
  const outerIds = idsIn(outer)
  for (const [id, change] of Object.entries(changes))
    if (change !== 'none' && typeof change.look === 'string' && !outerIds.has(id) && isWithin(house, id, changes))
      for (const message of wrongInLook(change.look, await textOf(change.look))) say(id, `"${id}": look: ${message}`)

  // Rolled here: a list gives one thing in this house and another in the next.
  const { values, kinds } = rolled(overlaid([...looks, ...(await looksAt(house, textOf))]), seed)
  const full = structuredClone({ ...house, look: { values, kinds } })
  for (const [id, mine] of inRooms) {
    const room = roomsOf(full).find((one) => one.id === id)
    // For one that nothing furnishes `growScenery` has told that; in one that is furnished they are done.
    if (room && isFurnished(room)) room.changes = laidOver(room.changes, mine)
  }

  // The look of a room as well: by itself it would mean the same in every house.
  for (const room of roomsOf(full))
    if (room.look !== undefined && isFurnished(room)) room.look = rolled(overlaid(await looksAt(room, textOf)), seed)

  for (const { use } of hasInside(outer) ? [] : roomsOf(full).filter(isUnmade))
    reasons.add(
      plot,
      'warning',
      `the room for "${use}" stays empty: ${isUse(use) ? 'it is too small' : 'there is no such use'}`,
    )

  let of = await runHouse(full, {}, { ...options, textOf })
  const isMine = (id: string) => Object.hasOwn(changes, id)
  /** A change with which something can't be made is told, and taken back: it is there as it was. */
  let isBack = false
  for (const room of roomsOf(full)) {
    const made = isFurnished(room) ? of.room?.(full, room) : undefined
    if (!made || !isFurnished(room)) continue
    const things = thingsOf(full, room, made)
    for (const { change, message } of things.faults)
      say(`${room.id}.${change![0]}`, `"${[room.id, ...change!].join('.')}": ${message}`)
    const isChanged = isMine(room.id)
    const wrong = errorsIn(made.faults)
    for (const { message } of wrong)
      if (isChanged) say(room.id, `"${room.id}": ${message}`)
      else reasons.add(plot, 'warning', `room "${room.id}": ${message}`)
    if (isChanged && made.left.length) say(room.id, `"${room.id}": there was no room for ${made.left.join(', ')}`)
    if (isChanged && wrong.length && !made.things.length) {
      const { from, options, seed, look } = roomsOf(given).find(({ id }) => id === room.id)!
      // Of one that was there before only what it is set to now is known: it is tried without.
      if (outerIds.has(room.id)) delete room.options
      else Object.assign(room, { from, options, seed, look })
      isBack = true
    }
    for (const object of things.things) {
      for (const kind of ['error', 'warning'] as const)
        for (const { message } of propFaults({ ...full, floors: [], objects: [object] }, of, kind))
          if (isMine(object.id)) say(object.id, message)
          else reasons.add(plot, 'warning', message)
      if (!isMine(object.id) || object.from === undefined || of(object)?.parts) continue
      delete room.changes![object.id.slice(room.id.length + 1)]
      isBack = true
    }
  }
  if (isBack) of = await runHouse(full, {}, { ...options, textOf, before: { of } })
  const whole = withRooms(full, of, () => true)
  const { look: _, ...bare } = whole
  return {
    ...bare,
    ...(given.look !== undefined && { look: given.look }),
    floors: whole.floors.map((floor) => ({ ...floor, rooms: floor.rooms.map(plainRoom) })),
    objects: whole.objects.flatMap((object) => (object.from === undefined ? [object] : withParts(object, of))),
  }
}

const roomsOf = ({ floors }: House): Room[] => floors.flatMap(({ rooms }) => rooms)

/** Nothing furnishes it any more: its things are among those of the house. */
function plainRoom({ from: _, options: __, seed: ___, changes: ____, look: _____, ...own }: Room): Room {
  return own
}

/** Of a thing that both say something about, the fields of both. */
function laidOver(below: Changes = {}, above: Changes): Changes {
  const all = { ...below }
  for (const [id, change] of Object.entries(above)) {
    const old = all[id]
    all[id] = typeof old === 'object' && typeof change === 'object' ? { ...keptBelow(old, change), ...change } : change
  }
  return all
}
