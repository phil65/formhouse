/** Homes nobody would move into, each a case that was there once, and a small part of `scripts/sweep.ts`. */
import { describe, expect, test } from 'bun:test'
import { type House, type P2 } from '../src/index'
import { openingRooms } from '../src/house/place'
import { SLEEPING } from '../src/scenery/homes/kinds'
import { growHouse, SceneryMemory, type StyledHouse, type Wishes } from '../src/scenery/index'
import { withInside } from '../src/scenery/insides/index'
import { atOnce } from '../src/steps'
import { closed, nameOf, shellHouse, wrongHomes, wrongInside } from './homes'

const memory = new SceneryMemory()
async function outer(from: string, seed: number, more: Partial<StyledHouse> = {}): Promise<House> {
  const { house, problems } = await growHouse({ from, seed, inside: false, ...more }, { memory })
  expect(problems).toEqual([])
  return house!
}
/** As `growHouse` does it. */
const inside = (house: House, seed: number, wishes?: Wishes) => atOnce(withInside(house, `${seed}|house-1`, wishes))
const wrong = (house: House) => [...wrongInside(house), ...wrongHomes(house)]
const count = (house: House, ...names: string[]) =>
  house.floors.flatMap(closed).filter((room) => names.includes(nameOf(room))).length

describe('homes', () => {
  test.each([
    ['downtown', 1, { plot: { wide: 14, deep: 18 }, options: { storeys: 4 } }],
    ['downtown', 1, { plot: { wide: 22, deep: 18 }, options: { storeys: 4 } }],
    ['harbour', 2, { plot: { wide: 11, deep: 17 } }],
    ['warehouse', 1, { plot: { wide: 24, deep: 18 } }],
    ['machiya', 3, { plot: { wide: 9, deep: 16 } }],
    // Deep stairs, and walls only between broad windows.
    ['warehouse', 8, { plot: { wide: 16, deep: 16 } }],
  ] as const)('of %s, seed %d, %j: nobody goes through the flat or the bedroom of others', async (from, seed, more) => {
    expect(wrong(inside(await outer(from, seed, more), seed))).toEqual([])
  }, 60_000) // prettier-ignore

  test.each([
    [1.8, 2.6],
    [2, 2],
    [2.5, 5],
    [4, 4],
    [40, 30],
  ])(
    'of %d x %d m are made as well',
    (wide, deep) => {
      const house = inside(shellHouse(wide, deep), 1)
      expect(house.floors[0]!.rooms.length).toBeGreaterThan(0)
      // A hall of a thousand square metres is reached, but no good home.
      expect(wide * deep > 1000 ? wrongInside(house) : wrong(house)).toEqual([])
    },
    30_000,
  )

  test('of a family have a bath that one gets to without going through the dressing room', () => {
    let dressing = 0
    for (let seed = 1; seed <= 12; seed++) {
      const house = inside(shellHouse(10, 8, 2, [2, 6.5]), seed)
      expect([seed, wrong(house)]).toEqual([seed, []])
      dressing += count(house, 'dressing')
    }
    // Nor through a bedroom that is the only one of its storey.
    for (const seed of [1, 4]) expect([seed, wrong(inside(shellHouse(4.5, 8, 3), seed))]).toEqual([seed, []])
    expect(dressing).toBeGreaterThan(0)
  }, 30_000)

  test('in a narrow house in a row have what one needs, also when the front door leads into a room for that', () => {
    const needed = ['living', 'kitchen', 'bath', 'bedroom']
    for (const deep of [7, 8]) {
      const house = atOnce(withInside(shellHouse(4, deep, 2), 'a'))
      expect([deep, needed.filter((kind) => !count(house, kind))]).toEqual([deep, []])
    }
    expect(count(atOnce(withInside(shellHouse(3.3, 7), 'a', { kitchen: 'left' })), 'kitchen')).toBe(1)
    const found: string[] = []
    for (const wide of [3.3, 4, 5])
      for (const deep of [7, 10])
        for (const storeys of [1, 2, 3])
          for (const seed of [1, 2])
            for (const text of wrong(inside(shellHouse(wide, deep, storeys), seed)))
              found.push(`${wide} x ${deep} m, ${storeys} storeys, seed ${seed}: ${text}`)
    expect(found).toEqual([])
  }, 60_000)

  test('of somebody with many wishes take no longer in one step than others', () => {
    const wishes: Wishes = { bedrooms: 12, baths: 6, rooms: ['dining', 'study', 'sitting', 'storeroom'] }
    const steps = withInside(shellHouse(15, 13), 'a', wishes)
    let longest = 0
    for (let isDone = false; !isDone;) {
      const before = process.cpuUsage()
      isDone = !!steps.next().done
      longest = Math.max(longest, process.cpuUsage(before).user / 1000)
    }
    expect(longest).toBeLessThan(1000)
  }, 60_000)

  test('under one roof share the wishes, with the names of the rooms', () => {
    const [left, right] = [shellHouse(9, 9), shellHouse(9, 9)]
    const [floor, other] = [left.floors[0]!, right.floors[0]!]
    const moved = ([x, y]: P2): P2 => [x + 12, y]
    for (const wall of other.walls) {
      floor.walls.push({
        ...{ ...wall, id: `other-${wall.id}`, from: moved(wall.from), to: moved(wall.to) },
        openings: wall.openings.map((one) => ({ ...one, id: `other-${one.id}` })),
      })
    }
    floor.rooms.push(...other.rooms.map((room) => ({ ...room, id: 'other', outline: room.outline.map(moved) })))
    const house = inside(left, 1, { bedrooms: 2, rooms: ['children', 'guestroom'] })
    expect([count(house, ...SLEEPING), count(house, 'children'), count(house, 'guestroom')]).toEqual([2, 1, 1])
    expect(count(house, 'kitchen')).toBe(2)
  })
})

test('the roof over a wing has a door, too', () => {
  const house = shellHouse(14, 7, 2)
  const [, upper] = house.floors
  const middle: P2[] = [[10, 0], [10, 7]] // prettier-ignore
  const [south, , north] = upper!.walls
  for (const wall of [south!, north!]) wall.openings = []
  upper!.walls.push({ id: 'between', from: middle[0]!, to: middle[1]!, thickness: 0.12, exterior: false, openings: [] })
  const room = upper!.rooms[0]!
  upper!.rooms = [
    { ...room, id: 'over', outline: [[0, 0], middle[0]!, middle[1]!, [0, 7]] },
    { ...room, id: 'beside', outline: [middle[0]!, [14, 0], [14, 7], middle[1]!] },
  ]
  house.roofs = [
    {
      id: 'roof',
      type: 'gable',
      rect: [0, 0, 14, 7],
      eaves: 3.6,
      pitch: 40,
      ridge: 'x',
      overhang: 0.3,
      surface: '#844',
      items: [],
    },
  ]
  const made = inside(house, 1)
  expect(made.objects.map(({ type }) => type)).toEqual(['windingstairs'])
  expect(made.floors[1]!.walls.flatMap(({ openings }) => openings.map(({ type }) => type))).toContain('door')
})

test('in houses of all kinds one gets into each room, and each home has what one needs', async () => {
  const found: string[] = []
  for (const [from, wide, more] of [
    ['timber', 11, {}],
    ['timber', 14.5, {}],
    ['coast', 13, {}],
    ['fachwerk', 12, {}],
    ['harbour', 13, {}],
    ['brownstone', 12, {}],
    ['brownstone', 21, {}],
    ['warehouse', 20, {}],
    ['downtown', 18, { options: { storeys: 4 } }],
  ] as const)
    for (const seed of [1, 2]) {
      const house = inside(await outer(from, seed, { plot: { wide }, ...more }), seed)
      found.push(...wrong(house).map((text) => `${from} ${wide} m, seed ${seed}: ${text}`))
    }
  expect(found).toEqual([])
}, 120_000)

describe('the sweep sees', () => {
  const flats = () => inside(shellHouse(15, 11, 3), 1)

  test('a flat without a kitchen beside one that has all', () => {
    const house = flats()
    expect(wrongHomes(house)).toEqual([])
    const [, floor] = house.floors
    const kitchens = floor!.rooms.filter((room) => nameOf(room) === 'kitchen')
    expect(kitchens.length).toBeGreaterThan(1)
    Object.assign(kitchens[0]!, { id: 'study-9' })
    expect(wrongHomes(house)).toEqual([expect.stringContaining('home without a kitchen')])
  }, 30_000)

  test('a room upstairs that has lost its door, also a small one', () => {
    const house = inside(shellHouse(8, 7, 2), 1)
    expect(wrong(house)).toEqual([])
    const [, floor] = house.floors
    const room = floor!.rooms.find((one) => nameOf(one) === 'bath')!
    for (const wall of floor!.walls)
      wall.openings = wall.openings.filter((one) => one.type === 'window' || !openingRooms(floor!, wall, one).includes(room)) // prettier-ignore
    expect(wrongInside(house)).toContain(`nobody gets to ${room.id} on ${floor!.id}`)
  }, 30_000)
})
