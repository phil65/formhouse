import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { House } from '../src/index'
import { clearArea } from '../src/house/plan'
import { shutRooms } from '../src/house/route'
import { frontDoor } from '../src/house/names'
import { judged } from '../src/scenery/homes/judge'
import { type Kind, kindOf, KINDS } from '../src/scenery/homes/kinds'
import { growHouse, SceneryMemory, type StyledHouse, type Wishes } from '../src/scenery/index'
import { withInside } from '../src/scenery/insides/index'
import { atOnce } from '../src/steps'
import { closed, nameOf, planOf } from './homes'

const memory = new SceneryMemory()
async function outer(from: string, seed: number, more: Partial<StyledHouse> = {}): Promise<House> {
  const { house, problems } = await growHouse({ from, seed, inside: false, ...more }, { memory })
  expect(problems).toEqual([])
  return house!
}
const inside = (house: House, seed: string, wishes?: Wishes) => atOnce(withInside(house, seed, wishes))
const count = (house: House, name: string) =>
  house.floors.flatMap(closed).filter((room) => nameOf(room) === name).length

describe('the kinds of rooms', () => {
  const all = Object.entries(KINDS) as [string, Kind][]
  test.each(all)('%s has sizes and ways that go together', (_, { least, usual, most, wide, long, by }) => {
    expect(least).toBeLessThan(usual)
    expect(usual).toBeLessThan(most)
    // As narrow as it may be it isn't too long yet.
    expect(least / wide / wide).toBeLessThanOrEqual(long)
    expect(Math.min(...Object.values(by))).toBe(0)
  })

  test('are about as large as those of the style that plans by itself', () => {
    const text = readFileSync(resolve(import.meta.dir, '../styles/suburb.style.ts'), 'utf8')
    const rows = [...text.matchAll(/^ {2}(\w+): \{ least: ([\d.]+), usual: ([\d.]+), wide: ([\d.]+)/gm)]
    expect(rows.length).toBeGreaterThan(10)
    for (const [, id, ...numbers] of rows) {
      const [least, usual, wide] = numbers.map(Number) as [number, number, number]
      const kind = KINDS[kindOf(id!)!]
      expect([id, least >= kind.least * 0.95, usual >= kind.least && usual <= kind.most]).toEqual([id, true, true])
      expect([id, wide >= kind.wide * 0.95]).toEqual([id, true])
    }
  })
})

describe('homes in the shell of a style', () => {
  test.each(['timber', 'adobe', 'coast', 'log', 'crooked'])(
    'of %s have what one needs, each its own way',
    async (from) => {
      const plans = new Set<string>()
      for (let seed = 1; seed <= 8; seed++) {
        const house = inside(await outer(from, seed), `${seed}`)
        plans.add(planOf(house))
        for (const kind of ['living', 'kitchen', 'bedroom', 'bath']) expect([seed, kind, count(house, kind) > 0]).toEqual([seed, kind, true]) // prettier-ignore
        for (const floor of house.floors)
          for (const room of closed(floor))
            if (nameOf(room) === 'bath') expect(clearArea(floor, room)).toBeLessThanOrEqual(KINDS.bath.most + 0.3)
        expect([seed, shutRooms(house, frontDoor(house)!)]).toEqual([seed, []])
        expect([seed, judged(house).why.filter((why) => why.includes('no door'))]).toEqual([seed, []])
      }
      expect(plans.size).toBeGreaterThanOrEqual(7)
    },
    60_000,
  )

  test('differ from household to household where the walls outside are the same', async () => {
    const shell = await outer('timber', 3)
    const plans = Array.from({ length: 8 }, (_, i) => planOf(inside(shell, `household ${i}`)))
    expect(new Set(plans).size).toBeGreaterThanOrEqual(4)
    expect(planOf(inside(shell, 'household 0'))).toBe(plans[0]!)
  }, 30_000)

  test('are flats in a tall house, unless somebody wishes for one home', async () => {
    const shell = await outer('brownstone', 1, { options: { storeys: 'three' }, plot: { wide: 13 } })
    const flats = inside(shell, 'flats')
    for (const floor of flats.floors) {
      const names = closed(floor).map(nameOf)
      expect(names).toEqual(expect.arrayContaining(['living', 'kitchen', 'bath', 'bedroom']))
    }
    const home = inside(shell, 'flats', { bedrooms: 4, baths: 2 })
    expect(['living', 'kitchen', 'bath'].map((kind) => count(home, kind))).toEqual([1, 1, 2])
  }, 30_000)

  test('get as many baths as somebody wishes for, and none of them is a hall', async () => {
    const house = inside(await outer('timber', 5), '5', { baths: 3 })
    expect(count(house, 'bath')).toBe(3)
    for (const floor of house.floors)
      for (const room of closed(floor))
        if (nameOf(room) === 'bath') expect(clearArea(floor, room)).toBeLessThan(KINDS.bath.most + 0.3)
  })
})

test('a suburb has other homes from seed to seed, all of them good', async () => {
  const plans = new Set<string>()
  for (let seed = 1; seed <= 12; seed++) {
    const house = await outer('suburb', seed)
    plans.add(planOf(house))
    expect([seed, judged(house).why.filter((why) => /no door|no window/.test(why))]).toEqual([seed, []])
  }
  expect(plans.size).toBeGreaterThanOrEqual(10)
}, 60_000)

test('the judge says what is wrong, the worst first', async () => {
  const house = inside(await outer('timber', 3), 'judged')
  const { cost } = judged(house)
  const [ground] = house.floors
  for (const wall of ground!.walls) wall.openings = wall.openings.filter(({ type }) => type === 'window')
  const worse = judged(house)
  expect(worse.cost).toBeGreaterThan(cost + 40)
  expect(worse.why[0]).toContain('has no door')
})
