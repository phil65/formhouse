import { expect, test } from 'bun:test'
import example from './house.json'
import { blankHouse } from '../src/house/blank'
import { validateHouse } from '../src/house/validate'
import { clearArea, pointInPolygon } from '../src/house/plan'
import { type Place, type Placeable, normalRotation, placementWarnings, resolvePlace } from '../src/house/place'
import type { House, HouseObject } from '../src/house/schema'

const house = example as unknown as House
/** Without furniture, so that places don't depend on it. */
const empty: House = { ...house, objects: [] }

const at = (type: string, place: Place, h = empty, more: Partial<HouseObject> = {}) =>
  resolvePlace(h, { id: 'new', type, ...more } as Placeable, place)
/** Warnings for one object added to a house. */
const warn = (object: Partial<HouseObject>, h = empty) =>
  placementWarnings({ ...h, objects: [...h.objects, { id: 'new', rotation: 0, ...object } as HouseObject] }, ['new'])

test('the example house has no placement warnings', () => {
  expect(
    placementWarnings(
      house,
      house.objects.map((o) => o.id),
    ),
  ).toEqual([])
})

test('against a wall: back to its inner face, front into the room', () => {
  // Outer wall 0.3 thick, inner wall 0.12, sofa 0.95 deep, 0.02 gap.
  expect(at('dresser', { room: 'living', against: 'west', along: 0 })).toMatchObject({
    floor: 'ground',
    position: [0.4, 0.75],
    rotation: 90,
  })
  expect(at('sofa', { room: 'living', against: 'east', along: 1 })).toMatchObject({
    position: [4.45, 6.8],
    rotation: 270,
  })
  expect(at('sofa', { room: 'living', against: 'north', along: 0.5 })).toMatchObject({
    position: [2.55, 7.36],
    rotation: 0,
  })
  expect(at('sofa', { room: 'living', against: 'south', along: 0 })).toMatchObject({
    position: [1.2, 0.65],
    rotation: 180,
  })
})

test('without `along` it stays clear of doors and furniture', () => {
  const place = at('sofa', { room: 'living', against: 'north' }, house)
  expect(
    warn({ type: 'sofa', ...place }, { ...house, objects: house.objects.filter((o) => !/chair|dining/.test(o.id)) }),
  ).toEqual([])
  const east = at('wardrobe', { room: 'living', against: 'east' })
  expect(warn({ type: 'wardrobe', ...east })).toEqual([])
  // The old place of the object itself is free.
  const sofa = house.objects.find((o) => o.id === 'sofa')!
  expect(resolvePlace(house, sofa, { room: 'living', against: 'east' }).position[0]).toBeCloseTo(4.45)
})

test('a room alone is enough', () => {
  for (const type of ['wardrobe', 'picture', 'pendant', 'armchair', 'rug']) {
    const place = at(type, { room: 'Living room' })
    expect(place.floor).toBe('ground')
    expect(warn({ type, ...place }).filter((w) => !w.startsWith('note'))).toEqual([])
  }
  expect(at('pendant', { room: 'kitchen' }).position).toEqual([8.5, 2.25])
  expect(at('rug', { room: 'child', center: true })).toMatchObject({ floor: 'upper', position: [2.5, 6] })
})

test('under an opening', () => {
  expect(at('sofa', { under: 'living-window-west' })).toMatchObject({
    floor: 'ground',
    position: [0.65, 4],
    rotation: 90,
  })
  // Outdoor things stand in front of it in the garden.
  expect(at('bench', { under: 'kitchen-window' })).toMatchObject({ position: [8.5, -0.47], rotation: 0 })
  expect(at('bench', { under: 'kitchen-window' }).floor).toBeUndefined()
  expect(at('wreath', { under: 'front-door' })).toEqual({
    floor: undefined,
    position: [6, -0.22],
    rotation: 0,
    lift: 1.55,
  })
  expect(at('plant', { under: 'living-door', room: 'hall' })).toMatchObject({ position: [5.33, 2], rotation: 90 })
  expect(() => at('plant', { under: 'living-door' })).toThrow('joins "living" and "hall"')
  expect(() => at('plant', { under: 'living-door', room: 'kitchen' })).toThrow('is not in "kitchen"')
})

test('next to something', () => {
  const lamp = at('floorlamp', { next_to: 'sofa', side: 'left' }, house)
  // The sofa faces west: its left, seen from the front, is north.
  expect(lamp).toMatchObject({ floor: 'ground', position: [4.72, 5.25], rotation: 270 })
  expect(at('floorlamp', { next_to: 'sofa', side: 'right' }, house).position[1]).toBeCloseTo(2.55)
  expect(at('coffeetable', { next_to: 'sofa', side: 'front' }, house).position[0]).toBeCloseTo(3.27)
  // Chairs turn to their table.
  expect(at('chair', { next_to: 'dining-table', side: 'right' }, house).rotation).toBe(270)
  expect(at('chair', { next_to: 'dining-table', side: 'front' }, house).rotation).toBe(180)
  // Beside a door, not in front of it.
  const plant = at('plant', { next_to: 'terrace-door', side: 'right' })
  expect(plant.position).toEqual([4.05, 7.58])
  expect(warn({ type: 'plant', ...plant })).toEqual([])
})

test('what hangs goes to a wall beside something, not into the air or over a door', () => {
  // The armchair stands free in the room.
  for (const side of ['left', 'right', undefined] as const) {
    const socket = at('socket', { next_to: 'armchair', ...(side && { side }) }, house)
    expect(warn({ type: 'socket', ...socket })).toEqual([])
  }
  // With its left side at the living room's door, which reaches from y 1.55 to 2.45.
  const chest = {
    id: 'chest',
    type: 'dresser',
    floor: 'ground',
    position: [5.29, 3.1] as [number, number],
    rotation: 90,
  }
  const beside: House = { ...house, objects: [...house.objects, chest] }
  const left = resolvePlace(beside, { id: 'new', type: 'socket' }, { next_to: 'chest', side: 'left' })
  expect(left.position[0]).toBeCloseTo(5.08)
  expect(left.position[1]).toBeLessThan(1.42)
  expect(left.position[1]).toBeGreaterThan(1.3)
  // Near a wall, but not on it.
  for (const side of [undefined, 'right'] as const) {
    const socket = at('socket', { next_to: 'dining-table', ...(side && { side }) }, house)
    expect(socket).toMatchObject({ position: [4.92, 6.6], rotation: 270 })
  }
  // Past the door, not over the sofa.
  expect(at('picture', { next_to: 'sofa', side: 'right' }, house).position[1]).toBeLessThan(1.2)
  // Where it was right before nothing changes.
  expect(at('socket', { next_to: 'hall-dresser', side: 'left' }, house).position).toEqual([6.89, 4.09])
})

test('on top of something', () => {
  expect(at('candles', { on: 'hall-dresser' }, house)).toEqual({
    floor: 'ground',
    position: [6.7, 3.4],
    rotation: 270,
    lift: 0.85,
  })
  expect(warn({ type: 'candles', ...at('candles', { on: 'hall-dresser' }, house) }, house)).toEqual([])
  // Seats and beds carry things on their seat or mattress, not on top of the backrest or headboard.
  expect(at('cat', { on: 'sofa' }, house).lift).toBeCloseTo(0.45, 2)
  expect(at('cat', { on: 'armchair' }, house).lift).toBeCloseTo(0.47, 2)
  expect(at('cat', { on: 'chair-1' }, house).lift).toBeCloseTo(0.49, 2)
  expect(at('cat', { on: 'double-bed' }, house).lift).toBeCloseTo(0.56, 2)
  expect(warn({ type: 'cat', ...at('cat', { on: 'sofa' }, house) }, house)).toEqual([])
  expect(warn({ type: 'cat', ...at('cat', { on: 'double-bed' }, house) }, house)).toEqual([])
})

test('outside', () => {
  expect(at('snowman', { outside: 'north', distance: 2 })).toMatchObject({ position: [6.75, 10.55], rotation: 180 })
  expect(at('bench', { outside: 'east', distance: 0 }).position[0]).toBeCloseTo(13.97)
  expect(at('christmastree', { room: 'terrace' }, house).floor).toBeUndefined()
  expect(warn({ type: 'christmastree', ...at('christmastree', { room: 'terrace' }, house) }, house)).toEqual([])
})

test('hung things keep their height until they go somewhere else', () => {
  expect(at('picture', { room: 'living', against: 'west' }, empty, { floor: 'ground', lift: 1.6 }).lift).toBe(1.6)
  expect(at('plant', { room: 'living' }, empty, { floor: 'ground', lift: 0.85 }).lift).toBeUndefined()
})

test('an L-shaped room uses its longest wall on a side', () => {
  const h = structuredClone(empty)
  const floor = h.floors[0]!
  floor.rooms = [
    {
      ...floor.rooms[0]!,
      id: 'l',
      outline: [
        [0, 0],
        [7, 0],
        [7, 4.5],
        [5, 4.5],
        [5, 8],
        [0, 8],
      ],
    },
  ]
  floor.walls.push({ id: 'bit', from: [5, 4.5], to: [7, 4.5], thickness: 0.12, exterior: false, openings: [] })
  expect(at('dresser', { room: 'l', against: 'north', along: 0 }, h).position[1]).toBeCloseTo(7.61)
  expect(at('dresser', { room: 'l', against: 'west' }, h).rotation).toBe(90)
})

test('errors say what to do instead', () => {
  expect(() => at('sofa', { room: 'livin' })).toThrow('did you mean "living"')
  expect(() => at('sofa', { against: 'north' })).toThrow('in which `room`')
  expect(() => at('sofa', { room: 'living', against: 'up' as never })).toThrow('north, east, south, west')
  expect(() => at('sofa', { room: 'living', wall: 'north' } as Place)).toThrow('unknown field "wall"')
  expect(() => at('sofa', { room: 'living', along: 3 })).toThrow('from 0')
  expect(() => at('sofa', { next_to: 'fridg' }, house)).toThrow('did you mean "fridge"')
  expect(() => at('bench', { room: 'terrace', against: 'south' })).toThrow('no walls')
})

test('warnings', () => {
  const inside = { floor: 'ground' }
  expect(warn({ type: 'sofa', ...inside, position: [30, 3] })[0]).toContain('outside every room')
  expect(warn({ type: 'sofa', ...inside, position: [1.1, 4] })[0]).toContain('partly inside the wall g-west')
  expect(warn({ type: 'armchair', ...inside, position: [3, 3.9] }, house).join()).toContain('coffee-table')
  expect(warn({ type: 'rug', ...inside, position: [3, 3.9] }, house)).toEqual([])
  expect(warn({ type: 'dresser', ...inside, position: [6, 0.6] })[0]).toContain('blocks the door front-door')
  expect(warn({ type: 'bush', position: [6, -0.8] })[0]).toContain('blocks the door front-door')
  expect(warn({ type: 'wardrobe', floor: 'upper', position: [2.5, 0.5], rotation: 180 })[0]).toContain(
    'roof slope leaves only',
  )
  expect(warn({ type: 'shelf', ...inside, position: [2, 4], size: [1, 0.3, 3] })[0]).toContain('ceiling is at 2.6')
  expect(warn({ type: 'wardrobe', ...inside, position: [0.47, 4], rotation: 90 })[0]).toStartWith('note:')
  expect(warn({ type: 'sofa', position: [4, -5] })[0]).toContain('indoor furniture')
  expect(warn({ type: 'bush', position: [2, 4] })[0]).toContain('counts as outside')
  expect(warn({ type: 'bush', position: [50, 4] })[0]).toContain('beyond')
  expect(warn({ type: 'picture', ...inside, position: [2.5, 4] })[0]).toContain('hangs in the air')
  expect(warn({ type: 'picture', ...inside, position: [0.18, 4], rotation: 90 })[0]).toContain('hangs over the window')
  expect(warn({ type: 'cat', ...inside, position: [4.4, 3.9], lift: 0.45 }, house)).toEqual([])
})

test('a pair is told once, with names', () => {
  const two = {
    ...house,
    objects: house.objects.map((o) => (o.id === 'armchair' ? { ...o, position: [3.2, 3.9] as [number, number] } : o)),
  }
  const texts = placementWarnings(two, ['armchair', 'coffee-table'])
  expect(texts).toHaveLength(1)
  expect(texts[0]).toContain("Grandma's armchair (armchair)")
})

test('rotations', () => {
  expect([-90, 360, 720.04, 45].map(normalRotation)).toEqual([270, 0, 0, 45])
})

test('saved rooms with repeated outline points still expose all walls and area', () => {
  const closed = structuredClone(empty)
  const room = closed.floors[0]!.rooms[0]!
  const expectedArea = clearArea(closed.floors[0]!, room)
  room.outline = [...room.outline, room.outline[0]!]
  expect(at('sofa', { room: room.id, against: 'south' }, closed).rotation).toBe(180)
  expect(at('sofa', { room: room.id, against: 'west' }, closed).rotation).toBe(90)
  expect(clearArea(closed.floors[0]!, room)).toBeCloseTo(expectedArea, 4)
})

test('a house without walls, or with only one, has places around it', () => {
  const plain = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const walls = plain.floors[0]!.walls
  const bare = (some: typeof walls): House => ({ ...plain, floors: [{ ...plain.floors[0]!, rooms: [], walls: some }] })
  for (const h of [bare([]), bare([walls[0]!])]) {
    expect(validateHouse(h)).toEqual([])
    for (const outside of ['north', 'east', 'south', 'west'] as const)
      for (const near of [undefined, [5, 0] as [number, number]]) {
        const { position } = resolvePlace(h, { id: 'new', type: 'tree' }, { outside }, near)
        expect(position.every(Number.isFinite), `${outside} ${position}`).toBe(true)
      }
  }
})

test('on a path so narrow that no spot of the usual ones lies on it', () => {
  const outline: [number, number][] = [
    [0, -10],
    [10, -10],
    [10, -9.92],
    [0.08, -9.92],
    [0.08, 0],
    [0, 0],
  ]
  const path = { id: 'path', name: 'Path', outline, surface: 'paving' }
  const h = { ...empty, scene: { ...empty.scene, zones: [path] } }
  const { position } = at('bench', { room: 'path' }, h)
  expect(pointInPolygon(position, outline)).toBe(true)
})
