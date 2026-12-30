import { expect, test } from 'bun:test'
import { skills } from '../src/agent/guides'
import { createTools } from '../src/agent/tools'
import { roomArea } from '../src/house/place'
import { quantities } from '../src/house/quantities'
import type { House, Opening, Room } from '../src/house/schema'
import { shellHouse } from '../src/house/shell'
import { HouseStore } from '../src/house/store'
import { validateHouse } from '../src/house/validate'
import { testHouse } from './house'

const WINDOW: Opening = { id: 'window', type: 'window', at: 1.5, width: 1.2, height: 1.3, sill: 0.9 }
const sum = (areas: number[]) => areas.reduce((all, one) => all + one, 0)

test('a room of 4 x 3 m, 2.5 m high, with a door and a window', () => {
  // Its walls are 0.3 m thick: their middles are 4.3 and 3.3 m apart.
  const house = shellHouse('Hut', { size: [4.3, 3.3], height: 2.5, roof: { type: 'flat', overhang: 0.2 } })
  house.floors[0]!.walls[1]!.openings.push(WINDOW)
  expect(validateHouse(house)).toEqual([])
  const { rooms, openings, outside, pieces, ...all } = quantities(house)
  expect(all).toEqual({
    // 4 x 3
    floors: { parquet: 12 },
    // 2 x (4 + 3) x 2.5 = 35, less a door of 1 x 2.1 and a window of 1.2 x 1.3
    walls: { '#f3ecdf': 31.34 },
    ceiling: 12,
    sloped: 0,
    // 14 less the door
    skirting: 13,
  })
  // 2 x (4.6 + 3.6) from 0.15 above the ground up to the roof at 2.75, less the same; the roof 5 x 4
  expect(outside).toEqual({ walls: { plaster: 38.98 }, roofs: { rooftiles: 20 } })
  expect(openings).toEqual([
    { type: 'door', width: 1, height: 2.1, exterior: true, count: 1, ids: ['front-door'] },
    { type: 'window', width: 1.2, height: 1.3, exterior: true, count: 1, ids: ['window'] },
  ])
  expect(pieces).toEqual([])
  expect(rooms).toEqual([{ id: 'room-1', name: 'Room', storey: 'ground', ...all }])
})

/** Two storeys of 6 x 5 m between the middles of the walls; the upper one is under a gable roof of 45 degrees. */
function withAttic(): House {
  const roof = { type: 'gable', ridge: 'x', pitch: 45, overhang: 0.5 } as const
  const house = shellHouse('Attic', { size: [6, 5], height: 2.5, roof })
  const [ground] = house.floors
  const walls = ground!.walls.map((wall) => ({ ...wall, id: `u-${wall.id}`, openings: [] }))
  const room: Room = { ...ground!.rooms[0]!, id: 'attic', name: 'Attic', floor: 'planks' }
  house.floors.push({ id: 'upper', name: 'Upstairs', height: 2.4, walls, rooms: [room] })
  // The floor upstairs is at 2.9, so the upright walls are 0.8 m high inside.
  house.roofs[0]!.eaves = 3.4
  return house
}

test('an attic under a slope', () => {
  const house = withAttic()
  expect(validateHouse(house)).toEqual([])
  const { rooms, outside } = quantities(house)
  const [ground, attic] = rooms
  // Below there is a storey above it: 5.7 x 4.7 m, level.
  expect(ground).toMatchObject({ ceiling: 26.79, sloped: 0 })
  expect(attic).toMatchObject({
    floors: { planks: 26.79 },
    // The slope reaches the ceiling 1.6 m from the wall: 2 x 1.6 x 5.7 x 1.4142, and 1.5 x 5.7 level between them
    sloped: 25.8,
    ceiling: 34.35,
    // Two of 5.7 x 0.8, two of 4.7 x 2.4 less a triangle of 1.6 x 1.6 on both sides
    walls: { '#f3ecdf': 26.56 },
    skirting: 20.8,
  })
  // Two of 6.3 x 3.25, two gables of 5.3 x 3.25 + 5.3 x 2.65 / 2, less the door of 2.1; the roof 7.3 x 6.3 x 1.4142
  expect(outside).toEqual({ walls: { plaster: 87.35 }, roofs: { rooftiles: 65.04 } })

  house.roofs[0]!.items.push({ id: 'skylight', type: 'skylight', position: [3, 0.9], size: [0.8, 1] })
  const lit = quantities(house)
  expect(lit.rooms[1]).toMatchObject({ sloped: 25, ceiling: 33.55 })
  expect(lit.outside.roofs).toEqual({ rooftiles: 64.24 })
  expect(lit.openings.at(-1)).toMatchObject({ type: 'skylight', width: 0.8, height: 1, count: 1 })
})

test('both sides of a wall between two rooms', () => {
  const house = shellHouse('Two rooms', { size: [6, 4], height: 2.5, roof: 'flat' })
  const [floor] = house.floors
  const [west] = floor!.rooms
  // prettier-ignore
  const outlines: Room['outline'][] = [[[0, 0], [4, 0], [4, 4], [0, 4]], [[4, 0], [6, 0], [6, 4], [4, 4]]]
  floor!.rooms = [
    { ...west!, outline: outlines[0]! },
    { ...west!, id: 'bath', name: 'Bath', outline: outlines[1]!, floor: 'tiles', walls: 'tiles:#dde' },
  ]
  const door: Opening = { id: 'door', type: 'door', at: 2, width: 0.9, height: 2, sill: 0 }
  floor!.walls.push({ id: 'inner', from: [4, 0], to: [4, 4], thickness: 0.1, exterior: false, openings: [door] })
  const { floors, walls, rooms, openings } = quantities(house)
  // 3.8 x 3.7 and 1.8 x 3.7 m. The door between them is missing in both, the front door in the first.
  expect(floors).toEqual({ parquet: 14.06, tiles: 6.66 })
  expect(walls).toEqual({ '#f3ecdf': 37.5 - 2.1 - 1.8, 'tiles:#dde': 27.5 - 1.8 })
  expect(rooms.map(({ skirting }) => skirting)).toEqual([13.1, 10.1])
  expect(openings.map(({ type, exterior, count }) => [type, exterior, count])).toEqual([['door', true, 1], ['door', false, 1]]) // prettier-ignore

  // Without the wall the two are open to each other: nothing to paint there, and no board.
  floor!.walls.pop()
  const open = quantities(house)
  expect(open.floors).toEqual({ parquet: 14.25, tiles: 6.85 })
  expect(open.rooms.map(({ skirting }) => skirting)).toEqual([10.4, 7.4])
})

test('a furnished house with a garage', () => {
  const house = testHouse('en')
  const { rooms, outside, ...all } = quantities(house)
  const areas = house.floors.flatMap((floor) => floor.rooms.map((room) => roomArea(house, floor, room)))
  expect(sum(Object.values(all.floors))).toBeCloseTo(sum(areas), 1)
  expect(all.floors.parquet).toBe(46.06)
  expect(rooms.find(({ id }) => id === 'garage')).toMatchObject({ floors: { concrete: 18.24 }, sloped: 0 })
  // The wall between the house and the garage is outdoors only above the garage's roof.
  expect(outside.walls).toEqual({ 'plaster:#f3e6c8': 152.14, 'plaster:#e9dcc0': 28.67 })
  expect(all.pieces.find(({ type }) => type === 'chair')).toMatchObject({ count: 8 })
  expect(all.pieces.flatMap(({ ids }) => ids).length).toBe(house.objects.length)
})

test('an agent asks for it in a program', async () => {
  const [run] = createTools(new HouseStore({ original: testHouse('en') }))
  const example = skills()
    .find(({ name }) => name === 'quantities')!
    .body.split('Example')[1]!
  const [answer] = (await run!.handler({ code: example.slice(example.indexOf('\n')) })) as { text: string }[]
  expect(answer!.text).toMatch(/"parquet": ?46\.06/)
})
