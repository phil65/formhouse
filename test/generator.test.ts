import { expect, test } from 'bun:test'
import { generatorOf } from '../src/program.js'

const LIMITS = { timeout: 2000, most: 10_000 }

test('a file has just one default export, even among many', () => {
  const more = 'export default () => 1\n'.repeat(2000)
  expect(() => generatorOf(`const a = 1\n${more}`, LIMITS)).toThrow(
    expect.objectContaining({ message: expect.stringContaining("Duplicate export 'default'"), line: 3, kind: 'read' }),
  )
})

test('the names of constants are also free in the function', async () => {
  const program = generatorOf(
    'export const all = 1\nexport const __all = 2\nexport const name = 3\nexport default () => __all + all + name',
    LIMITS,
  )
  expect(await program.constants(['all', '__all', 'name'])).toEqual({ all: 1, __all: 2, name: 3 })
  expect(await program.make({}, () => 0)).toBe(6)
})
