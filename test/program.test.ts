import { expect, test } from 'bun:test'
import { chance, CodeError, generatorOf, optionFaults, optionsIn, schemaOf, valuesOf } from '../src/program.js'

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
