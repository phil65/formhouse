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
 *
 * `bestOfMany` makes many of them from seeds and options and gives back a few: the best, or those that differ most. It is
 * a trial, and only here: nobody knows yet whether numbers or a model pick what a person picks (`docs/ideas.md`).
 */
export { CodeError, fail, type RunOptions, type Signal } from './sandbox/code.js'
export { chance, type Dice } from './sandbox/dice.js'
export { generatorOf, NO_FUNCTION, type Generator, type Help } from './sandbox/generator.js'
export {
  MOST_OPTIONS,
  optionFaults,
  optionsIn,
  schemaOf,
  valuesOf,
  type Option,
  type Options,
  type OptionsOf,
  type OptionsSchema,
  type OptionValues,
} from './sandbox/options.js'
// Many of them made, the best shown: a trial.
export {
  type Best,
  bestOfMany,
  type By,
  type Candidate,
  type Choice,
  type Choose,
  type Disagreed,
  type Dropped,
  type Judge,
  type Many,
  type Why,
} from './many/index.js'
