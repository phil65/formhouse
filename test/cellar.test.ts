import { expect, test } from 'bun:test'
import { bench, checkProp, type OptionValues, standardPiece, switched } from '../src/index'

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

test('pantry bins slide as a unit and a short case leaves space for tall bottles', async () => {
  const { parts } = await made('pantry', { width: 0.6, height: 0.9, boards: 5, goods: 'bottles', full: 1 })
  const bin = parts.filter((p) => p.joint)
  expect(bin.map((p) => p.joint!.name)).toEqual(Array(4).fill('bay 1 board 1 bin'))
  const bottles = parts.filter((p) => p.name?.includes('.glass '))
  expect(bottles.length).toBeGreaterThan(0)
  for (const p of bottles) expect(p.at![2] + p.size![2] + 0.023).toBeLessThan(0.9 - 0.038)
})

test('the lantern light switches independently of its glazed door', async () => {
  const { parts } = await made('lantern', {})
  const house = bench({ type: 'custom', parts })
  const lantern = house.objects[0]!
  expect(parts.filter((p) => p.joint?.name === 'door').map((p) => p.name)).toEqual(['stile', 'rail', 'window', 'catch'])
  lantern.open = true
  for (const on of [false, true]) {
    lantern.on = on
    expect(switched(house, lantern.id)).toEqual({ kind: 'lamp', on })
  }
})
