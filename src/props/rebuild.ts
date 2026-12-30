/** What makes a build is only loaded when there is one to make. */
import type { WrittenHouse } from '../house/props.js'
import type { Changes } from '../house/schema.js'
import type { BuildFields, BuildResult, BuildWork } from './build.js'

export type { BuildFields, BuildResult, BuildWork }

/**
 * Makes a build, or makes it again with something else set: another program, other options, another place. What was changed by
 * hand about its things stays. The house that is given stays as it is; rejects with a `BuildError` when it can't be done.
 */
export const rebuild = async (
  house: WrittenHouse,
  id: string,
  fields?: BuildFields,
  work?: BuildWork,
): Promise<BuildResult> => (await import('./build.js')).rebuild(house, id, fields, work)

/**
 * What somebody has changed by hand about the things of a build, by their names: how far something was moved is `move`, how far it was
 * turned `rotate`, "none" was taken away.
 */
export const changesByHand = async (house: WrittenHouse, id: string, work?: BuildWork): Promise<Changes> =>
  (await import('./build.js')).changesByHand(house, id, work)
