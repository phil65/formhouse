import { expect, test } from 'bun:test'
import { checkProp, type OptionValues, standardPiece } from '../src/index'

async function made(name: string, options: OptionValues) {
  const { text } = (await standardPiece(name))!
  const { parts, size, problems } = await checkProp(text, { seed: 1, options })
  expect(problems).toEqual([])
  return { parts: parts!, size: size! }
}

test('the largest rack fits its bins into one outline even when fully stocked', async () => {
  for (const diagonal of [true, false]) {
    const { parts } = await made('winerack', { width: 3.8, height: 2.5, diagonal, full: 1 })
    expect(parts.find((p) => p.name === 'bins')!.holes!.length).toBeLessThanOrEqual(60)
    expect(parts.some((p) => p.name?.startsWith('bottle '))).toBe(true)
  }
})

test('only an upright cask offers its head as a shelf', async () => {
  for (const support of ['upright', 'lying', 'cradle']) {
    const { parts, size } = await made('barrel', { height: 0.7, support })
    expect(parts.some((p) => p.rest)).toBe(support === 'upright')
    expect(parts.some((p) => p.name === 'saddle')).toBe(support === 'cradle')
    expect(size[2]).toBeCloseTo(0.7, 1)
  }
})
