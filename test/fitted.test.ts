import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  checkHouse,
  checkProp,
  checkRoom,
  fillProps,
  type House,
  type OptionValues,
  readFiles,
  standardPiece,
  standardRoom,
  validateHouse,
} from '../src/index'

async function made(name: string, options: OptionValues) {
  const { text } = (await standardPiece(name))!
  const { problems, parts, size } = await checkProp(text, { seed: 4, options })
  expect({ name, options, problems }).toEqual({ name, options, problems: [] })
  return { parts: parts!, size: size! }
}

test('every run is filled edge to edge with standard units, including either side of an appliance threshold', async () => {
  for (let cm = 180; cm <= 550; cm += 10) {
    const { parts, size } = await made('kitchenrun', { width: cm / 100 })
    const units = parts.filter((part) => part.name?.endsWith(' plinth'))
    let edge = -cm / 200
    for (const unit of units) {
      const w = unit.size![0]
      expect([0.3, 0.4, 0.45, 0.6, 0.8, 0.9]).toContain(w)
      expect(unit.at![0] - w / 2).toBeCloseTo(edge)
      edge += w
    }
    expect(edge).toBeCloseTo(cm / 200)
    expect(size[0]).toBeCloseTo(cm / 100)
    expect(parts.some(({ name }) => name === 'hob')).toBe(true)
    expect(parts.some(({ name }) => name === 'sink')).toBe(true)
    expect(units.some(({ name }) => name?.startsWith('fridge'))).toBe(cm >= 210)
    expect(units.some(({ name }) => name?.startsWith('dishwasher'))).toBe(cm >= 270)
  }
})

test('the corner fits inside the width even with just enough room for the appliances', async () => {
  for (const width of [1.8, 1.9, 2, 2.1, 2.4])
    for (const equipment of ['full', 'cooking', 'washing', 'storage']) {
      const { parts, size } = await made('kitchenrun', { shape: 'corner', width, equipment })
      expect(size[0]).toBe(width)
      expect(parts.some(({ name }) => name === 'sink')).toBe(equipment === 'full' || equipment === 'washing')
      expect(parts.some(({ name }) => name === 'hob')).toBe(equipment === 'full' || equipment === 'cooking')
    }
})

test('the return has its own direction and island seats have knee room', async () => {
  const { parts, size } = await made('kitchenrun', { shape: 'corner', width: 4 })
  expect(size).toEqual([4, 2.5, 2.16])
  expect(parts.find(({ name }) => name === 'return drawers drawer 1')?.joint?.by).toEqual([-0.43, 0, 0])
  expect(parts.find(({ name }) => name === 'return')?.rest).toBe(true)
  const island = await made('kitchenrun', { shape: 'island', equipment: 'storage' })
  expect(island.size).toEqual([3.3, 0.9, 0.9])
  expect(island.parts.find(({ name }) => name === 'worktop')?.size).toEqual([3.3, 0.9, 0.036])
})

test('turning the shelf refits the same drawers upright in the transposed grid', async () => {
  for (const lying of [true, false]) {
    const { parts, size } = await made('cubes', { columns: 2, rows: 4, lying, inserts: 'drawers' })
    expect(size[0]).toBeCloseTo(lying ? 1.436 : 0.736)
    expect(size[2]).toBeCloseTo(lying ? 0.736 : 1.436)
    expect(new Set(parts.map((p) => p.joint?.name).filter(Boolean)).size).toBe(16)
    expect(parts.filter((p) => p.name?.startsWith('board ') && p.rest)).toHaveLength(lying ? 3 : 5)
  }
})

test('a desk has knee room and a wardrobe has two sliding tracks above its drawers', async () => {
  const desk = await made('wallunit', { centre: 'desk', bays: 4 })
  const middle = desk.parts.filter((p) => p.name?.startsWith('bay 2 board'))
  expect(middle[0]).toMatchObject({ name: 'bay 2 board 3', size: [1.176, 0.64, 0.036], rest: true })
  const closet = await made('closet', { doors: 'sliding', drawers: 3 })
  const leaves = closet.parts.filter((p) => p.name?.startsWith('door '))
  expect(leaves.map((p) => p.joint?.by?.[0])).toEqual([0.78, -0.78])
  expect(Math.abs(leaves[0]!.at![1] - leaves[1]!.at![1])).toBeGreaterThan(0.03)
})

test('fitted kitchens and bunks are opt-in room arrangements', async () => {
  for (const [name, options, from] of [
    ['kitchen', { fitted: true }, 'kitchenrun'],
    ['children', { children: 2, bunk: true }, 'bunkbed'],
  ] as const) {
    const { text } = (await standardRoom(name))!
    const { house, problems } = await checkRoom(text, { options })
    expect(problems).toEqual([])
    expect(house!.objects.map((o) => o.from)).toContain(from)
    const usual = await checkRoom(text)
    expect(usual.house!.objects.map((o) => o.from)).not.toContain(from)
  }
})

test.each(['flat', 'family'])('%s uses the shared look and leaves room for the fronts to open', async (name) => {
  const read = (file: string) => readFileSync(resolve(import.meta.dir, '../examples/fitted', file), 'utf8')
  const house: House = JSON.parse(read(name + '.house.json'))
  expect(validateHouse(house)).toEqual([])
  const files = await readFiles(house, (file) => (file === 'clay.look.json' ? read(file) : null))
  const { problems, of, house: filled } = await fillProps(house, files)
  expect(problems).toEqual([])
  const kitchen = filled.objects.find((o) => o.from === 'kitchenrun')!
  expect(kitchen.parts!.find((p) => p.name === 'worktop')?.surface).toBe(
    'wood:' + JSON.parse(read('clay.look.json')).values.wood,
  )
  expect(
    checkHouse(house, { files, props: of }).filter((p) => !p.message.includes('covers part of the window')),
  ).toEqual([])
})
