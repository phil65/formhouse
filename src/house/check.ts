/** Everything the library can say about a house file at once. */
import { type Files, fileFaults } from './files.js'
import { entries } from './find.js'
import { disguisedIn } from './pattern.js'
import { placementFaults } from './place.js'
import { type Fault, type Problem, problemsIn, unshared } from './problem.js'
import type { House } from './schema.js'
import { hoursOf, timeOf } from './sun.js'
import { MATERIAL_NAMES } from './surface.js'
import { houseFaults, recipeFaults, sizeFaults, surfaceFaults } from './validate.js'

export interface CheckOptions {
  /** The materials there are besides the house's own; default those of `formhouse/three`. */
  materials?: Iterable<string>
  /** What is in the files the house names (`readFiles`); without it they are not looked at. */
  files?: Files
  /** Also whether things stand well, block doors or are in each other: what takes longest. Default true. */
  placement?: boolean
}

/**
 * What is wrong with a house and where: its errors, or the warnings of one without any. The texts are those of
 * `validateHouse`, `placementWarnings`, `surfaceWarnings` and `fileProblems`, and one about pieces out of shape.
 */
export function checkHouse(
  given: unknown,
  { materials = Object.keys(MATERIAL_NAMES), files, placement = true }: CheckOptions = {},
): Problem[] {
  const value = unshared(given)
  const errors = houseFaults(value)
  if (errors.length) return problemsIn(value, errors, 'error')
  const house = value as House
  const ids = entries(house).map(({ id }) => id)
  const warnings = [
    ...(placement ? placementFaults(house, ids) : []),
    ...surfaceFaults(house, materials),
    ...lightFaults(house),
    ...patternFaults(house),
    ...recipeFaults(house),
    ...sizeFaults(house),
    ...(files ? fileFaults(house, files) : []),
  ]
  return problemsIn(house, warnings, 'warning')
}

/** `time` follows from `sun`: by hand one can write an evening at an hour when it is still day. */
function lightFaults({ scene }: House): Fault[] {
  const { sun, time } = scene
  if (!sun || timeOf(sun) === time) return []
  const { month, hour } = sun
  const instead = time === 'day' ? 'an hour by day' : `an hour from ${hoursOf(time, month)}`
  return [
    {
      message: `scene: time is "${time}", but at ${hour} o'clock in month ${month} it is ${timeOf(sun)}, and in a film it looks so: write ${instead}, time "${timeOf(sun)}", or leave sun out`,
      item: scene,
      key: 'sun',
      kind: 'light',
    },
  ]
}

/** Patterns that this library only draws as pictures, but that load or run something in a page that takes in the SVG. */
const patternFaults = ({ materials }: House): Fault[] =>
  Object.entries(materials).flatMap(([name, item]) => {
    const problem = disguisedIn(item.image)
    if (!problem) return []
    return [
      {
        message: `material "${name}": ${problem}; it still shows, but draw it without that`,
        item,
        key: 'image',
        kind: 'material',
      },
    ]
  })
