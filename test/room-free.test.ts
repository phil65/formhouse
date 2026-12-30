import { expect, test } from 'bun:test'
import {
  emptySpot,
  type FilledHouse,
  fillProps,
  freeFloor,
  growPlan,
  type House,
  type HouseObject,
  objectSize,
  type P2,
  roomArea,
  roomThrough,
  roomWindows,
} from '../src/index'
import { shellHouse } from '../src/house/shell'
import { bedroomHouse } from './bedroom'
import example from './house.json'

const bed = { id: 'b', type: 'bed', floor: 'ground', position: [1.3, 1.3] as P2, rotation: 0 }
const [width, depth] = objectSize(bed)
/** 2.4 m from wall to wall. */
const FLOOR = 2.4 * 2.4
const FILL = 'measure the filled house, (await fillProps(house, files)).house'

/** 6 x 5 m between the middles of its walls without openings: 5.7 x 4.7 m inside. */
function shell(): House {
  const house = shellHouse('Shell', { size: [6, 5], height: 2.5, roof: { type: 'flat', overhang: 0 } })
  for (const wall of house.floors[0]!.walls) wall.openings = []
  return house
}
const both = (house: FilledHouse, room: string) => [freeFloor(house, room), emptySpot(house, room)]

test('the main entry has all room measures', async () => {
  const main: object = await import('../src/index')
  expect(Object.keys(main)).toContain('freeFloor')
  expect(Object.keys(main)).toContain('emptySpot')
  expect(Object.keys(main)).toContain('roomThrough')
  expect(Object.keys(main)).toContain('roomWindows')
})

test('what code can say of a room: how much of the floor is free, and how wide the emptiest spot is', async () => {
  const { house: empty } = await fillProps(bedroomHouse(), {})
  expect(freeFloor(empty, 'bed')).toBe(1)
  // Looked for at points 10 cm apart: none is in the very middle.
  expect(emptySpot(empty, 'bed')).toBe(2.3)
  const rug = { id: 'r', type: 'rug', floor: 'ground', position: [1.3, 1.3] as P2, rotation: 0 }
  const withBed = { ...empty, objects: [bed, rug] }
  expect(freeFloor(withBed, 'bed')).toBeCloseTo(1 - (width * depth) / FLOOR, 2)
  expect(emptySpot(withBed, 'bed')).toBeLessThan(1)
  expect(freeFloor({ ...empty, objects: [rug] }, 'bed')).toBe(1)
  // Two in one spot take the floor once.
  expect(freeFloor({ ...empty, objects: [bed, { ...bed, id: 'b2' }] }, 'bed')).toBe(freeFloor(withBed, 'bed'))
  expect(() => freeFloor(empty, 'bath')).toThrow('the house has no room "bath": there are "bed"')
})

test('a thing takes room where it is, not where its middle is', async () => {
  const { house: empty } = await fillProps(bedroomHouse(), {})
  // Its middle is 20 cm outside the room, in the door: 75 cm of its length are on the floor.
  const inDoor = { ...empty, objects: [{ ...bed, position: [1.3, -0.2] as P2 }] }
  expect(freeFloor(inDoor, 'bed')).toBeCloseTo(1 - (width * (depth / 2 - 0.3)) / FLOOR, 2)
  // From its end to the wall in the north are 1.65 m: looked for at points 10 cm apart, it is rather too little.
  expect(emptySpot(inDoor, 'bed')).toBe(1.6)
  // With its middle on the outline of the room it is the same thing 20 cm further in.
  const onEdge = { ...empty, objects: [{ ...bed, position: [1.3, 0] as P2 }] }
  expect(freeFloor(onEdge, 'bed')).toBeCloseTo(1 - (width * (depth / 2 - 0.1)) / FLOOR, 2)
  // What stands behind the wall takes nothing, however near: no spot in the room is nearer to it than to the wall.
  const outside = { ...empty, objects: [{ ...bed, position: [1.3, -0.1 - depth / 2] as P2 }, { ...bed, id: 'far', position: [9, 9] as P2 }] } // prettier-ignore
  expect(both(outside, 'bed')).toEqual([1, 2.3])
  // Nor what stands on another storey.
  expect(freeFloor({ ...empty, objects: [{ ...bed, floor: 'upper' }] }, 'bed')).toBe(1)
})

test('where stairs come up there is no floor: nothing is free there, and no circle lies over it', async () => {
  const house = shell()
  const [ground] = house.floors
  const walls = ground!.walls.map((wall) => ({ ...wall, id: `u-${wall.id}` }))
  house.floors.push({ ...ground!, id: 'upper', walls, rooms: [{ ...ground!.rooms[0]!, id: 'landing' }] })
  // Two that lie over each other: an opening of 1.5 x 3 m from x = 1.5 to 3, in a room that begins at 0.15.
  house.objects = [2, 2.5].map((x) => ({ id: `stairs-${x}`, type: 'stairs', position: [x, 2.5], rotation: 0, size: [1, 3, 2.75], floor: 'ground' })) // prettier-ignore
  const { house: full } = await fillProps(house, {})
  const [, upper] = full.floors
  const floor = roomArea(full, upper!, upper!.rooms[0]!)
  expect(floor).toBeCloseTo(26.79 - 4.5, 6)
  // East of the opening are 2.85 m to the wall; without it the room is 4.7 m wide.
  expect(both(full, 'landing')).toEqual([1, 2.8])
  const upstairs = { ...bed, floor: 'upper', position: [4.5, 2.5] as P2 }
  const withBed = { ...full, objects: [...full.objects, upstairs] }
  // A share of the floor that `roomArea` and the quantities have, not of the outline.
  expect(freeFloor(withBed, 'landing')).toBe(Math.round((1 - (width * depth) / floor) * 100) / 100)
  expect(freeFloor(withBed, 'landing')).not.toBe(Math.round((1 - (width * depth) / 26.79) * 100) / 100)
  // Over the opening there is no floor to take: only the 5 cm of it on each side.
  const over = { ...full, objects: [...full.objects, { ...upstairs, position: [2.25, 2.5] as P2 }] }
  expect((1 - freeFloor(over, 'landing')) * floor).toBeCloseTo(0.1 * depth, 1)
  const chair = { ...upstairs, type: 'armchair', position: [2.25, 2.5] as P2 }
  expect(both({ ...full, objects: [...full.objects, chair] }, 'landing')).toEqual([1, 2.8])
  // Below, the stairs are things as any other.
  expect(freeFloor(full, ground!.rooms[0]!.id)).toBe(Math.round((1 - 4.5 / 26.79) * 100) / 100)
})

test('a wall that stands in the room is no floor, and no circle goes through it', async () => {
  const open = shell()
  const [floor] = open.floors
  const { id } = floor!.rooms[0]!
  const empty = (await fillProps(open, {})).house
  // The walls around it are outside of what is measured: with them it is as large as without.
  expect(both(empty, id)).toEqual([1, 4.7])
  // 1.85 m into the room from the wall in the north, 0.2 m thick. The widest circle is in a corner in the south, at
  // two walls and the end of this one: (2.75 - r)² + (2.85 - r)² = r², so 3.28 m across.
  floor!.walls.push({ id: 'inner', from: [3, 5], to: [3, 3], thickness: 0.2, exterior: false, openings: [] })
  const parted = (await fillProps(open, {})).house
  expect(both(parted, id)).toEqual([1, 3.3])
  // A bed across it, 1.9 m of its length in the room: the wall under it is neither floor nor taken.
  const across = { ...parted, objects: [{ ...bed, position: [3, 4] as P2 }] }
  const [all, wall] = [5.7 * 4.7, 0.2 * 1.85]
  expect(freeFloor(across, id)).toBe(Math.round((1 - (width * 1.9 - wall) / (all - wall)) * 100) / 100)
  expect(freeFloor(across, id)).not.toBe(Math.round((1 - (width * 1.9) / all) * 100) / 100)
  // From wall to wall it makes two halves of 2.75 m.
  floor!.walls.at(-1)!.to = [3, 0]
  expect(both((await fillProps(open, {})).house, id)).toEqual([1, 2.7])
})

test('what hangs takes no floor: a lamp at the ceiling, a picture, a shelf on the wall', async () => {
  const { house: empty } = await fillProps(bedroomHouse(), {})
  const hung = (type: string, more: Partial<HouseObject> = {}): HouseObject => ({ ...bed, id: type, type, ...more })
  const lamp = hung('pendant')
  expect(both({ ...empty, objects: [lamp] }, 'bed')).toEqual([1, 2.3])
  // As low as a table, it still hangs.
  expect(both({ ...empty, objects: [{ ...lamp, lift: 1.2 }] }, 'bed')).toEqual([1, 2.3])
  const atWall = { position: [1.3, 2.38] as P2, rotation: 0 }
  for (const type of ['picture', 'mirror', 'wallshelf', 'clock'])
    expect([type, ...both({ ...empty, objects: [hung(type, atWall)] }, 'bed')]).toEqual([type, 1, 2.3])
  // Down at the floor a shelf stands there as any other thing.
  const low = { ...empty, objects: [hung('wallshelf', { ...atWall, lift: 0.1 })] }
  expect(freeFloor(low, 'bed')).toBeCloseTo(1 - (0.9 * 0.24) / FLOOR, 2)
  // What stands on something is not on the floor: a plant on a board at 75 cm, and the same one down there.
  const plant = hung('plant')
  expect(both({ ...empty, objects: [{ ...plant, lift: 0.75 }] }, 'bed')).toEqual([1, 2.3])
  expect(freeFloor({ ...empty, objects: [plant] }, 'bed')).toBeCloseTo(1 - (0.5 * 0.5) / FLOOR, 2)
})

test('a house that is not filled is refused with what to measure instead: an empty room would be the best', async () => {
  const written = bedroomHouse(1)
  for (const of of [freeFloor, emptySpot]) {
    // @ts-expect-error a written house
    const measured = () => of(written, 'bed')
    expect(measured).toThrow(RangeError)
    expect(measured).toThrow(
      `room "bed" furnishes itself from "bedroom", and its things are not in this house: ${FILL}`,
    )
  }
  const { house: full } = await fillProps(bedroomHouse(5), {})
  expect(freeFloor(full, 'bed')).toBeLessThan(0.5)
  // A copy of the filled one, as a worker sends it, has all it needs.
  expect(both(structuredClone(full), 'bed')).toEqual(both(full, 'bed'))

  // A piece from a file has no size before it is filled in, nor where its file gave nothing.
  const chair = { id: 'c', type: 'custom', from: 'armchair', floor: 'ground', position: [1.3, 1.3] as P2, rotation: 0 }
  const unsized = `object "c" is from "armchair" and has no parts, so nobody knows its size: ${FILL}`
  expect(() => freeFloor({ ...bedroomHouse(), objects: [chair] } as FilledHouse, 'bed')).toThrow(unsized)
  const withChair = await fillProps({ ...bedroomHouse(), objects: [chair] }, {})
  expect(freeFloor(withChair.house, 'bed')).toBeLessThan(0.95)
  const missing = await fillProps({ ...bedroomHouse(), objects: [{ ...chair, from: 'none.prop.ts' }] }, {})
  expect(missing.problems.map(({ message }) => message)).toEqual(['object "c": the file "none.prop.ts" is missing'])
  expect(() => emptySpot(missing.house, 'bed')).toThrow('If this is the filled one, its problems say what is wrong')
  // One that stands elsewhere is no matter of this room.
  const away = { ...chair, position: [9, 9] as P2 }
  expect(freeFloor({ ...bedroomHouse(), objects: [away] } as FilledHouse, 'bed')).toBe(1)
})

test('a room whose file failed is no empty room: it is refused, and so is a copy of it', async () => {
  const house = bedroomHouse(1)
  Object.assign(house.floors[0]!.rooms[0]!, { from: 'living.room.ts' })
  const { house: full, problems } = await fillProps(house, {})
  expect(problems.map(({ message }) => message)).toEqual(['room "bed": the file "living.room.ts" is missing'])
  for (const of of [freeFloor, emptySpot]) {
    const failed = () => of(full, 'bed')
    expect(failed).toThrow(RangeError)
    expect(failed).toThrow(
      'room "bed": the file "living.room.ts" is missing, so nothing is in it. That is no empty room to measure: the problems that fillProps gave with this house say what is wrong',
    )
    // The copy no longer knows what went wrong, only that nothing is there.
    const copied = () => of(structuredClone(full), 'bed')
    expect(copied).toThrow(RangeError)
    expect(copied).toThrow(`room "bed" furnishes itself from "living.room.ts", and its things are not in this house`)
  }
  // A file that runs and finds no room for its thing has an empty room: that is what it made.
  const files = { 'bare.room.ts': `export default () => ({ things: [thing('a', { from: 'sofa', place: [] })] })` }
  Object.assign(house.floors[0]!.rooms[0]!, { from: 'bare.room.ts' })
  const bare = await fillProps(house, files)
  expect(bare.problems.map(({ severity, message }) => [severity, message])).toEqual([['warning', 'room "bed": there was no room for a']]) // prettier-ignore
  expect(both(bare.house, 'bed')).toEqual([1, 2.3])
  // Only its copy is like a house nobody filled.
  expect(() => freeFloor(structuredClone(bare.house), 'bed')).toThrow('If this is a copy of the filled one')
})

test('a number is no judgement: of eight seeds of a small bedroom those without a bed have the most free floor', async () => {
  const rooms: { hasBed: boolean; free: number }[] = []
  for (let seed = 1; seed <= 8; seed++) {
    const { house } = await fillProps(bedroomHouse(seed), {})
    rooms.push({ hasBed: house.objects.some(({ id }) => id === 'bed.bed'), free: freeFloor(house, 'bed') })
  }
  const free = (hasBed: boolean) => rooms.filter((room) => room.hasBed === hasBed).map((room) => room.free)
  expect(free(true).length).toBeGreaterThan(0)
  expect(free(false).length).toBeGreaterThan(0)
  expect(Math.min(...free(false))).toBeGreaterThan(Math.max(...free(true)))
}, 60_000)

test('roomThrough and roomWindows work on any house, not only growPlan', () => {
  const house = example as unknown as House
  // On ground floor hall is rooms[1], on upper floor landing is rooms[2].
  expect(roomThrough(house, 'hall')).toEqual([])
  expect(roomThrough(house, 'living')).toEqual([])
  expect(roomThrough(house, 'landing')).toEqual([])
  expect(roomThrough(house, 'bedroom')).toEqual([])
  expect(roomWindows(house, 'living')).toContain('west')
  expect(roomWindows(house, 'hall')).toEqual([])
  expect(() => roomThrough(house, 'attic')).toThrow('the house has no room "attic"')
  expect(() => roomWindows(house, 'attic')).toThrow('the house has no room "attic"')

  const flat = growPlan({ bedrooms: 2, type: 'flat', seed: 1 }).house!
  expect(roomThrough(flat, 'hall')).toEqual([])
  expect(roomWindows(flat, 'living').length).toBeGreaterThan(0)
})

test('roomThrough follows open borders, distinguishes unreachable rooms, and roomWindows skips open balconies', () => {
  const house = shellHouse('Open', { size: [10, 6], height: 2.5, roof: { type: 'flat', overhang: 0 } })
  const [floor] = house.floors
  // Hall (west 0..3) open to living (middle 3..7, no wall between them), bedroom (east 7..10) behind a wall with a door,
  // plus a sealed closet (no door) and an open balcony outside the south wall with a glassdoor from living.
  floor!.rooms = [
    {
      id: 'hall',
      name: 'Hall',
      outline: [
        [0, 0],
        [3, 0],
        [3, 6],
        [0, 6],
      ],
      floor: 'tiles',
      walls: '#fff',
    },
    {
      id: 'living',
      name: 'Living',
      outline: [
        [3, 0],
        [7, 0],
        [7, 6],
        [3, 6],
      ],
      floor: 'parquet',
      walls: '#fff',
    },
    {
      id: 'bed',
      name: 'Bed',
      outline: [
        [7, 0],
        [10, 0],
        [10, 3],
        [7, 3],
      ],
      floor: 'parquet',
      walls: '#fff',
    },
    {
      id: 'sealed',
      name: 'Sealed',
      outline: [
        [7, 3],
        [10, 3],
        [10, 6],
        [7, 6],
      ],
      floor: 'parquet',
      walls: '#fff',
    },
    {
      id: 'balcony',
      name: 'Balcony',
      open: true,
      outline: [
        [3, -2],
        [7, -2],
        [7, 0],
        [3, 0],
      ],
      floor: 'stone',
      walls: '#fff',
    },
  ]
  // Put front-door into hall and a glassdoor between living and balcony on the south exterior wall.
  const south = floor!.walls.find((w) => w.id === 'g-south')!
  south.openings = [
    { id: 'front-door', type: 'door', at: 1.5, width: 1, height: 2.1, sill: 0 },
    { id: 'patio', type: 'glassdoor', at: 5, width: 1.6, height: 2.1, sill: 0 },
  ]
  floor!.walls.push(
    {
      id: 'w-bed',
      from: [7, 0],
      to: [7, 6],
      thickness: 0.12,
      exterior: false,
      openings: [{ id: 'd-bed', type: 'door', at: 1.5, width: 0.9, height: 2.1, sill: 0 }],
    },
    { id: 'w-seal', from: [7, 3], to: [10, 3], thickness: 0.12, exterior: false, openings: [] },
  )
  // Hall -> open border -> living -> door -> bed: bed is behind living, not direct.
  expect(roomThrough(house, 'hall')).toEqual([])
  expect(roomThrough(house, 'living')).toEqual([])
  expect(roomThrough(house, 'bed')).toEqual(['living'])
  // Sealed room is unreachable (undefined, distinct from []).
  expect(roomThrough(house, 'sealed')).toBeUndefined()
  // Glassdoor counts as a south window for living, NOT for the open balcony outside it.
  expect(roomWindows(house, 'living')).toEqual(['south'])
  expect(roomWindows(house, 'balcony')).toEqual([])
})

test('upstairs balcony door does not override stairs as the floor entry', () => {
  const house = shellHouse('Two', { size: [10, 6], height: 2.5, roof: { type: 'flat', overhang: 0 } })
  const [ground] = house.floors
  const upperWalls = ground!.walls.map((w) => ({ ...w, id: `u-${w.id}`, openings: [] as typeof w.openings }))
  // Put an exterior balcony door (type: 'door') on the bedroom upstairs.
  upperWalls.find((w) => w.id === 'u-g-south')!.openings = [
    { id: 'balcony-door', type: 'door', at: 7.5, width: 0.9, height: 2.1, sill: 0 },
  ]
  upperWalls.push(
    {
      id: 'u-w1',
      from: [5, 0],
      to: [5, 6],
      thickness: 0.12,
      exterior: false,
      openings: [{ id: 'u-d1', type: 'door', at: 1.5, width: 0.9, height: 2.1, sill: 0 }],
    },
    {
      id: 'u-w2',
      from: [5, 3],
      to: [10, 3],
      thickness: 0.12,
      exterior: false,
      openings: [{ id: 'u-d2', type: 'door', at: 2.5, width: 0.9, height: 2.1, sill: 0 }],
    },
  )
  house.floors.push({
    id: 'upper',
    name: 'Upper',
    height: 2.5,
    walls: upperWalls,
    rooms: [
      {
        id: 'landing',
        name: 'Landing',
        outline: [
          [0, 0],
          [5, 0],
          [5, 6],
          [0, 6],
        ],
        floor: 'parquet',
        walls: '#fff',
      },
      {
        id: 'bed',
        name: 'Bed',
        outline: [
          [5, 0],
          [10, 0],
          [10, 3],
          [5, 3],
        ],
        floor: 'parquet',
        walls: '#fff',
      },
      {
        id: 'ensuite',
        name: 'Ensuite',
        outline: [
          [5, 3],
          [10, 3],
          [10, 6],
          [5, 6],
        ],
        floor: 'tiles',
        walls: '#fff',
      },
    ],
  })
  // Stairs lead from ground floor up into landing (x = 2.5).
  house.objects.push({
    id: 'stairs',
    type: 'stairs',
    floor: ground!.id,
    position: [2.5, 3],
    rotation: 0,
    size: [1, 3, 2.75],
  })
  // Landing is the entry (from stairs), NOT bed (which has the balcony door).
  expect(roomThrough(house, 'landing')).toEqual([])
  expect(roomThrough(house, 'bed')).toEqual([])
  expect(roomThrough(house, 'ensuite')).toEqual(['bed'])
})
