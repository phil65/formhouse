import { expect, test } from 'bun:test'
import { checkHouse, findWay, type House } from '../src/index'
import { growHouse, growInsides, growScenery, SceneryMemory, type Scenery } from '../src/scenery/index'
import { withInside } from '../src/scenery/insides/index'
import { shellOf } from '../src/scenery/insides/shell'
import { USE_NAMES, USES } from '../src/scenery/uses'
import { atOnce } from '../src/steps'

const signs = (house: House) => house.objects.flatMap(({ parts }) => parts?.flatMap((p) => p.text ?? []) ?? [])

test('each chalet trade gets its sign, back room and a separate way up even on the narrowest plot', async () => {
  const memory = new SceneryMemory()
  for (const use of USE_NAMES) {
    const { house, problems, style } = await growHouse(
      { from: 'chalet', seed: 2, plot: { wide: 12.6 }, use, inside: false },
      { memory },
    )
    expect([...problems, ...style]).toEqual([])
    expect(signs(house!)).toEqual([use.toUpperCase()])
    const inside = atOnce(withInside(house!, 'alps'))
    const ground = inside.floors[0]!
    const trade = ground.rooms.find((r) => r.id === use)!
    expect(trade).toMatchObject(USES[use].room)
    expect(ground.rooms.map((r) => r.id)).toContain(USES[use].back.id)
    const {
      rect: [w, s, e, n],
      depth: d,
    } = shellOf(ground, trade, () => false)!
    expect(e - w - d[0] - d[2]).toBeGreaterThanOrEqual(USES[use].least[0])
    expect(n - s - d[1] - d[3]).toBeGreaterThanOrEqual(USES[use].least[1])
    expect(findWay(inside, 'flats-door', inside.floors.at(-1)!.rooms[0]!.id)).not.toHaveProperty('why')
  }
}, 30_000)

test('a chalet with no use is a home, even when it has a barn', async () => {
  const file = { from: 'chalet', seed: 1, inside: false }
  const { house } = await growHouse(file)
  const { house: home } = await growHouse({ ...file, use: 'home' })
  expect(home).toEqual(house)
  expect(signs(home!)).toEqual([])
  expect(home!.floors[0]!.rooms[0]!.use).toBeUndefined()
  expect(home!.roofs.map((r) => r.id)).toContain('hay-roof')
})

const example = async (season: string) => {
  const file = Bun.YAML.parse(
    await Bun.file(`${import.meta.dir}/../examples/alpine${season}.scenery.yaml`).text(),
  ) as Scenery
  const { grown, problems, style } = await growScenery(file)
  expect([...problems, ...style]).toEqual([])
  return { file, grown: grown! }
}

test('the same village in snow has bare balconies and keeps its trades, farmhouses and chapel', async () => {
  const { file, grown } = await example('')
  const { grown: snow } = await example('-snow')
  expect(snow.ground.kind).toBe('snow')
  expect(snow.plots).toEqual(grown.plots)
  const shells = (place: typeof grown) =>
    place.houses.map(({ id, house: { floors, roofs } }) => ({ id, floors, roofs }))
  expect(shells(snow)).toEqual(shells(grown))
  const blooms = (place: typeof grown) =>
    place.houses.some(({ house }) =>
      house.objects.some((o) => o.id.startsWith('gallery-') && o.parts?.some((p) => p.shape === 'hull')),
    )
  expect([blooms(grown), blooms(snow)]).toEqual([true, false])
  expect(
    grown.houses.some(
      ({ house }) =>
        house.name === 'Farmhouse' && house.roofs.length === 1 && house.objects.some((o) => o.id === 'barn'),
    ),
  ).toBe(true)
  for (const { id, house } of grown.houses) expect([id, checkHouse(house)]).toEqual([id, []])
  const chapel = grown.houses.find((h) => h.id === 'hilltop')!.house
  expect(findWay(chapel, 'front-door', 'nave')).not.toHaveProperty('why')
  const id = 'bell-street-l1'
  const open = await growInsides(file, grown, { ids: [id] })
  expect([...open.problems, ...open.style]).toEqual([])
  const inn = open.grown.houses.find((h) => h.id === id)!.house
  expect(inn.objects.some((o) => o.id.startsWith('tavern.'))).toBe(true)
  expect(findWay(inn, 'front-door', 'galley')).not.toHaveProperty('why')
  expect(findWay(inn, 'flats-door', inn.floors.at(-1)!.rooms[0]!.id)).not.toHaveProperty('why')
}, 60_000)
