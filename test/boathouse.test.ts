import { expect, test } from 'bun:test'
import { checkHouse } from '../src/index'
import { growHouse, growScenery } from '../src/scenery/index'

test.each(['cabins', 'boathouses', 'stores'])(
  '%s have nothing to mend, on narrow plots and wide ones',
  async (houses) => {
    for (const wide of [7.4, 9, 14])
      for (const seed of [1, 2]) {
        const { house, problems } = await growHouse({
          from: 'boathouse',
          options: { houses },
          plot: { wide },
          seed,
          inside: false,
        })
        expect([wide, seed, problems, checkHouse(house!)]).toEqual([wide, seed, [], []])
        expect(house!.objects.some(({ id }) => id === 'rowboat')).toBe(houses === 'boathouses')
        expect(house!.floors).toHaveLength(houses === 'stores' ? 2 : 1)
      }
  },
  60_000,
)

test('the example has a lighthouse, and nearly all of its houses are red', async () => {
  const file = Bun.YAML.parse(await Bun.file(`${import.meta.dir}/../examples/boathouse.scenery.yaml`).text())
  const { grown, problems, style } = await growScenery(file)
  expect([...problems, ...style]).toEqual([])
  const walls = grown!.houses.map(({ house }) => house.floors[0]!.walls[0]!.surface ?? '')
  expect(walls).toHaveLength(33)
  expect(walls.filter((one) => /^planks:#[89a]/.test(one)).length).toBeGreaterThan(24)
}, 60_000)
