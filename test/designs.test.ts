import { expect, test } from 'bun:test'
import { jointsOf } from '../src/house/joints'
import { checkProp, findInStock, type OptionValues, standardPiece } from '../src/index'
import { STOCK } from '../src/scenery/index'

async function made(from: string, options: OptionValues = {}) {
  const { text } = (await standardPiece(from))!
  const { parts, problems } = await checkProp(text, { seed: 1, options })
  expect(problems).toEqual([])
  return parts!
}

test.each([
  ['armchair', 'wingchair'],
  ['shower', 'cornershower'],
  ['mailbox', 'letterbox'],
  ['counter', 'baseunit'],
])('the stock offers both designs for %s', (role, other) => {
  const names = findInStock(STOCK, { level: 'piece', role }).map((item) => item.name)
  expect(names).toEqual(expect.arrayContaining([role, other]))
})

test.each(['shelf', 'wallshelf'])('%s can have books and a plant independently', async (from) => {
  for (const plant of [false, true]) {
    const counts = []
    for (const full of [0, 0.5, 1]) {
      const parts = await made(from, { full, plant })
      expect(parts.some(({ name }) => name === 'plant.pot')).toBe(plant)
      counts.push(parts.filter(({ material }) => material === 'paper').length)
    }
    expect(counts[0]).toBe(0)
    expect(counts[1]).toBeGreaterThan(0)
    expect(counts[2]).toBeGreaterThan(counts[1]!)
  }
})

test.each([
  ['shelf', { full: 0.9, accent: '#3a78f0' }],
  ['wallshelf', { full: 0.9, accent: '#3a78f0' }],
  ['books', { count: 6, upright: true, accent: '#3a78f0' }],
] as const)('%s keeps book covers around accent when covers is accent', async (from, base) => {
  const mixed = await made(from, base)
  const explicitMixed = await made(from, { ...base, covers: 'mixed' })
  expect(explicitMixed).toEqual(mixed)
  const themed = await made(from, { ...base, covers: 'accent' })
  const coverColors = themed
    .filter(({ material, name }) => material === 'paper' && !name?.includes('pages') && !name?.includes('band'))
    .map(({ surface }) => surface!)
  expect(new Set(coverColors).size).toBeGreaterThanOrEqual(3)
  // Every cover around #3a78f0 stays genuinely blue (blue channel clearly exceeds red).
  for (const hex of coverColors) {
    expect(hex).toMatch(/^#[0-9a-f]{6}$/)
    const r = parseInt(hex.slice(1, 3), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    expect(b).toBeGreaterThan(r + 40)
  }
})

test.each(['round', 'oblong'])('the %s coffee table can have magazines and a bare top', async (shape) => {
  const parts = await made('coffeetable', { shape, shelf: true, laid: false })
  expect(parts.filter(({ rest }) => rest).map(({ name }) => name)).toEqual(['top', 'shelf'])
  const paper = parts.filter(({ material }) => material === 'paper')
  expect(paper.length).toBeGreaterThan(0)
  expect(paper.every(({ at }) => at![2] < 0.3)).toBe(true)
})

test('the door fittings and the notes go along when opened', async () => {
  const parts = await made('fridge', { notes: true, right: false })
  const notes = parts.filter(({ name }) => name?.startsWith('note ') || name?.startsWith('magnet '))
  expect(notes).toHaveLength(6)
  expect(notes.every(({ joint }) => joint?.name === 'door' && joint.turn === -90)).toBe(true)
  for (const right of [false, true]) {
    const shower = await made('cornershower', { right })
    expect(shower.find(({ name }) => name === 'handle')?.joint).toMatchObject({ name: 'door', turn: right ? -90 : 90 })
  }
  const cabinet = await made('baseunit')
  const joints = jointsOf({ type: 'custom', parts: cabinet })
  expect(joints.filter(({ by }) => by)).toHaveLength(3)
  expect(joints.filter(({ turn }) => turn)).toHaveLength(3)
})

test.each([
  ['wardrobe', { width: 1.9, era: 'classic', fronts: '#efe9dd' }],
  ['dresser', { width: 1.2 }],
  ['fridge', { notes: true }],
  ['stove', { hotplates: true }],
] as const)('the %s keeps the names of the fronts that can be opened', async (type, options) => {
  const parts = await made(type, options)
  const names = jointsOf({ type: 'custom', parts }).map(({ name }) => name)
  expect(names.sort()).toEqual(
    jointsOf({ type })
      .map(({ name }) => name)
      .sort(),
  )
})
