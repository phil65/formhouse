import { expect, test } from 'bun:test'
import { checkHouse, findWay, type House } from '../src/index'
import { growHouse, type StyledHouse } from '../src/scenery/index'
import { LANDMARKS } from './homes'

async function landmark(file: StyledHouse): Promise<House> {
  const { house, plain, problems, style } = await growHouse(file)
  expect({ plain, problems, style }).toEqual({ plain: undefined, problems: [], style: [] })
  expect(checkHouse(house)).toEqual([])
  return house!
}

test.each(LANDMARKS)(
  '%s has a way from the street to the top and refuses a plot too small',
  async (from) => {
    const house = await landmark({ from })
    const goal = house.floors.at(-1)!.rooms[0]!
    const way = findWay(house, { floor: undefined, position: [house.scene.plot[2] / 2, -0.5] }, goal.id)
    if (from === 'playground') expect(way).toMatchObject({ doors: [] })
    else expect(way).toMatchObject({ doors: expect.arrayContaining([expect.objectContaining({ id: 'front-door' })]) })

    const { house: none, problems, style } = await growHouse({ from, plot: { wide: 6, deep: 6 } })
    expect([none, style]).toEqual([undefined, []])
    expect(problems).toMatchObject([{ severity: 'error', path: ['plot', expect.stringMatching(/^(wide|deep)$/)] }])
  },
  15000,
)

test('a tower house gains a gate and then two more towers as the yard grows', async () => {
  const from = 'castle'
  const small = await landmark({ from, plot: { wide: 9, deep: 9 }, options: { keep: 'round' } })
  const yard = await landmark({ from, plot: { wide: 15, deep: 17 } })
  const ring = await landmark({ from, plot: { wide: 20, deep: 20 } })
  expect([small, yard, ring].map(({ floors }) => floors[0]!.rooms.length)).toEqual([1, 3, 5])
  expect(yard.floors[0]!.walls.flatMap(({ openings }) => openings)).toContainEqual(
    expect.objectContaining({ id: 'gate', type: 'passage', arch: 1.4 }),
  )
}, 15000)

test('one gets through the booking hall to the platform with or without the side offices', async () => {
  for (const wide of [9, 24]) {
    const house = await landmark({ from: 'station', plot: { wide, deep: 12 }, options: { hall: 'gable' } })
    expect(house.floors[0]!.rooms.length).toBe(wide === 9 ? 1 : 3)
    const way = findWay(house, 'hall', { floor: undefined, position: [wide / 2, 10] })
    expect(way).toMatchObject({ doors: [expect.objectContaining({ id: 'platform-door' })] })
  }
})

test('the stage door opens clear of the sails of a small post mill', async () => {
  const plot = { wide: 14, deep: 11 }
  const house = await landmark({ from: 'windmill', plot, options: { kind: 'post', sail: 'bare' } })
  expect(findWay(house, 'front-door', 'stage-door')).toHaveProperty('length')
  expect((await growHouse({ from: 'windmill', plot })).house).toBeUndefined()
})

test('the lantern and the cottage are both reached on a narrow plot', async () => {
  const house = await landmark({ from: 'lighthouse', plot: { wide: 9, deep: 15 }, options: { shape: 'square' } })
  expect(findWay(house, 'cottage', 'gallery-door')).toHaveProperty('length')
})

test('only the parts below the head of a wall can stand in it', async () => {
  const house = await landmark({ from: 'greenhouse', plot: { wide: 6, deep: 7 } })
  const frame = house.objects.find(({ id }) => id === 'glazing')!
  const { from, to } = house.floors[0]!.walls[1]!
  const across = (z: number) =>
    frame.parts!.push({
      shape: 'box',
      at: [from[0] - frame.position[0], (from[1] + to[1]) / 2, z],
      size: [1, 1, 0.3],
      surface: 'wood',
    })
  across(3)
  expect(checkHouse(house)).toEqual([])
  across(0.2)
  expect(checkHouse(house).some(({ message }) => message.includes('inside the wall wall-1'))).toBe(true)
})
