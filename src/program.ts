/**
 * For a host with kinds of programs of its own: a file with `export const options` and one
 * `export default function (input, dice, settings)` that gives plain data, as pieces, rooms and styles are. This is what
 * runs them here, and it knows nothing of houses: the same input, settings and rolls always give the same, there is no
 * clock, no chance but the dice, nothing to load, and each call begins anew.
 *
 *   const program = generatorOf(text, { timeout: 2000, most: 400_000 })
 *   const { options, wrong } = optionsIn((await program.constants(['options'])).options)
 *   const data = await program.make(input, (name) => chance(seed, name), { settings: valuesOf(options, set) })
 *
 * What it throws is a `CodeError` with the line of the text. What the data are is up to the host: check them.
 */
import { schemaOf as schema } from 'madmanscript/options'
import type { Options, OptionsSchema } from './sandbox/options.js'

export {
  CodeError,
  fail,
  type Functions,
  type Generator,
  generatorOf,
  type GeneratorOptions,
  type Help,
  NO_FUNCTION,
  type RunOptions,
  type Signal,
} from 'madmanscript'
export {
  chance,
  type Dice,
  MOST_OPTIONS,
  optionFaults,
  type OptionsOf,
  type OptionValues,
  valuesOf,
} from 'madmanscript/options'
export { optionsIn, type Option, type Options, type OptionsSchema } from './sandbox/options.js'

export const schemaOf: (options: Options) => OptionsSchema = schema
