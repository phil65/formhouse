/** Changes that name props: how large one is, is only known once its program has run. */
import { applyOps, EditError, type EditOptions, type EditResult, type FindPiece } from '../house/edit.js'
import { type FileContent, type Files, readFiles } from '../house/files.js'
import { type FindProp, propFaults, type WrittenHouse } from '../house/props.js'
import type { HouseObject } from '../house/schema.js'
import { ALL, type Named, type PropsOptions, runProps } from './fill.js'

/** Reads the file of a prop by the name the house has for it. */
export type ReadProp = (name: string) => FileContent | Promise<FileContent>

/** Runs the props of a house, and others as they are asked for; each file is read once. */
export function propRunner(house: WrittenHouse, read: ReadProp, { timeout = ALL, signal }: PropsOptions = {}) {
  const end = performance.now() + timeout
  const named: Named[] = house.objects.filter(({ from }) => from !== undefined)
  let files: Files = {}
  return async (more: Named[], before: FindProp | undefined): Promise<FindProp> => {
    named.push(...more)
    const objects = named.filter(({ from }) => !Object.hasOwn(files, from!)) as HouseObject[]
    files = { ...files, ...(await readFiles({ ...house, materials: {}, objects }, read)) }
    const left = Math.max(0, end - performance.now())
    return runProps(named, files, { timeout: left, signal, ...(before && { before: { of: before } }) })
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
  let of = await runNamed([], before?.of)
  while (true) {
    const unknown: Named[] = []
    const props: FindProp = (object) =>
      of(object) ?? (unknown.push({ from: object.from, values: object.values }), undefined)
    try {
      const result = applyOps(house, ops, findPiece, { fromFloor, props })
      if (!unknown.length) {
        refuseBroken(house, result, of)
        return { ...result, of }
      }
    } catch (error) {
      // It may only be wrong because the size of a new one wasn't known.
      if (!unknown.length) throw error
    }
    of = await runNamed(unknown, of)
  }
}

/** Throws when these ops name a prop with an error; those that were there before are not their fault. */
export function refuseBroken(
  before: WrittenHouse,
  { house, changed }: Pick<EditResult, 'house' | 'changed'>,
  of: FindProp,
): void {
  const old = new Map(before.objects.map((object) => [object.id, object]))
  const named = (object?: HouseObject) => JSON.stringify([object?.from, object?.values])
  const objects = house.objects.filter((one) => changed.includes(one.id) && named(one) !== named(old.get(one.id)))
  const faults = propFaults({ ...house, objects }, of)
  if (faults.length) throw new EditError(faults.map(({ message }) => message))
}
