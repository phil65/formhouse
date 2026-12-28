/** Changes that name props: how large one is, is only known once its program has run. */
import { applyOps, EditError, type EditOptions, type EditResult, type FindPiece } from '../house/edit.js'
import { type FileContent, type Files, readFiles } from '../house/files.js'
import { type FindProp, type NamedProp, propFaults, type WrittenHouse } from '../house/props.js'
import type { House, HouseObject } from '../house/schema.js'
import { ALL, aroundIn, type PropsOptions, type ReadProp, runProps } from './fill.js'

/** Runs the props of a house, and others as they are asked for; each file is read once. */
export function propRunner(house: WrittenHouse, read: ReadProp, { timeout = ALL, signal }: PropsOptions = {}) {
  const end = performance.now() + timeout
  const named: NamedProp[] = house.objects.filter(({ from }) => from !== undefined)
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
  return async (
    more: NamedProp[],
    before: FindProp | undefined,
    now: Pick<House, 'floors' | 'look'> = house,
  ): Promise<FindProp> => {
    named.push(...more)
    const objects = named.filter(({ from }) => !Object.hasOwn(files, from!)) as HouseObject[]
    files = { ...files, ...(await readFiles({ ...house, ...now, materials: {}, objects }, read)) }
    const left = Math.max(0, end - performance.now())
    const options = { timeout: left, signal, read: readOne, around: aroundIn(now) }
    return runProps(named, files, { ...options, ...(before && { before: { of: before } }) })
  }
}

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
  let now: WrittenHouse = house
  let of = await runNamed([], before?.of)
  while (true) {
    const unknown: NamedProp[] = []
    const props = asking(of, unknown)
    try {
      const result = applyOps(house, ops, findPiece, { fromFloor, props })
      // A floor these ops make higher, or another look: what stands there is another piece.
      const same = isAlike(result.house, now)
      if (same) refuseBroken(house, result, props)
      if (same && !unknown.length) return { ...result, of }
      now = result.house
    } catch (error) {
      // It may only be wrong because the size of a new one wasn't known.
      if (!unknown.length) throw error
    }
    of = await runNamed(unknown, of, now)
  }
}

/** What pieces hear of a house. */
const heard = ({ floors, look }: Pick<House, 'floors' | 'look'>) =>
  JSON.stringify([
    look,
    floors.map(({ id, height, rooms }) => [
      id,
      height,
      rooms.flatMap(({ look, outline }) => (look === undefined ? [] : [[look, outline]])),
    ]),
  ])
export const isAlike = (a: House, b: House): boolean => heard(a) === heard(b)

/** What is known, and a note of what isn't. */
export const asking =
  (of: FindProp | undefined, unknown: NamedProp[]): FindProp =>
  (object) => {
    const found = of?.(object)
    const { from, options, seed, look, changes, floor, position, id } = object
    if (!found && from !== undefined) unknown.push({ from, options, seed, look, changes, floor, position, id })
    return found
  }

/** Throws when these ops name a prop with an error; those that were there before are not their fault. */
export function refuseBroken(
  before: WrittenHouse,
  { house, changed }: Pick<EditResult, 'house' | 'changed'>,
  of: FindProp,
): void {
  const old = new Map(before.objects.map((object) => [object.id, object]))
  const named = ({ from, options, seed, look, changes }: Partial<HouseObject> = {}) =>
    JSON.stringify([from, options, seed, look, changes])
  const objects = house.objects.filter((one) => changed.includes(one.id) && named(one) !== named(old.get(one.id)))
  const faults = propFaults({ ...house, objects }, of)
  if (faults.length) throw new EditError(faults.map(({ message }) => message))
}
