import { describe, expect, test } from 'bun:test'
import { bounds, clearOutline, pointInPolygon } from '../src/house/plan'
import { openingRooms } from '../src/house/place'
import { findWay, shutRooms } from '../src/house/route'
import type { House } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'
import { route } from './uses-route'
import {
  checkScenery,
  growHouse,
  growInsides,
  growScenery,
  SceneryMemory,
  type Scenery,
  type StyledHouse,
} from '../src/scenery/index'
import type { StylePlot } from '../src/scenery/style'
import { withInside } from '../src/scenery/insides/index'
import { shellOf } from '../src/scenery/insides/shell'
import { SHIPPED } from '../src/scenery/styles/index'
import { unmet } from '../src/scenery/insides/wishes'
import { atOnce } from '../src/steps'
import { USE_NAMES, USES, usesAt } from '../src/scenery/uses'

const city: Scenery = {
  style: 'brownstone',
  seed: 3,
  city: { avenues: 2, streets: 3, outskirts: 0, houses: 8 },
  trees: 0,
  outside: 'none',
}
const plotOf = (more: Partial<StylePlot>): StylePlot => ({
  id: 'way-l1',
  at: 'way',
  number: 1,
  wide: 15,
  deep: 18,
  edges: { front: 'street', right: 'neighbour', back: 'open', left: 'neighbour' },
  free: { left: 0, right: 0, back: 10 },
  slope: { front: 0, right: 0, back: 0, left: 0 },
  central: 1,
  ...more,
})
const row = Array.from({ length: 200 }, (_, i) => plotOf({ id: `way-l${i + 1}`, number: i + 1 }))
const usesIn = (grown: Awaited<ReturnType<typeof growScenery>>['grown']) =>
  grown!.houses.flatMap(({ house }) => house.floors[0]!.rooms.flatMap(({ use }) => use ?? []))

describe('what a plot is for', () => {
  test('is as often as it is said, and seldom what the next one is', () => {
    const all = row.map((plot) => usesAt({ cafe: 3, bakery: 1 }, plot, 1)[0]).filter((one) => one !== undefined)
    const cafes = all.filter((one) => one === 'cafe').length / all.length
    expect(cafes).toBeGreaterThan(0.68)
    expect(cafes).toBeLessThan(0.82)
    const mixed = row.map((plot) => usesAt('mixed', plot, 1)[0])
    const alike = mixed.filter((one, i) => one !== undefined && one === mixed[i + 1]).length
    expect(alike).toBeLessThan(6)
  })

  test('is a home where few come by, and nothing that has no room there', () => {
    expect(row.flatMap((plot) => usesAt('mixed', { ...plot, central: 0.2 }, 1))).toEqual([])
    const narrow = row.flatMap((plot) => usesAt('mixed', { ...plot, wide: 5 }, 1))
    expect(narrow.length).toBeGreaterThan(50)
    expect(narrow).not.toContain('tavern')
    expect(row.flatMap((plot) => usesAt({}, plot, 1))).toEqual([])
  })
})

describe('a place with uses', () => {
  test('has a room for each word over a door, and without them says nothing about it', async () => {
    const { grown, problems, style } = await growScenery({ ...city, uses: 'mixed' })
    expect([...problems, ...style]).toEqual([])
    const uses = usesIn(grown)
    expect(uses.length).toBeGreaterThan(8)
    expect(new Set(uses).size).toBeGreaterThan(3)
    for (const { house } of grown!.houses) {
      const signs = words(house)
      expect(signs.length).toBe(house.floors[0]!.rooms.filter(({ use }) => use).length)
    }
    expect(usesIn((await growScenery(city)).grown)).toEqual([])
  })

  test('hears what somebody says for a house or a block', async () => {
    const memory = new SceneryMemory()
    const { grown: bare } = await growScenery({ ...city, uses: 'mixed' }, { memory })
    const id = bare!.houses.find(({ house }) => house.floors[0]!.rooms.some(({ use }) => use))!.id
    const block = id.replace(/-[a-z]\d+$/, '')
    const ground = async (changes: Scenery['changes']) => {
      const { grown, problems } = await growScenery({ ...city, uses: 'mixed', changes }, { memory })
      expect(problems).toEqual([])
      return grown!.houses.find((one) => one.id === id)!.house.floors[0]!.rooms.flatMap(({ use }) => use ?? [])
    }
    expect((await ground({ [id]: { use: ['bakery', 'home'] } }))[0]).toBe('bakery')
    expect(await ground({ [id]: { use: 'home' } })).toEqual([])
    expect(await ground({ [block]: { use: 'home' } })).toEqual([])
    expect((await ground({ [block]: { use: 'home' }, [id]: { use: 'gallery' } }))[0]).toBe('gallery')
  })

  test('tells what is no use, and which style has no fronts for one', async () => {
    const wrong = checkScenery({ ...city, uses: { cofe: 1 }, changes: { 'block-1-1-s1': { use: 'bank' } } })
    expect(checkScenery({ ...city, uses: { cafe: 1e308 } }).length).toBe(1)
    expect(wrong.map(({ message }) => message).join('\n')).toMatch(/cafe[^]*cafe/)
    const { problems } = await growHouse({ from: 'fachwerk', use: 'cafe', inside: false })
    expect(problems.map(({ message }) => message).join()).toContain('no fronts for that')
  })
})

const brownstones = new SceneryMemory()

/** With its rooms, but without furniture: that takes seconds. */
async function openHouse(more: Partial<StyledHouse>, wishes = {}): Promise<House> {
  const lines = { from: 'brownstone', seed: 2, options: { storeys: 'three' }, inside: false, ...more }
  const { house, problems } = await growHouse({ ...lines, wishes: undefined }, { memory: brownstones })
  expect(problems).toEqual([])
  return atOnce(withInside(house!, 'seed', wishes))
}

describe('inside', () => {
  test.each(USE_NAMES)('a %s has its room at the street, and the way up is not through it', async (use) => {
    const house = await openHouse({ use: [use, use, use] })
    expect(validateHouse(house)).toEqual([])
    const [ground, upper] = house.floors
    expect(ground!.rooms.find(({ id }) => id === use)).toMatchObject({ name: USES[use].name, ...USES[use].room, use })
    expect(upper!.rooms.map(({ id }) => id)).toEqual(expect.arrayContaining(['living', 'kitchen']))
    // From its door into the room behind it, and nowhere else.
    expect(route(ground!, use)).toEqual([use, USES[use].back.id])
    expect(route(ground!, 'hall')).toEqual(['hall'])
  })

  // As wide as one front and more, a narrow hall between them, and a yard with hardly any depth.
  test.each([
    [12, 18, ['cafe']],
    [12, 6.5, ['cafe', 'cafe']],
    [15, 12, ['tavern', 'bakery']],
    [21, 18, ['cafe', 'cafe', 'cafe']],
    [17, 18, ['cafe', 'home']],
  ] as const)('on %d x %d m with %p one gets to the last room upstairs', async (wide, deep, use) => {
    const house = await openHouse({ use: [...use], plot: { wide, deep } })
    const doors = house.floors[0]!.walls[0]!.openings.filter(({ type }) => type === 'door').map(({ id }) => id)
    for (const { rooms } of house.floors.slice(1))
      expect(doors.some((door) => !('why' in findWay(house, door, rooms.at(-1)!.id)))).toBe(true)
    // Each has room for what its sign says.
    const shops = house.floors[0]!.rooms.filter((room) => room.from && room.use === room.id.replace(/-\d+$/, ''))
    expect(shops.map((room) => room.use!)).toEqual(use.filter((one) => one !== 'home').slice(0, wide > 12 ? 3 : 1))
  })

  test('the kitchen of a cafe is not the one of those who live there', async () => {
    // With a number of bedrooms it is one home, and no house of flats with kitchens on both sides.
    const wishes = { kitchen: 'left', bedrooms: 2 } as const
    const house = await openHouse({ use: ['cafe', 'home'], plot: { wide: 14 }, wishes }, wishes)
    const kitchens = house.floors[0]!.rooms.filter(({ id }) => id === 'kitchen' || id === 'galley')
    expect(kitchens.map(({ id }) => id).toSorted()).toEqual(['galley', 'kitchen'])
    expect(unmet(house, wishes, false).map(({ key }) => key)).toEqual(['kitchen'])
  })

  test('homes in a list are homes, also where a style writes the word at the room', async () => {
    const { house: outer } = await growHouse({ from: 'brownstone', seed: 2, plot: { wide: 14 }, use: ['cafe', 'home'], inside: false }) // prettier-ignore
    const { rooms } = outer!.floors[0]!
    rooms.find(({ use }) => !use)!.use = 'home'
    const ids = atOnce(withInside(outer!, 'seed')).floors[0]!.rooms.map(({ id }) => id)
    expect(ids).toEqual(expect.arrayContaining(['cafe', 'hall', 'living']))
    const flat = await growHouse({
      from: 'brownstone',
      use: ['home', 'home', 'home'],
      options: { houses: 'flat' },
      inside: false,
    })
    expect(flat.house!.name).toBe('Row of brownstones')
  })

  test('only those one goes into are made', async () => {
    const scenery: Scenery = {
      style: 'adobe',
      village: { houses: 2 },
      trees: 0,
      outside: 'none',
      changes: { 'square-1': { use: 'cafe' }, 'square-2': { use: 'cafe' } },
    }
    const { grown } = await growScenery(scenery)
    expect(usesIn(grown)).toEqual(['cafe', 'cafe'])
    const id = 'square-1'
    const { grown: full } = await growInsides(scenery, grown!, { ids: [id], timeout: 60_000 })
    const inside = full.houses.find((one) => one.id === id)!.house
    expect(inside.floors[0]!.rooms.map((one) => one.id)).toContain('cafe')
    expect(full.houses.filter(({ house }) => house.objects.some((one) => one.id.startsWith('cafe.'))).length).toBe(1)
  })
})

const words = (house: House) =>
  house.objects.flatMap(({ parts = [] }) => parts.flatMap((part) => ('text' in part && part.text ? [part.text] : [])))

describe('fronts in other towns', () => {
  const fronts = Object.keys(SHIPPED).filter((name) => name !== 'brownstone' && SHIPPED[name]!.hears?.includes('use'))

  test.each(fronts)('%s has a street door for the trade, a way to the yard and a separate way up', async (from) => {
    const { wide, deep } = SHIPPED[from]!.room
    const options = from === 'downtown' ? { storeys: 4 } : from === 'warehouse' ? { storeys: 2 } : undefined
    const { house: outer, problems } = await growHouse({
      from,
      options,
      seed: 3,
      plot: { wide: wide[0], deep },
      use: 'tavern',
      inside: false,
    })
    expect(problems).toEqual([])
    expect([...new Set(words(outer!))]).toEqual([from === 'frontier' ? 'SALOON' : 'TAVERN'])
    const ground = outer!.floors[0]!
    const shop = ground.rooms.find((room) => room.use === 'tavern')!
    const [wideEnough, deepEnough] = USES.tavern.least
    if (from === 'toadstool') {
      const outline = clearOutline(ground, shop)
      const [w, s, e, n] = bounds(outline)
      for (const x of [-wideEnough, wideEnough])
        for (const y of [-deepEnough, deepEnough])
          expect(pointInPolygon([(w + e + x) / 2, (s + n + y) / 2], outline)).toBe(true)
    } else {
      const {
        rect: [w, s, e, n],
        depth: d,
      } = shellOf(ground, shop, () => false)!
      expect(e - w - d[0] - d[2]).toBeGreaterThanOrEqual(wideEnough)
      expect(n - s - d[1] - d[3]).toBeGreaterThanOrEqual(deepEnough)
    }
    const doors = ground.walls.flatMap((wall) =>
      wall.openings.flatMap((op) =>
        op.type === 'door' || op.type === 'glassdoor'
          ? [{ id: op.id, front: wall.to[0] > wall.from[0], shop: openingRooms(ground, wall, op).includes(shop) }]
          : [],
      ),
    )
    expect(doors.filter((door) => door.shop).map((door) => door.front)).toEqual([true, false])
    const inside = atOnce(withInside(outer!, 'town'))
    expect(validateHouse(inside)).toEqual([])
    expect(inside.floors[0]!.rooms.find((room) => room.id === 'tavern')).toMatchObject(USES.tavern.room)
    if (inside.floors.length === 1) {
      expect(ground.rooms).toHaveLength(1)
      return
    }
    const way = doors.find((door) => door.front && !door.shop)!
    const last = inside.floors.flatMap((floor) => floor.rooms.filter((room) => !room.open)).at(-1)!
    expect(findWay(inside, way.id, last.id)).not.toHaveProperty('why')
    expect(route(inside.floors[0]!, 'tavern')).not.toContain('hall')
  })

  test.each(['downtown', 'warehouse'])(
    '%s keeps the names in street order and leaves residential entrances unsigned',
    async (from) => {
      const memory = new SceneryMemory()
      const make = async (use: StyledHouse['use']) => {
        const { house, problems } = await growHouse({ from, use, seed: 5, inside: false }, { memory })
        expect(problems).toEqual([])
        return house!
      }
      for (const use of [['gallery', 'bakery', 'tavern'], ['home', 'florist', 'records'], ['home']] as const) {
        const house = await make([...use])
        const shops = use.filter((name) => name !== 'home')
        expect(house.floors[0]!.rooms.flatMap((room) => room.use ?? [])).toEqual(shops)
        expect(words(house)).toEqual(shops.map((name) => name.toUpperCase()))
      }
    },
  )

  test('a narrow machiya gives a tavern the whole house, and home overrides the shop option', async () => {
    const lines = { from: 'machiya', plot: { wide: 6.4 }, options: { houses: 'shop', storeys: 'two' }, inside: false }
    const { house } = await growHouse({ ...lines, use: 'tavern' })
    expect(house!.floors).toHaveLength(1)
    expect(words(house!)).toEqual(['TAVERN'])
    const { house: home } = await growHouse({ ...lines, use: 'home' })
    expect(home!.name).toBe('Machiya')
    expect(words(home!)).toEqual([])
    const { house: cafe } = await growHouse({ ...lines, use: 'cafe', seed: 3 })
    const inside = atOnce(withInside(cafe!, 'town'))
    expect(inside.floors).toHaveLength(2)
    expect(shutRooms(inside, 'front-door')).toEqual([])
  })

  test('two merchants can share a wide harbour plot', async () => {
    const { house, problems } = await growHouse({
      from: 'harbour',
      plot: { wide: 14.5 },
      use: ['cafe', 'bakery'],
      inside: false,
    })
    expect(problems).toEqual([])
    expect(words(house!)).toEqual(['CAFE', 'BAKERY'])
    const made = atOnce(withInside(house!, 'port'))
    expect(made.floors[0]!.rooms.filter(({ use }) => use).map((room) => room.from)).toEqual([
      'cafe',
      'backroom',
      'shop',
      'backroom',
    ])
    expect(made.objects.filter((one) => one.floor === 'f0' && one.type === 'windingstairs')).toHaveLength(2)
  })
})
