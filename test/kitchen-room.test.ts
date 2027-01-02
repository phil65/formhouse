import { expect, test } from 'bun:test'
import { bench, checkHouse, fillProps, type Opening, type P2 } from '../src/index'

async function room(width: number, depth: number, door: number, window?: number, fitted = true) {
  const house = bench()
  const floor = house.floors[0]!
  floor.height = 2.65
  const outline: P2[] = [
    [0, 0],
    [width, 0],
    [width, depth],
    [0, depth],
  ]
  floor.rooms = [
    {
      id: 'room',
      name: 'Kitchen',
      outline,
      floor: 'planks',
      walls: 'plaster',
      from: 'kitchen',
      seed: 3,
      options: { fitted, seats: 0, full: 0 },
    },
  ]
  floor.walls = outline.map((from, i) => {
    const openings: Opening[] = []
    if (i === 0) openings.push({ id: 'door', type: 'door', width: 0.86, at: door, height: 2.1, sill: 0 })
    if (i === 2 && window)
      openings.push({ id: 'window', type: 'window', width: 1.35, at: width - window, height: 1.2, sill: 1 })
    return {
      id: 'wall-' + i,
      from,
      to: outline[(i + 1) % 4]!,
      thickness: 0.16,
      exterior: true,
      surface: 'plaster',
      openings,
    }
  })
  const { house: filled, problems, of } = await fillProps(house, {})
  expect([...problems, ...checkHouse(house, { files: {}, props: of })]).toEqual([])
  const units = filled.objects.find((o) => o.id === 'room.units')!
  expect(units.from).toBe(fitted ? 'kitchenrun' : 'sinkunit')
  return units
}

test('two free walls take a return and a narrow room uses both sides', async () => {
  const l = await room(3.6, 3.2, 2.7)
  expect(l.options!.left).toBeGreaterThan(0)
  expect(l.options!.right).toBeUndefined()
  const u = await room(2.95, 4.2, 1.4)
  expect(u.options!.left).toBeGreaterThan(0)
  expect(u.options!.right).toBeGreaterThan(0)
  expect(Number(u.options!.width) - 1.26).toBeGreaterThanOrEqual(1)
})

test('there is at least a metre on all four sides of a fitted island', async () => {
  const units = await room(4.2, 4.1, 0.9)
  expect(units.options!.shape).toBe('paired')
  expect(units.rotation).toBe(0)
  const top = units.parts!.find((p) => p.name === 'island top')!
  const [x, y] = units.position
  const half = top.size![0] / 2
  expect(Math.min(x, 4.2 - x) - 0.08 - half).toBeGreaterThanOrEqual(1)
  expect(y + top.at![1] - 0.45 - 0.08).toBeGreaterThanOrEqual(1)
  expect(4.1 - 0.08 - 0.65 - y - top.at![1] - 0.45).toBeGreaterThanOrEqual(1)
})

test('the opening is above the sink and clear of every upper cupboard', async () => {
  const units = await room(3.9, 3.2, 2.9, 1.9)
  expect(units.rotation).toBe(0)
  const offset = units.position[0] - 1.9
  expect(Math.abs(offset + units.parts!.find((p) => p.name === 'sink')!.at![0])).toBeLessThan(0.675)
  const boards = units.parts!.filter((p) => p.name?.startsWith('wall ') && p.name.endsWith(' back'))
  expect(boards.length).toBeGreaterThan(0)
  for (const p of boards) expect(Math.abs(offset + p.at![0]) - p.size![0] / 2).toBeGreaterThanOrEqual(0.675)
})

test('a shallow room keeps its straight run and separate units remain the default', async () => {
  const units = await room(4.4, 2.4, 2.15)
  expect(units.options).toEqual({ width: 4.1 })
  await room(3.6, 3.2, 2.7, undefined, false)
})
