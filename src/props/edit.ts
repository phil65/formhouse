/** Changes that name props: how large one is, is only known once its program has run. */
import { applyOps, EditError, type EditOptions, type EditResult, type FindPiece } from '../house/edit.js'
import { type FileContent, type Files, readFiles } from '../house/files.js'
import { type FindProp, type NamedProp, propFaults, roomFaults, type WrittenHouse } from '../house/props.js'
import { isFurnished, roomKey } from '../house/rooms.js'
import type { House, HouseObject } from '../house/schema.js'
import { ALL, type PropsOptions, type ReadProp, runHouse } from './fill.js'

/** Asks for each file once: for several runners that are to see the same. */
export function readOnce(read: ReadProp): ReadProp {
  const all = new Map<string, ReturnType<ReadProp>>()
  return (name) => {
    if (!all.has(name)) all.set(name, read(name))
    return all.get(name)!
  }
}

/** Runs the props of a house, and others as they are asked for; each file is read once. */
export function propRunner(house: WrittenHouse, read: ReadProp, { timeout = ALL, signal }: PropsOptions = {}) {
  /** Milliseconds: only what running takes counts, not what whoever calls does in between. */
  let left = timeout
  const things: NamedProp[] = []
  let files: Files = {}
  const readOne = async (name: string) => {
    let content: FileContent
    try {
      content = await read(name)
    } catch (error) {
      content = error instanceof Error ? error : new Error(String(error))
    }
    files = { ...files, [name]: content }
    return content
  }
  return async (more: NamedProp[], before: FindProp | undefined, now: WrittenHouse = house): Promise<FindProp> => {
    things.push(...more)
    const named = [...house.objects, ...things].filter(({ from }) => from !== undefined)
    const objects = named.filter(({ from }) => !Object.hasOwn(files, from!)) as HouseObject[]
    const start = performance.now()
    const rest = () => Math.max(0, left - (performance.now() - start))
    try {
      files = { ...(await readFiles({ ...now, materials: {}, objects }, read)), ...files }
      // Those that were taken away are asked for once more: the ops may begin anew.
      const options = { timeout: rest(), signal, read: readOne, things: named, base: house }
      return await runHouse(now, files, { ...options, ...(before && { before: { of: before } }) })
    } finally {
      left = rest()
    }
  }
}

/** So often the ops begin anew, with more pieces known each time. Mostly it is twice. */
const MOST_ROUNDS = 12

export interface PropEditOptions extends PropsOptions, Pick<EditOptions, 'fromFloor'> {
  findPiece?: FindPiece
}

/**
 * `applyOps` for a house with props, and for ops that name some: runs those of the house and the new ones, so that all of
 * them are placed as large as they are. An op that names a prop with an error throws an `EditError`, like any wrong field.
 * `of` is what `fillProps` gives, too.
 */
export async function editWithProps(
  house: WrittenHouse,
  ops: unknown,
  read: ReadProp,
  { findPiece, fromFloor = false, before, ...options }: PropEditOptions = {},
): Promise<EditResult & { of: FindProp }> {
  const runNamed = propRunner(house, read, options)
  const start = await runNamed([], before?.of)
  return editRunning(house, ops, runNamed, start, findPiece, fromFloor)
}

/** The pieces already tried with this runner are known, including sizes tried before an edit. */
export async function editRunning(
  house: WrittenHouse,
  ops: unknown,
  runNamed: ReturnType<typeof propRunner>,
  start: FindProp,
  findPiece?: FindPiece,
  fromFloor = false,
): Promise<EditResult & { of: FindProp }> {
  let now: WrittenHouse = house
  let of = start
  for (let round = 0; round < MOST_ROUNDS; round++) {
    const unknown: NamedProp[] = []
    const props = asking(of, unknown)
    try {
      const result = applyOps(house, ops, findPiece, { fromFloor, props })
      // A floor these ops make higher, or another look: what stands there is another piece.
      const same = isAlike(result.house, now)
      if (same) {
        refuseBroken(house, result, props)
        if (looksIn(house) !== looksIn(result.house)) refuseLook([house, start], [result.house, props])
      }
      if (same && !unknown.length) return { ...result, of }
      now = result.house
    } catch (error) {
      // It may only be wrong because the size of a new one wasn't known.
      if (!unknown.length) throw error
    }
    of = await runNamed(unknown, of, now)
  }
  throw new EditError([
    'nothing was changed: these ops give other rooms, looks or heights of floors each time they are tried',
  ])
}

/** What pieces hear of a house. */
const heard = (house: House) =>
  JSON.stringify([
    house.look,
    Object.entries(house.materials).map(([name, source]) => ('from' in source ? [name, source] : name)),
    house.floors.map((floor) => [
      floor.id,
      floor.height,
      floor.rooms.flatMap((room) => [
        ...(room.look === undefined ? [] : [[room.look, room.outline]]),
        ...(isFurnished(room) ? [[roomKey(house, floor, room), room.changes]] : []),
      ]),
    ]),
  ])
export const isAlike = (a: House, b: House): boolean => heard(a) === heard(b)

/** What is known, and a note of what isn't. */
export const asking = (of: FindProp | undefined, unknown: NamedProp[]): FindProp =>
  Object.assign(
    (object: NamedProp) => {
      const found = of?.(object)
      const { from, options, seed, look, changes, floor, position, id } = object
      if (!found && from !== undefined) unknown.push({ from, options, seed, look, changes, floor, position, id })
      return found
    },
    { room: of?.room, pattern: of?.pattern, woods: of?.woods },
  )

const looksIn = ({ look, floors }: House) =>
  JSON.stringify([look, floors.map(({ rooms }) => rooms.map((one) => one.look))])

/** Throws when another look breaks what was fine before, whoever it belongs to. */
function refuseLook(before: [House, FindProp], after: [House, FindProp]): void {
  const old = new Set(propFaults(...before).map(({ message }) => message))
  const fresh = propFaults(...after).filter(({ message }) => !old.has(message))
  if (fresh.length) throw new EditError(fresh.map(({ message }) => message))
}

/** Throws when these ops name a prop with an error; those that were there before are not their fault. */
export function refuseBroken(
  before: WrittenHouse,
  { house, changed }: Pick<EditResult, 'house' | 'changed'>,
  of: FindProp,
): void {
  const old = new Map(before.objects.map((object) => [object.id, object]))
  const named = ({
    from,
    options,
    seed,
    look,
    changes,
  }: Partial<Pick<HouseObject, 'from' | 'options' | 'seed' | 'look' | 'changes'>> = {}) =>
    JSON.stringify([from, options, seed, look, changes])
  const objects = house.objects.filter((one) => changed.includes(one.id) && named(one) !== named(old.get(one.id)))
  const written = new Map(before.floors.flatMap(({ rooms }) => rooms).map((room) => [room.id, room]))
  // Only the rooms these ops have changed.
  const rooms = house.floors.flatMap((floor) => floor.rooms).filter((one) => named(one) !== named(written.get(one.id)))
  const faults = [
    ...propFaults({ ...house, floors: [], objects }, of),
    ...rooms.flatMap((room) => roomFaults(house, room, of, 'error')),
  ]
  if (faults.length) throw new EditError(faults.map(({ message }) => message))
}
