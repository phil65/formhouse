import { describe, expect, test } from 'bun:test'
import { blankHouse } from '../src/house/blank'
import { BuildError } from '../src/house/builds'
import { type BuildWork, rebuild } from '../src/props/build'
import { NoTime, programOf } from '../src/props/program'
import { roomProgramOf } from '../src/props/room'
import { suiteProgramOf } from '../src/props/suite'
import { HouseProgram } from '../src/scenery/house-program'
import { Program } from '../src/scenery/program'
import { StyleError } from '../src/scenery/reasons'

const body = "export default () => ({ things: [thing('seat', { type: 'bench' })] })"
const unreadable = '\nexport default )'
const missing = 'export const options = {}'
const options = 'export const options = {\n  red: 1\n}\n' + body
const meta = 'export const meta = {\n  about: 1\n}\n' + body
const endless = 'while (true) {}\n' + body
const closed = new Error('closed')
const stopped = { signal: AbortSignal.abort(closed) }

const syntax = "SyntaxError: Unexpected token ')'. Code must be plain JavaScript written as a program body."
const option = `option "red": must be like { type: 'integer', minimum: 1, maximum: 4, default: 2 }, got 1`
const warning = {
  severity: 'warning',
  message: 'meta: about must be one line of up to 140 letters, got 1',
  line: 2,
} as const

for (const [kind, read, example] of [
  [
    'piece',
    programOf,
    `{ name, parts: [part("seat", { shape, size, at, surface }), …] }. What was a param() is in export const options = { width: { type: 'number', minimum: 0.6, maximum: 1.4, default: 0.8 } }, and is set.width`,
  ],
  ['room', roomProgramOf, '{ things: [thing("sofa", { from: "sofa", place: { against: "north" } }), …] }'],
  [
    'suite',
    suiteProgramOf,
    '{ minSize: [w, d], things: [thing("table", { from: "table", place: where.place ?? { center: true } }), …] }',
  ],
] as const) {
  describe(kind, () => {
    test('errors are returned, and a warning leaves the program usable', async () => {
      const message = `can't run: there is no "export default function (where, dice, set)" that gives back ${example}`
      expect(await read(unreadable)).toEqual([{ severity: 'error', message: `can't run: ${syntax}`, line: 2 }])
      expect(await read(missing)).toEqual([{ severity: 'error', message }])
      expect(await read(options)).toEqual([{ severity: 'error', message: `can't run: ${option}`, line: 2 }])
      expect(await read(meta)).toMatchObject({ aside: [warning] })
      await expect(read(body, stopped)).rejects.toBe(closed)
    })

    test('a loop gets a fault only if it had the full time', async () => {
      await expect(read(endless, { timeout: 100 })).rejects.toBeInstanceOf(NoTime)
      expect(await read(endless)).toEqual([
        { severity: 'error', message: 'comes to no end: a run may take 3 s', endless: true },
      ])
    })
  })
}

for (const [kind, read, late] of [
  ['style', Program.read, 'it comes to no end before any house is made'],
  ['house', HouseProgram.read, 'it comes to no end before it builds anything'],
] as const) {
  test(`${kind} throws a StyleError for the whole file and keeps warnings apart`, async () => {
    const failure = async (text: string, message: string, line?: number) => {
      const error = await read(text, text === endless ? { timeout: 200 } : {}).catch((error: unknown) => error)
      expect(error).toBeInstanceOf(StyleError)
      expect((error as StyleError).problems).toEqual([{ severity: 'error', plots: [], message, ...(line && { line }) }])
    }
    await failure(unreadable, syntax, 2)
    await failure(missing, 'there is no "export default function": that is what is called')
    await failure(options, option, 2)
    expect((await read(meta)).aside).toEqual([{ ...warning, plots: [] }])
    await failure(endless, late)
    await expect(read(body, stopped)).rejects.toBe(closed)
  })
}

test('a build throws a BuildError with the line in the message and ignores meta', async () => {
  const build = (code: string, work?: BuildWork) =>
    rebuild(blankHouse('Ground', { floor: 'Ground floor', room: 'Room' }), 'bench', { code }, work)
  const failure = async (code: string, message: string) => {
    const error = await build(code, code === endless ? { timeout: 200 } : {}).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(BuildError)
    expect((error as BuildError).message).toBe(message)
  }
  await failure(unreadable, `the program, line 2: ${syntax}`)
  await failure(
    missing,
    `the program can't run: there is no "export default function (set, dice)" that gives back { things: [thing("north", { at: [0, 40], parts: […] }), …] }`,
  )
  await failure(options, `the program, line 2: ${option}`)
  expect((await build(meta)).problems).toEqual([])
  await failure(endless, 'the program comes to no end: it may take 5 s')
  await expect(build(body, stopped)).rejects.toBe(closed)
})
