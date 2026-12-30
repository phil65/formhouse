import { expect, test } from 'bun:test'
import { checkHouse, findWay } from '../src/index'
import { checkScenery, groundSurfaces, growHouse, growScenery } from '../src/scenery/index'

test('both saloon leaves swing and leave a path from the street, even when boarded up', async () => {
  const { house, problems } = await growHouse({
    from: 'frontier',
    use: 'tavern',
    plot: { wide: 10 },
    seed: 5,
    options: { condition: 'abandoned' },
  })
  expect(problems).toEqual([])
  expect(checkHouse(house!)).toEqual([])
  const doors = house!.objects.find((o) => o.id === 'batwings')
  const turns = doors?.parts?.flatMap((p) => p.joint?.turn ?? []) ?? []
  expect(Math.min(...turns)).toBeLessThan(0)
  expect(Math.max(...turns)).toBeGreaterThan(0)
  const way = findWay(house!, { position: [5, -0.5], floor: undefined }, 'tavern')
  expect('doors' in way && way.doors[0]?.id).toBe('front-door')
}, 60_000)

test('a sign without a trade leaves the rooms for a home', async () => {
  const file = { from: 'frontier', seed: 3, inside: false }
  const { house } = await growHouse(file)
  const { house: home } = await growHouse({ ...file, use: 'home' })
  const sign = (h: typeof house) => h!.objects.some((o) => o.parts?.some((p) => p.shape === 'text'))
  expect(sign(house)).toBe(true)
  expect(house!.floors[0]!.rooms[0]!.use).toBeUndefined()
  expect(sign(home)).toBe(false)
})

test.each([
  ['frontier', 28],
  ['ghost-town', 28],
  ['fading-town', 25],
])(
  '%s has a main street with shops or their old signs',
  async (name, count) => {
    const file = Bun.YAML.parse(await Bun.file(`${import.meta.dir}/../examples/${name}.scenery.yaml`).text())
    const { grown, problems, style } = await growScenery(file)
    expect([...problems, ...style]).toEqual([])
    const houses = grown!.houses.map((one) => one.house)
    expect(houses).toHaveLength(count)
    expect(houses.some((h) => h.objects.some((o) => o.parts?.some((p) => p.shape === 'text')))).toBe(true)
    expect(houses.some((h) => h.floors[0]!.rooms.some((r) => r.use))).toBe(name !== 'ghost-town')
  },
  60_000,
)

test('unpaved streets are of what the lanes are', () => {
  const { way, square } = groundSurfaces({ kind: 'desert' })
  expect(square).not.toBe(way)
  expect(groundSurfaces({ kind: 'desert', unpaved: true })).toMatchObject({ way, square: way })
  expect(checkScenery({ style: 'frontier', ground: { unpaved: true }, village: { houses: 3 } })).toEqual([])
})
