/** Everything the library can say about a house file at once. */
import { type Files, fileFaults } from './files.js'
import { entries } from './find.js'
import { placementFaults } from './place.js'
import { type Problem, problemsIn, unshared } from './problem.js'
import type { House } from './schema.js'
import { MATERIAL_NAMES } from './surface.js'
import { houseFaults, surfaceFaults } from './validate.js'

export interface CheckOptions {
  /** The materials there are besides the house's own; default those of `formhouse/three`. */
  materials?: Iterable<string>
  /** What is in the files the house names (`readFiles`); without it they are not looked at. */
  files?: Files
}

/**
 * What is wrong with a house and where: its errors, or the warnings of one without any. The texts are those of
 * `validateHouse`, `placementWarnings`, `surfaceWarnings` and `fileProblems`.
 */
export function checkHouse(
  given: unknown,
  { materials = Object.keys(MATERIAL_NAMES), files }: CheckOptions = {},
): Problem[] {
  const value = unshared(given)
  const errors = houseFaults(value)
  if (errors.length) return problemsIn(value, errors, 'error')
  const house = value as House
  const ids = entries(house).map(({ id }) => id)
  const warnings = [
    ...placementFaults(house, ids),
    ...surfaceFaults(house, materials),
    ...(files ? fileFaults(house, files) : []),
  ]
  return problemsIn(house, warnings, 'warning')
}
