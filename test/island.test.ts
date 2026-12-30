import { expect, test } from 'bun:test'
import { checkHouse, findWay, type House } from '../src/index'
import { growHouse, growScenery, SceneryMemory } from '../src/scenery/index'
import { withInside } from '../src/scenery/insides/index'
import { USE_NAMES, USES } from '../src/scenery/uses'
import { atOnce } from '../src/steps'

const street = (house: House) => ({ floor: undefined, position: [house.scene.plot[2] / 2, -0.5] as [number, number] })

test('every island trade has a sign and a way through to its back room on the narrowest plot', async () => {
  const memory = new SceneryMemory()
  for (const use of USE_NAMES) {
    const { house, style, problems } = await growHouse(
      { from: 'island', use, plot: { wide: 8.6 }, inside: false, options: { flowers: 'lush' } },
      { memory },
    )
    expect([use, ...style, ...problems]).toEqual([use])
    const parts = house!.objects.flatMap((object) => object.parts ?? [])
    expect(parts.filter((part) => part.shape === 'text')).toHaveLength(1)
    if (use === 'tavern') {
      expect(house!.objects.find((o) => o.id === 'pergola')).toBeDefined()
      expect(house!.objects.filter((o) => o.parts?.some((p) => p.name === 'seat' && p.rest))).toHaveLength(2)
    }
    const inside = atOnce(withInside(house!, 'port'))
    const rooms = inside.floors[0]!.rooms
    expect(rooms.map((r) => r.from)).toEqual([USES[use].room.from, USES[use].back.from])
    for (const room of rooms) expect(findWay(inside, street(inside), room.id)).toHaveProperty('length')
  }
}, 30000)

test('a home without a use has the same terrace as an explicit home and a way upstairs inside', async () => {
  const file = { from: 'island', seed: 1, inside: false, options: { paint: '#136d63', flowers: 'lush' } }
  const { house } = await growHouse(file)
  expect((await growHouse({ ...file, use: 'home' })).house).toEqual(house!)
  expect(house!.objects.map((o) => o.id)).toEqual(expect.arrayContaining(['bougainvillea', 'outside-stairs']))
  expect(house!.floors[1]!.walls[0]!.openings).toContainEqual(
    expect.objectContaining({ id: 'terrace-door', surface: 'wood:#136d63' }),
  )
  const inside = atOnce(withInside(house!, 'lane'))
  for (const room of inside.floors[1]!.rooms) expect(findWay(inside, street(inside), room.id)).toHaveProperty('length')
})

test('the short mill fits an island plot and has no stage door over the drop', async () => {
  const { house, problems, style } = await growHouse({
    from: 'windmill',
    plot: { wide: 8.6, deep: 11 },
    options: { kind: 'island' },
  })
  expect([...problems, ...style]).toEqual([])
  expect(checkHouse(house!)).toEqual([])
  expect(house!.floors[1]!.walls.flatMap((w) => w.openings).some((o) => o.type === 'door')).toBe(false)
  expect(findWay(house!, street(house!), 'mill-1')).toHaveProperty('length')
})

test.each(['island', 'island-harbour'])(
  '%s puts a domed church above the sea',
  async (name) => {
    const file = Bun.YAML.parse(await Bun.file(`${import.meta.dir}/../examples/${name}.scenery.yaml`).text())
    const { grown, problems, style } = await growScenery(file)
    expect([...problems, ...style]).toEqual([])
    const site = name === 'island' ? 'hilltop' : 'quay'
    const church = grown!.houses.find((one) => one.id === site)!.house
    expect(checkHouse(church)).toEqual([])
    expect(findWay(church, street(church), 'nave')).toHaveProperty('length')
    expect(grown!.water!.waters.some((w) => w.kind === 'sea' && w.side === 'south')).toBe(true)
    if (site === 'quay') expect(grown!.water!.jetties).toHaveLength(2)
    else {
      expect(grown!.outside!.things.some((one) => one.id === 'church')).toBe(false)
      expect(grown!.houses.some((one) => one.house.name === 'Island mill')).toBe(true)
    }
  },
  30000,
)

test('leaving out the built-in church keeps the reserved ground and the other buildings', async () => {
  const place = { style: 'island', seed: 2, layout: { kind: 'hill-town', houses: 0 } }
  const { grown } = await growScenery(place)
  const { grown: bare, problems } = await growScenery({ ...place, changes: { church: 'none' } })
  expect(problems).toEqual([])
  expect(grown!.outside!.things.some((one) => one.id === 'church')).toBe(true)
  expect(bare!.outside!.things).toEqual(grown!.outside!.things.filter((one) => one.id !== 'church'))
  expect(bare!.layout).toEqual(grown!.layout!)
})
