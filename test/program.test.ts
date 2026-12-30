import { expect, test } from 'bun:test'
import {
  bestOfMany,
  chance,
  CodeError,
  generatorOf,
  optionFaults,
  optionsIn,
  schemaOf,
  valuesOf,
} from '../src/program.js'

/** A kind that is none of this library's: the host only says what it hears and checks what comes back. */
const TUNE = `import type { Dice } from 'somewhere'
export const options = {
  notes: { type: 'integer', minimum: 1, maximum: 8, default: 3 },
  low: { type: 'boolean', default: false },
} as const

export default function tune(about: { key: string }, dice: Dice, set: { notes: number; low: boolean }) {
  const steps = Array.from({ length: set.notes }, (_, i) => dice.whole('step-' + i, 0, 7))
  return { key: about.key, octave: set.low ? 2 : 4, steps }
}`
const LIMITS = { timeout: 2000, most: 10_000 }

test('a host runs a file of a kind of its own: options, dice by name, plain data', async () => {
  const program = generatorOf(TUNE, LIMITS)
  const { options, wrong } = optionsIn((await program.constants(['options'])).options)
  expect(wrong).toEqual([])
  expect(Object.keys(schemaOf(options).properties)).toEqual(['notes', 'low'])
  expect(optionFaults(options, { notes: 9, lo: true }).map(({ key }) => key)).toEqual(['notes', 'lo'])

  const make = (seed: number, set = {}) =>
    program.make({ key: 'd' }, (name) => chance(seed, name), { settings: valuesOf(options, set) })
  const first = (await make(7)) as { key: string; octave: number; steps: number[] }
  expect(first).toMatchObject({ key: 'd', octave: 4 })
  expect(first.steps).toHaveLength(3)
  expect(await make(7)).toEqual(first)
  // One more note changes none of those before it: each has a name of its own.
  const longer = (await make(7, { notes: 5, low: true })) as typeof first
  expect(longer.octave).toBe(2)
  expect(longer.steps.slice(0, 3)).toEqual(first.steps)
  expect(await make(8)).not.toEqual(first)
})

test('what fails has the line of the text', async () => {
  const program = generatorOf('export default function tune() {\n  return Math.random()\n}', LIMITS)
  const error = await program.make({}, () => 0).catch((thrown: unknown) => thrown)
  expect(error).toBeInstanceOf(CodeError)
  expect(error).toMatchObject({ line: 2, kind: 'run' })
  expect((error as CodeError).message).toContain('dice.between')
})

test('many of them made and the best shown, as in docs/programs.md: a trial', async () => {
  const program = generatorOf(TUNE, LIMITS)
  const { options } = optionsIn((await program.constants(['options'])).options)
  const tune = async (seed: number | string, set: { notes: number }) =>
    (await program.make({ key: 'd' }, (name) => chance(seed, name), { settings: valuesOf(options, set) })) as {
      steps: number[]
    }
  const { chosen, dropped, tried } = await bestOfMany({
    make: tune,
    seeds: 12,
    options: [{ notes: 3 }, { notes: 5 }],
    drop: { flat: ({ steps }) => new Set(steps).size < 2 },
    measure: { range: ({ steps }) => Math.max(...steps) - Math.min(...steps) },
    choose: { best: 3, by: 'range' },
  })
  expect(tried).toBe(24)
  expect(chosen).toHaveLength(3)
  const { choice, made } = chosen[0]!
  expect(choice.why).toEqual([{ by: 'range', place: 1, of: 24 - dropped.length }])
  expect(choice.measures.range).toBe(Math.max(...made.steps) - Math.min(...made.steps))
  // Written down, it is that tune again whenever it is made, and nobody chooses again.
  expect(await tune(choice.seed, choice.options)).toEqual(made)
})
