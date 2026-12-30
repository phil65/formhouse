import { expect, test } from 'bun:test'
import { openingRooms } from '../src/house/place'
import { shutRooms } from '../src/house/route'
import * as everything from '../src'
import { bounds, checkHouse, findWay, growPlan, type House, type PlanWishes } from '../src'
import * as scenery from '../src/scenery'
import { growPlans, type PlanChoice } from '../src/scenery/plans'
import { better, differ, elsewhere } from '../src/scenery/plans/choices'
import { type Choice, search, stressing, type Summed, total } from '../src/scenery/plans/search'
import { briefOf } from '../src/scenery/plans/wishes'

const couple: PlanWishes = { people: 2, area: 60 }
const withStudy: PlanWishes = { people: 4, area: 110, rooms: ['study'] }
const withDining: PlanWishes = { bedrooms: 3, baths: 2, area: 120, rooms: ['dining'] }
const family: PlanWishes = { people: 4, area: 130, storeys: 2, rooms: ['study'], kitchen: 'back' }

/** What `growPlan` asks of its one house. */
function passes({ house }: PlanChoice) {
  expect(checkHouse(house)).toEqual([])
  expect(shutRooms(house, 'front-door')).toEqual([])
  expect(findWay(house, 'front-door', house.floors.at(-1)!.rooms[1]!.id)).toHaveProperty('points')
  for (const floor of house.floors) {
    const lit = floor.walls.flatMap((wall) =>
      wall.openings.flatMap((o) => (o.type === 'window' ? openingRooms(floor, wall, o) : [])),
    )
    for (const room of floor.rooms) if (room.from && room.from !== 'bath') expect(lit, room.id).toContain(room)
  }
}

/** The living room has a window in the north wall of the house, where the garden is when the street is south. */
function livesAtGarden(house: House) {
  const floor = house.floors[0]!
  const north = bounds(floor.rooms.flatMap((r) => r.outline))[3]
  const living = floor.rooms.find((r) => r.id === 'living')!
  return floor.walls.some(
    (wall) =>
      wall.from[1] === north &&
      wall.to[1] === north &&
      wall.openings.some((o) => o.type === 'window' && openingRooms(floor, wall, o).includes(living)),
  )
}

test('the first plan is the house of growPlan with its problems, and the same call gives the same plans', () => {
  for (const wishes of [withDining, family]) {
    const { plans, problems } = growPlans(wishes)
    const one = growPlan(wishes)
    expect(problems).toEqual([])
    expect(plans[0]).toMatchObject({ best: 'overall', house: one.house!, problems: one.problems })
    expect(growPlans(wishes)).toEqual({ plans, problems })
  }
}, 30_000)

test('the package does not export the trial', () => {
  for (const entry of [everything, scenery]) expect(entry).not.toHaveProperty('growPlans')
})

test('a plan with more light has the living room at the garden, and pays for it in the costs of ways', () => {
  const { plans } = growPlans(withDining)
  expect(plans.map((p) => p.best)).toEqual(['overall', 'light'])
  const [first, light] = plans as [PlanChoice, PlanChoice]
  expect(first.sums.light - light.sums.light).toBeGreaterThanOrEqual(1)
  expect(light.sums.ways).toBeGreaterThan(first.sums.ways)
  expect(livesAtGarden(first.house)).toBe(false)
  expect(livesAtGarden(light.house)).toBe(true)
  plans.forEach(passes)
}, 30_000)

test('a plan with lower costs for ways is of another type and gives up sizes for it, which its problems say', () => {
  const { plans } = growPlans(withStudy)
  expect(plans.map((p) => p.best)).toEqual(['overall', 'ways'])
  const [first, ways] = plans as [PlanChoice, PlanChoice]
  expect(first.sums.ways - ways.sums.ways).toBeGreaterThanOrEqual(3)
  expect(ways.sums.sizes).toBeGreaterThan(first.sums.sizes)
  const passages = ({ house }: PlanChoice) =>
    house.floors[0]!.walls.flatMap((w) => w.openings).filter((o) => o.type === 'passage' && o.width > 2).length
  expect(passages(first)).toBe(0)
  expect(passages(ways)).toBeGreaterThan(0)
  expect(first.problems).toEqual([])
  expect(ways.problems.map((p) => p.severity)).toEqual(['warning'])
  plans.forEach(passes)
}, 30_000)

test('where no other plan is really better there is one, and wishes that can not be have none', () => {
  for (const wishes of [couple, family]) expect(growPlans(wishes).plans.map((p) => p.best)).toEqual(['overall'])
  const { plans, problems } = growPlans({ area: 30, bedrooms: 5 })
  expect(plans).toEqual([])
  expect(problems[0]).toMatchObject({ severity: 'error', path: ['area'] })
}, 30_000)

test('the search of growPlan keeps no sums, and one by the total gives its plans with them', () => {
  for (const wishes of [withDining, family]) {
    const brief = briefOf(wishes)
    const plain = search(brief)
    const summed = search(brief, total)
    expect(plain.flatMap((c) => [c, ...c.floors]).filter((one) => one.sums)).toEqual([])
    const bare: Choice[] = summed.map((c) => ({
      ...c,
      sums: undefined,
      floors: c.floors.map((f) => ({ ...f, sums: undefined })),
    }))
    expect(bare).toEqual(plain)
  }
})

test('the sums are the total, and stressing one of them changes only what a search goes by', () => {
  const brief = briefOf(withDining)
  const plain = search(brief, total)
  for (const { cost, sums } of plain) expect(sums.sizes + sums.light + sums.ways + sums.rest).toBeCloseTo(cost, 9)
  const [first] = plain as [Summed<Choice>]
  expect(stressing('light', 3)(first)).toBeCloseTo(first.cost + 2 * first.sums.light, 9)
  expect(search(brief, stressing('ways', 1)).map((c) => c.cost)).toEqual(plain.map((c) => c.cost))
})

test('the costs of a plan come back as the search added them up, not rounded', () => {
  const { plans } = growPlans(withStudy)
  const [first] = search(briefOf(withStudy), total) as [Summed<Choice>]
  expect(plans[0]).toMatchObject({ cost: first.cost, sums: first.sums })
  for (const { cost, sums } of plans) expect(sums.sizes + sums.light + sums.ways + sums.rest).toBeCloseTo(cost, 9)
}, 30_000)

test('plans differ by their type or by where a third of the rooms lie, not by a mirror or half a metre', () => {
  const [a] = search(briefOf(withDining)) as [Choice]
  const { width } = a.shell
  const [ground] = a.floors
  const rooms = ground!.layout.rooms
  const changed = (change: Partial<Choice['floors'][number]>, layout = {}): Choice => ({
    ...a,
    floors: [{ ...ground!, ...change, layout: { ...ground!.layout, ...layout } }],
  })
  expect(differ(a, a)).toBe(false)
  expect(differ(a, changed({}, { rooms: rooms.map(([x, y, u, v]) => [width - u, y, width - x, v]) }))).toBe(false)
  expect(differ(a, changed({}, { rooms: rooms.map(([x, y, u, v]) => [x + 0.5, y, u + 0.5, v]) }))).toBe(false)
  const [one, two, three, ...others] = ground!.order
  // Eight rooms: two that change places are not enough, three are.
  expect(differ(a, changed({ order: [two!, one!, three!, ...others] }))).toBe(false)
  expect(differ(a, changed({ order: [two!, three!, one!, ...others] }))).toBe(true)
  expect(differ(a, { ...a, shell: { ...a.shell, type: a.shell.type === 'open' ? 'hall' : 'open' } })).toBe(true)
})

test('a room on another storey of the other plan, or not in it, is elsewhere', () => {
  const [a] = search(briefOf(family)) as [Choice]
  const [ground, upper] = a.floors as [Choice['floors'][number], Choice['floors'][number]]
  const [down, ...others] = ground.order
  const [up, ...above] = upper.order
  const swapped: Choice = {
    ...a,
    floors: [
      { ...ground, order: [up!, ...others] },
      { ...upper, order: [down!, ...above] },
    ],
  }
  expect(elsewhere(a, a, false)).toBe(0)
  expect(elsewhere(a, swapped, false)).toBe(2)
  expect(
    elsewhere(a, { ...a, floors: [{ ...ground, order: [{ ...down!, id: 'guest' }, ...others] }, upper] }, false),
  ).toBe(1)
  expect(elsewhere(a, { ...a, floors: [ground] }, false)).toBe(upper.order.length)
  expect(differ(a, swapped)).toBe(false)
})

test('better is by enough to see, and for no more than three points elsewhere for each one gained', () => {
  const [a] = search(briefOf(withDining), total) as [Summed<Choice>]
  const other = (ways: number, sizes: number): Summed<Choice> => ({
    ...a,
    cost: a.cost + ways + sizes,
    sums: { ...a.sums, ways: a.sums.ways + ways, sizes: a.sums.sizes + sizes },
  })
  expect(better(other(-3, 0), a, 'ways')).toBe(true)
  expect(better(other(-2.5, 0), a, 'ways')).toBe(false)
  expect(better(other(-4, 11), a, 'ways')).toBe(true)
  expect(better(other(-4, 13), a, 'ways')).toBe(false)
  expect(better(other(-4, 0), a, 'light')).toBe(false)
})
