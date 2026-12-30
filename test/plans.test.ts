import { expect, test } from 'bun:test'
import { createTools } from '../src/agent/tools'
import { skills } from '../src/agent/guides'
import { openingRooms } from '../src/house/place'
import { shutRooms } from '../src/house/route'
import {
  blankHouse,
  bounds,
  checkHouse,
  clearSize,
  fillProps,
  findWay,
  flightOf,
  growPlan,
  type House,
  HouseStore,
  roomArea,
} from '../src'
import { growPlan as planFromScenery, type PlanWishes } from '../src/scenery'
import { liesAt, SLEEPING } from '../src/scenery/insides/wishes'

const family: PlanWishes = {
  people: 4,
  area: 130,
  storeys: 2,
  rooms: ['study'],
  kitchen: 'back',
  street: 'north',
  garden: 'south',
}
const flat: PlanWishes = {
  type: 'flat',
  size: [9.6, 7.6],
  bedrooms: 2,
  street: 'east',
  sizes: { living: [18, 24] },
  near: [['kitchen', 'living']],
}

function quiet(wishes: PlanWishes): House {
  const { house, problems } = growPlan(wishes)
  expect(problems).toEqual([])
  expect(checkHouse(house)).toEqual([])
  expect(shutRooms(house!, 'front-door')).toEqual([])
  for (const floor of house!.floors) {
    const openings = floor.walls.flatMap((wall) =>
      wall.openings.map((o) => ({ opening: o, rooms: openingRooms(floor, wall, o) })),
    )
    if (floor === house!.floors[0])
      expect(openings.find(({ opening }) => opening.id === 'front-door')!.rooms.map((r) => r?.id)).toContain('hall')
    for (const room of floor.rooms) {
      if (!room.from) continue
      const own = openings.filter((o) => o.rooms.includes(room))
      if (room.from !== 'bath')
        expect(
          own.some(({ opening }) => opening.type === 'window'),
          room.id,
        ).toBe(true)
      if (SLEEPING.includes(room.from)) expect(own.filter(({ opening }) => opening.type !== 'window')).toHaveLength(1)
      const size = clearSize(floor, room)
      expect(Math.max(...size)).toBeLessThanOrEqual(2 * Math.min(...size) + 0.01)
    }
  }
  return house!
}

test('defaults give a bedroom, but explicit zero counts leave just the day rooms', () => {
  const home = quiet({})
  expect(home.floors[0]!.rooms.some((r) => r.from === 'bedroom')).toBe(true)
  const studio = quiet({ area: 26, bedrooms: 0, baths: 0 })
  expect(studio.floors[0]!.rooms.map((r) => r.id).sort()).toEqual(['hall', 'kitchen', 'living'])
})

test('a family house turned towards a northern street, with the kitchen to the garden', () => {
  const house = quiet(family)
  expect(planFromScenery(family).house).toEqual(house)
  expect(growPlan({ ...family, seed: 2 }).house!.floors).not.toEqual(house.floors)
  expect(house.floors).toHaveLength(2)
  const rooms = house.floors.flatMap((f) => f.rooms)
  expect(rooms.filter((r) => SLEEPING.includes(r.from ?? ''))).toHaveLength(3)
  expect(rooms.some((r) => r.from === 'study')).toBe(true)
  const ground = house.floors[0]!
  expect(
    liesAt(
      ground,
      ground.rooms.find((r) => r.id === 'kitchen')!,
      1,
    ),
  ).toBe(true)
  const stairs = house.objects[0]!
  expect(flightOf(stairs).length).toBeGreaterThan(3.8)
  let total = 0,
    hall = 0
  for (const floor of house.floors)
    for (const r of floor.rooms) {
      const area = roomArea(house, floor, r)
      total += area
      if (!r.from) hall += area
      expect(findWay(house, 'front-door', r.id), r.id).toHaveProperty('points')
    }
  expect(Math.abs(total - 130)).toBeLessThan(5)
  expect(hall / total).toBeLessThan(0.12)
})

test('fixed size, range and neighbours, with a stairwell outside the flat', () => {
  const h = quiet(flat)
  const floor = h.floors[0]!
  const living = floor.rooms.find((r) => r.id === 'living')!
  const area = roomArea(h, floor, living)
  expect(area).toBeGreaterThanOrEqual(18)
  expect(area).toBeLessThanOrEqual(24)
  expect(bounds(floor.rooms.flatMap((r) => (r.id === 'stairwell' ? [] : r.outline)))).toEqual([0, 0, 7.6, 9.6])
  expect(h.building?.storey).toBe(1)
  expect(h.roofs).toHaveLength(0)
  expect(
    floor.walls.some((w) =>
      w.openings.some(
        (o) =>
          openingRooms(floor, w, o)
            .map((r) => r?.id)
            .sort()
            .join() === 'kitchen,living',
      ),
    ),
  ).toBe(true)
})

test('a wing, a court, a corridor and a shotgun row all have ways in and light', () => {
  const wing = quiet({
    shape: 'L',
    type: 'open',
    area: 112,
    bedrooms: 2,
    rooms: ['study', 'dining'],
    baths: 1,
    street: 'west',
    garden: 'east',
  })
  expect(wing.roofs).toHaveLength(2)
  expect(wing.floors[0]!.walls.flatMap((w) => w.openings).some((o) => o.type === 'passage' && o.width > 2)).toBe(true)
  const court = quiet({
    shape: 'courtyard',
    area: 168,
    bedrooms: 3,
    rooms: ['study', 'dining', 'guestroom'],
    baths: 2,
    street: 'north',
  })
  expect(court.roofs).toHaveLength(4)
  expect(court.floors[0]!.walls.flatMap((w) => w.openings).some((o) => o.id === 'court-door')).toBe(true)
  const corridor = quiet({
    shape: 'long',
    type: 'corridor',
    area: 124,
    bedrooms: 3,
    rooms: ['study', 'dining'],
    baths: 2,
  })
  const hall = corridor.floors[0]!.rooms[0]!
  expect(bounds(hall.outline)[3]).toBeGreaterThan(8)
  const row = quiet({ type: 'shotgun', area: 73, bedrooms: 1, rooms: ['dining'] })
  const [, , width, depth] = bounds(row.floors[0]!.rooms.flatMap((r) => r.outline))
  expect(depth).toBeGreaterThan(2 * width)
})

test('the room programs furnish a plan and the upstairs rooms are still reached', async () => {
  const house = growPlan(family).house!
  const { house: filled, of, problems } = await fillProps(house, {})
  expect(problems).toEqual([])
  expect(checkHouse(house, { props: of })).toEqual([])
  expect(filled.objects.some((o) => o.id === 'kitchen.fridge')).toBe(true)
  expect(shutRooms(filled, 'front-door')).toEqual([])
  expect(findWay(filled, 'front-door', 'bedroom.bed')).toHaveProperty('points')
}, 15000)

test('bad input, conflicting wishes and an impossible area are explained at their fields', () => {
  for (const [w, key] of [
    [{ rooms: ['guestroom'], bedrooms: 0 }, 'bedrooms'],
    [{ type: 'flat', storeys: 2 }, 'storeys'],
    [{ area: 30, bedrooms: 5 }, 'area'],
    [{ size: [9, 7], area: 60 }, 'size'],
    [{ sizes: { living: [24, 18] } }, 'sizes'],
    [{ near: [['study', 'library']] }, 'near'],
    [{ seed: -1 }, 'seed'],
    [{ foo: true }, 'foo'],
  ] as [PlanWishes, string][]) {
    const { house, problems } = growPlan(w)
    expect(house).toBeUndefined()
    expect(problems[0]).toMatchObject({ severity: 'error', path: [key] })
  }
  const result = growPlan({ ...flat, away: [['living', 'kitchen']] })
  expect(result.house).toBeDefined()
  expect(result.problems.some((p) => p.severity === 'warning' && (p.field === 'near' || p.field === 'away'))).toBe(true)
})

test('rooms that are to be side by side come to one storey, and a pair that can not says why', () => {
  const big: PlanWishes = { storeys: 2, bedrooms: 3, baths: 2, rooms: ['dining', 'study', 'storeroom'] }
  const storey = (wishes: PlanWishes, id: string) =>
    growPlan(wishes).house!.floors.findIndex((f) => f.rooms.some((r) => r.id === id))
  // By themselves the second bath is downstairs and the bedroom is not.
  expect(storey(big, 'bath-2')).toBe(0)
  const near: PlanWishes = { ...big, near: [['bedroom', 'bath-2']] }
  expect(storey(near, 'bath-2')).toBe(storey(near, 'bedroom'))
  expect(growPlan(near).problems.filter((p) => p.field === 'near')).toEqual([])
  const all = ['bedroom', 'children', 'children-2', 'bath', 'bath-2'].map((id): [string, string] => ['kitchen', id])
  const { house, problems } = growPlan({ ...big, near: all })
  expect(house).toBeDefined()
  expect(problems.some((p) => p.field === 'near' && p.message.includes('on two storeys'))).toBe(true)
}, 30_000)

test('the rooms guide starts a new house in one undoable program, a refusal changes nothing', async () => {
  const original = blankHouse('Home', { floor: 'Ground', room: 'Room' })
  const store = new HouseStore({ original })
  const [tool] = createTools(store)
  const run = (code: string) => tool!.handler({ label: 'New plan', code })
  const guide = skills().find((one) => one.name === 'rooms')!.body
  const call = guide.match(/growPlan\(\{.*?\}\)/)![0]
  await run(`const rooms=${call}; set("study",{name:"Office"}); return rooms`)
  const house = store.house
  expect(house.floors.flatMap((f) => f.rooms).some((r) => r.name === 'Office')).toBe(true)
  expect(house.name).toBe('Home')
  await expect(run('growPlan({area:8})')).rejects.toThrow('growPlan: area')
  expect(store.house).toBe(house)
  store.undo()
  expect(store.house).toEqual(original)
})

test('a three-storey L plan reaches every room from the front door', () => {
  const { house } = growPlan({
    bedrooms: 5,
    baths: 3,
    storeys: 3,
    shape: 'L',
    rooms: ['dining', 'study', 'sitting', 'guestroom', 'storeroom'],
    seed: 1,
  })
  expect(house).toBeDefined()
  expect(shutRooms(house!, 'front-door')).toEqual([])
  expect(findWay(house!, 'front-door', house!.floors.at(-1)!.rooms[1]!.id)).toHaveProperty('points')
})
