import { describe, expect, test } from 'bun:test'
import { findWay } from '../src/house/route'
import type { House } from '../src/house/schema'
import { validateHouse } from '../src/house/validate'
import { route } from './uses-route'
import { checkScenery, growHouse, growInsides, growScenery, type Scenery, type StyledHouse } from '../src/scenery/index'
import type { StylePlot } from '../src/scenery/style'
import { withInside } from '../src/scenery/insides/index'
import { unmet } from '../src/scenery/insides/wishes'
import { atOnce } from '../src/steps'
import { USE_NAMES, USES, usesAt } from '../src/scenery/uses'

const city: Scenery = { style: 'brownstone', seed: 3, city: { avenues: 2, streets: 3, outskirts: 0 } }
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
      const signs = house.objects.flatMap(({ parts = [] }) =>
        parts.flatMap((part) => ('text' in part && part.text ? [part.text] : [])),
      )
      expect(signs.length).toBe(house.floors[0]!.rooms.filter(({ use }) => use).length)
    }
    expect(usesIn((await growScenery(city)).grown)).toEqual([])
  })

  test('hears what somebody says for a house or a block', async () => {
    const { grown: bare } = await growScenery({ ...city, uses: 'mixed' })
    const id = bare!.houses.find(({ house }) => house.floors[0]!.rooms.some(({ use }) => use))!.id
    const block = id.replace(/-[a-z]\d+$/, '')
    const ground = async (changes: Scenery['changes']) => {
      const { grown, problems } = await growScenery({ ...city, uses: 'mixed', changes })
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
    const { problems } = await growHouse({ from: 'adobe', use: 'cafe', inside: false })
    expect(problems.map(({ message }) => message).join()).toContain('no fronts for that')
  })
})

/** With its rooms, but without furniture: that takes seconds. */
async function openHouse(more: Partial<StyledHouse>, wishes = {}): Promise<House> {
  const lines = { from: 'brownstone', seed: 2, options: { storeys: 'three' }, inside: false, ...more }
  const { house, problems } = await growHouse({ ...lines, wishes: undefined })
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
    const wishes = { kitchen: 'left' } as const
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
    const scenery: Scenery = { ...city, options: { storeys: 'three' }, uses: { cafe: 1 } }
    const { grown } = await growScenery(scenery)
    const id = grown!.houses.find(({ house }) => house.floors[0]!.rooms.some(({ use }) => use))!.id
    const { grown: full } = await growInsides(scenery, grown!, { ids: [id], timeout: 60_000 })
    const inside = full.houses.find((one) => one.id === id)!.house
    expect(inside.floors[0]!.rooms.map((one) => one.id)).toContain('cafe')
    expect(full.houses.filter(({ house }) => house.objects.some((one) => one.id.startsWith('cafe.'))).length).toBe(1)
  })
})
