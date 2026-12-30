import { expect, test } from 'bun:test'
import { findWay } from '../src/house/route'
import { growHouse, growInsides, growScenery, SceneryMemory, type Scenery } from '../src/scenery/index'
import { withInside } from '../src/scenery/insides/index'
import { atOnce } from '../src/steps'
import { route } from './uses-route'

test.each(['suburb', 'toadstool'])('%s keeps its own plan on a residential plot', async (from) => {
  const memory = new SceneryMemory()
  const wishes = from === 'suburb' ? { bedrooms: 3, baths: 2 } : undefined
  const lines = { from, seed: 3, inside: false, wishes }
  const ordinary = await growHouse(lines, { memory })
  expect(ordinary.problems).toEqual([])
  expect(ordinary.house).toBeDefined()
  expect(await growHouse({ ...lines, use: 'home' }, { memory })).toEqual(ordinary)
})

test('a suburban parade has a street door and a delivery door for each shop', async () => {
  const use = ['cafe', 'pharmacy', 'florist']
  const { house, problems } = await growHouse({ from: 'suburb', seed: 1, use, inside: false })
  expect(problems).toEqual([])
  expect(house!.floors).toHaveLength(1)
  expect(house!.floors[0]!.rooms.map((r) => r.use)).toEqual(use)
  expect(house!.objects.some((o) => o.type === 'gardentable')).toBe(true)
  const inside = atOnce(withInside(house!, 'parade'))
  const ground = inside.floors[0]!
  for (const [i, id] of use.entries()) {
    const rooms = route(ground, id)
    expect(rooms).toHaveLength(2)
    for (const room of rooms) {
      expect(ground.rooms.find((r) => r.id === room)?.use).toBe(id)
      expect(findWay(inside, `shop-${i}-door`, room)).not.toHaveProperty('why')
    }
    expect(findWay(inside, `shop-${i}-yard`, rooms[1]!)).not.toHaveProperty('why')
  }
}, 30_000)

test.each(['suburb', 'toadstool'])(
  '%s leaves the bakery for growInsides',
  async (style) => {
    const id = 'square-1'
    const scenery: Scenery = {
      style,
      seed: 3,
      village: { houses: 2 },
      changes: { [id]: { use: 'bakery' } },
      outside: 'none',
    }
    const { grown, problems } = await growScenery(scenery)
    expect(problems).toEqual([])
    const outer = grown!.houses.find((one) => one.id === id)!.house
    expect(outer.floors[0]!.rooms[0]!.use).toBe('bakery')
    expect(outer.objects.some((o) => o.floor)).toBe(false)
    const made = await growInsides(scenery, grown!, { ids: [id], timeout: 60_000 })
    expect([...made.problems, ...made.style]).toEqual([])
    const house = made.grown.houses.find((one) => one.id === id)!.house
    expect(house.objects.some((o) => o.id === 'bakery.counter')).toBe(true)
    if (style === 'toadstool') {
      expect(house.floors).toHaveLength(1)
      expect(house.floors[0]!.rooms).toHaveLength(1)
      expect(house.floors[0]!.walls.length).toBeGreaterThan(8)
      expect(findWay(house, 'front-door', 'bakery')).not.toHaveProperty('why')
    } else {
      expect(house.floors).toHaveLength(2)
      expect(route(house.floors[0]!, 'bakery')).toEqual(['bakery', 'bakehouse'])
      for (const room of house.floors[1]!.rooms) expect(findWay(house, 'flats-door', room.id)).not.toHaveProperty('why')
    }
  },
  90_000,
)

test('a stem too small for the tavern keeps its hatch and a single empty room', async () => {
  const { house, problems } = await growHouse({
    from: 'toadstool',
    plot: { wide: 8, deep: 9 },
    seed: 4,
    use: 'tavern',
    inside: false,
  })
  expect(problems).toEqual([])
  const inside = atOnce(withInside(house!, 'small'))
  const ground = inside.floors[0]!
  expect(ground.rooms).toHaveLength(1)
  expect(ground.rooms[0]!.use).toBe('tavern')
  expect(ground.rooms[0]!.from).toBeUndefined()
  expect(ground.walls.flatMap((w) => w.openings).some((o) => o.id === 'hatch')).toBe(true)
  expect(findWay(inside, 'front-door', ground.rooms[0]!.id)).not.toHaveProperty('why')
})
