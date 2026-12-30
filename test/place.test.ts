import { expect, test } from 'bun:test'
import example from './house.json'
import { blankHouse } from '../src/house/blank'
import { objectSize } from '../src/house/catalog'
import { outerSide } from '../src/house/doors'
import { applyOps } from '../src/house/edit'
import { entries, listOf } from '../src/house/find'
import { validateHouse } from '../src/house/validate'
import { clearArea, pointInPolygon } from '../src/house/plan'
import {
  depthAt,
  footprint,
  type Place,
  type Placeable,
  PlaceError,
  normalRotation,
  placementWarnings,
  resolvePlace,
  roomFaces,
  slide,
} from '../src/house/place'
import { liftOf } from '../src/house/rests'
import type { House, HouseObject, P2, Rect } from '../src/house/schema'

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
  expect(at('candles', { on: 'hall-dresser' }, house)).toMatchObject({
    floor: 'ground',
    position: [6.7, 3.4],
    rotation: 270,
    stands: 'hall-dresser',
  })
  const high = (type: string, on: string) =>
    liftOf(house, { id: 'new', type, ...at(type, { on }, house) } as HouseObject)
  expect(high('candles', 'hall-dresser')).toBe(0.85)
  expect(warn({ type: 'candles', ...at('candles', { on: 'hall-dresser' }, house) }, house)).toEqual([])
  // Seats and beds carry things on their seat or mattress, not on top of the backrest or headboard.
  expect(high('cat', 'sofa')).toBeCloseTo(0.45, 2)
  expect(high('cat', 'armchair')).toBeCloseTo(0.47, 2)
  expect(high('cat', 'chair-1')).toBeCloseTo(0.49, 2)
  expect(high('cat', 'double-bed')).toBeCloseTo(0.56, 2)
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

test('three walls in one line: at a joint and at a corner counts the wall that is there', () => {
  const start = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const floor = start.floors[0]!
  const [north, west] = ['g-north', 'g-west'].map((id) => floor.walls.find((wall) => wall.id === id)!)
  const p = (x: number, y: number): P2 => [x, y]
  const walls = [
    ...floor.walls.filter((wall) => wall !== north && wall !== west),
    { ...north!, id: 'n1', from: p(0, 8), to: p(2, 8), thickness: 0.4, openings: [] },
    { ...north!, id: 'n2', from: p(2, 8), to: p(5, 8), thickness: 0.24, openings: [] },
    { ...north!, id: 'n3', from: p(5, 8), to: p(10, 8), thickness: 0.12, openings: [] },
    { ...west!, id: 'w1', from: p(0, 0), to: p(0, 4), thickness: 0.12, openings: [] },
    { ...west!, id: 'w2', from: p(0, 4), to: p(0, 8), thickness: 0.36, openings: [] },
  ]
  const faces = roomFaces({ ...floor, walls }, floor.rooms[0]!)
  const at = (side: string) => faces.find((one) => one.side === side)!
  expect([1, 2, 3, 5, 7].map((t) => depthAt(at('north'), t))).toEqual([0.2, 0.2, 0.12, 0.12, 0.06])
  expect(at('south').lo).toBeCloseTo(0.06)
  expect(at('north').lo).toBeCloseTo(0.18)
})

test('beside a thicker wall in the same line things stand at the wall that is there', () => {
  const start = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const [floor] = start.floors
  const room = floor!.rooms[0]!.id
  // The north side goes from east to west: thick up to the middle, thin after it, or the other way round.
  for (const [east, west] of [
    [0.36, 0.12],
    [0.12, 0.36],
  ] as const) {
    const north = floor!.walls.find((wall) => wall.id === 'g-north')!
    const walls = [
      ...floor!.walls.filter((wall) => wall !== north),
      { ...north, to: [5, 8] as [number, number], thickness: east, openings: [] },
      { ...north, id: 'new', from: [5, 8] as [number, number], thickness: west, openings: [] },
    ]
    const split: House = { ...start, floors: [{ ...floor!, walls }] }
    const gap = (type: string, along: number) => {
      const place = at(type, { room, against: 'north', along }, split)
      expect(warn({ type, ...place }, split)).toEqual([])
      return 8 - place.position[1]
    }
    // A picture is 4 cm deep and hangs 1 cm off the wall.
    expect(gap('picture', 0.1)).toBeCloseTo(west / 2 + 0.03)
    expect(gap('picture', 0.9)).toBeCloseTo(east / 2 + 0.03)
    // Beside a picture, exactly as far as was asked for, also close to a window.
    const picture = { id: 'p', type: 'picture', ...at('picture', { room, against: 'north', along: 0.2 }, split) }
    const [wide] = objectSize(picture)
    for (const side of ['left', 'right'] as const) {
      const far = side === 'left' ? -1 : 1
      const goal = picture.position[0] + far * (wide + 0.21)
      const window = { id: 'close', type: 'window' as const, width: 0.6, height: 1.2, sill: 0.9 }
      const cut = walls.map((wall) => {
        const middle = Math.abs(goal + far * (wide / 2 + 0.05 + 0.3) - wall.from[0])
        return wall.id === 'g-north' || wall.id === 'new'
          ? { ...wall, openings: [{ ...window, id: wall.id + 'w', at: middle }] }
          : wall
      })
      const two: House = { ...split, floors: [{ ...floor!, walls: cut }], objects: [...split.objects, picture] }
      const second = at('picture', { next_to: 'p', side, distance: 0.21 }, two)
      expect(second.position[0]).toBeCloseTo(goal)
    }
    // In front of both the thicker one counts.
    expect(gap('shelf', 0.5)).toBeCloseTo(0.18 + 0.02 + objectSize({ type: 'shelf' })[1] / 2)
    const shelf: HouseObject = { id: 'shelf', type: 'shelf', floor: floor!.id, position: [5, 4], rotation: 0 }
    const pushed = (x: number) => 8 - slide(split, shelf, [x, 9])!.position[1] - objectSize(shelf)[1] / 2
    expect(pushed(2)).toBeCloseTo(west / 2 + 0.02)
    expect(pushed(8)).toBeCloseTo(east / 2 + 0.02)
    expect(pushed(5)).toBeCloseTo(0.2)
  }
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

test('over a roof terrace there is no ceiling, under a storey or a roof there is', () => {
  const start = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  const terrace = { kind: 'room', id: 'terrace', rect: [10.2, 0, 15, 8], open: true }
  const { house: high } = applyOps(start, [
    { op: 'add', to: 'floors', item: { id: 'upper', height: 2.4 } },
    { op: 'set', id: 'roof', eaves: 5.5 },
    { op: 'add', to: 'upper', item: terrace },
  ])
  const lamp = { type: 'streetlamp', floor: 'upper', position: [13, 4] as [number, number] }
  expect(warn(lamp, high)).toEqual([])
  const storey = { ...high.floors[1]!, id: 'attic', rooms: [{ ...high.floors[1]!.rooms[0]!, id: 'a', open: false }] }
  expect(warn(lamp, { ...high, floors: [...high.floors, storey] }).join()).toContain('the ceiling is at 2.4 m')
  const roof = { ...high.roofs[0]!, id: 'low', type: 'flat' as const, pitch: 0, rect: [10.2, 0, 15, 8] as Rect }
  const under = { ...high, roofs: [...high.roofs, { ...roof, eaves: 5 }] }
  expect(warn(lamp, under).join()).toContain('the roof slope leaves only 2.1 m')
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

test('plants grow into each other, and only two of a kind in one spot are a slip', () => {
  const beside = (type: string): House => ({
    ...empty,
    objects: [{ id: 'old', type, position: [4, -5], rotation: 0 } as HouseObject],
  })
  // A hedge of bushes, a bush in a bed, one at the foot of a tree.
  expect(warn({ type: 'bush', position: [4.6, -5] }, beside('bush'))).toEqual([])
  expect(warn({ type: 'bush', position: [4.3, -5] }, beside('flowerbed'))).toEqual([])
  expect(warn({ type: 'bush', position: [4.4, -5] }, beside('tree'))).toEqual([])
  expect(warn({ type: 'hedge', position: [4.5, -5] }, beside('conifer'))).toEqual([])
  // Added twice.
  expect(warn({ type: 'bush', position: [4.02, -5] }, beside('bush')).join()).toContain('overlaps old')
  // Two trunks, and what doesn't grow.
  expect(warn({ type: 'tree', position: [4.3, -5] }, beside('conifer')).join()).toContain('overlaps old')
  expect(warn({ type: 'bench', position: [4.3, -5] }, beside('bush')).join()).toContain('overlaps old')
})

test('a flight from a landing is as high as what is left, and one up to a landing ends where the next begins', () => {
  const flight = (more: Partial<HouseObject>, h = empty) =>
    warn({ type: 'stairs', floor: 'ground', position: [5.55, 5.9], ...more }, h).join()
  expect(flight({})).not.toContain('adjust its height')
  expect(flight({ lift: 0.9, size: [0.95, 2, 1.95] })).not.toContain('adjust its height')
  expect(flight({ lift: 0.9, size: [0.95, 2, 2.85] })).toContain(
    'begins 0.9 m up and is 2.85 m high, but "upper" is 2.85 m above "ground": adjust its height',
  )
  expect(flight({ size: [0.95, 1.2, 0.9] })).toContain('is 0.9 m high, but "upper" is 2.85 m above "ground"')
  const next = { id: 'next', type: 'stairs', floor: 'ground', position: [5.55, 6.5], rotation: 0, lift: 0.9 }
  const landing = { ...empty, objects: [{ ...next, size: [0.95, 2, 1.95] } as HouseObject] }
  expect(flight({ size: [0.95, 1.2, 0.9] }, landing)).not.toContain('adjust its height')
})

test('in the opening the stairs go up through, the ceiling is that of the storey above', () => {
  const tall = (height: number, position: P2) =>
    warn({ type: 'shelf', floor: 'ground', position, size: [0.5, 0.3, height] }, house).join()
  expect(tall(3.5, [5.55, 5.5])).not.toContain('ceiling')
  expect(tall(3.5, [5.55, 5.5])).not.toContain('roof slope')
  // Beside it, and through the next ceiling too.
  expect(tall(3.5, [3, 5.5])).toContain('the ceiling is at 2.6 m')
  expect(tall(5.6, [5.55, 5.5])).toMatch(/the ceiling is at 5\.35 m|the roof slope leaves only/)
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

const table = { id: 'table', type: 'table', floor: 'ground', position: [2, 2], rotation: 0 } as HouseObject
const room = (objects: HouseObject[] = []): House => {
  const outline: P2[] = [[0, 0], [6, 0], [6, 5], [0, 5]] // prettier-ignore
  const floor = {
    ...blankHouse('Room', { floor: 'Ground', room: 'Room' }).floors[0]!,
    id: 'ground',
    walls: outline.map((from, i) => {
      const to = outline[(i + 1) % 4]!
      return { id: `w${i}`, from, to, thickness: 0.2, exterior: true, surface: 'plaster', openings: [] }
    }),
    rooms: [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#fff' }],
  }
  return { ...blankHouse('Room', { floor: 'Ground', room: 'Room' }), floors: [floor], objects }
}

test('opposite: at the wall something looks at, across from it', () => {
  const sofa = { id: 'sofa', type: 'sofa', floor: 'ground', position: [5.4, 2], rotation: 270 } as HouseObject
  const spot = at('shelf', { opposite: 'sofa' }, room([sofa]))
  expect(spot.rotation).toBe(90)
  expect(spot.position[0]).toBeLessThan(0.5)
  expect(spot.position[1]).toBeCloseTo(2, 1)
  expect(() => at('shelf', { opposite: 'throne' }, room([sofa]))).toThrow('place.opposite')
})

test('around: one chair after the other has its own seat and looks at the table', () => {
  let house = room([table])
  for (let i = 0; i < 4; i++) {
    const spot = resolvePlace(house, { id: `chair-${i}`, type: 'chair' } as Placeable, { around: 'table' })
    const chair = { id: `chair-${i}`, type: 'chair', ...spot } as HouseObject
    const [dx, dy] = [2 - chair.position[0], 2 - chair.position[1]]
    const front = [Math.sin((chair.rotation * Math.PI) / 180), -Math.cos((chair.rotation * Math.PI) / 180)]
    expect([i, front[0]! * dx + front[1]! * dy > 0]).toEqual([i, true])
    house = { ...house, objects: [...house.objects, chair] }
  }
  expect(new Set(house.objects.map(({ position }) => position.join())).size).toBe(5)
  expect(placementWarnings(house, ['chair-0', 'chair-1', 'chair-2', 'chair-3'])).toEqual([])
})

test('beneath, within, clear, aside, turn, and distance from a wall', () => {
  const far = { ...table, id: 'far', position: [4, 3] } as HouseObject
  expect(at('rug', { beneath: ['table', 'far'] }, room([table, far])).position).toEqual([3, 2.5])
  const inPart = at('table', { room: 'room', within: [3, 0, 6, 5] }, room())
  expect(inPart.position[0]).toBeGreaterThan(3)
  expect(at('sofa', { room: 'room', against: 'north', within: [3, 0, 6, 5] }, room()).position[0]).toBeCloseTo(4.45, 1)

  const near = at('sofa', { room: 'room', against: 'north' }, room())
  expect(at('sofa', { room: 'room', against: 'north', distance: 0.5 }, room()).position[1]).toBeCloseTo(
    near.position[1] - 0.48,
    2,
  )
  const inFront = { ...table, position: [3, 3.2] } as HouseObject
  expect(at('sofa', { room: 'room', against: 'north' }, room([inFront])).position[0]).toBe(near.position[0])
  expect(at('sofa', { room: 'room', against: 'north', clear: 1 }, room([inFront])).position[0]).not.toBe(
    near.position[0],
  )
  expect(at('sofa', { room: 'room', against: 'north', turn: 5 }, room()).rotation).toBe(5)

  const lamp = (aside: number) => at('tablelamp', { on: 'table', aside }, room([table])).position[0]
  expect(lamp(0.3) - lamp(0)).toBeCloseTo(0.3)
})

test('a list of places: the first one where it stands well, else the least bad', () => {
  const wardrobe = {
    id: 'wardrobe',
    type: 'wardrobe',
    floor: 'ground',
    position: [0.45, 2.5],
    rotation: 90,
  } as HouseObject
  const spot = (places: Place[]) =>
    resolvePlace(room([table, wardrobe]), { id: 'new', type: 'armchair' } as Placeable, places)
  expect(
    spot([
      { next_to: 'table', side: 'left' },
      { room: 'room', against: 'east' },
    ]).rotation,
  ).toBe(270)
  expect(spot([{ next_to: 'throne' }, { room: 'room', against: 'east' }]).rotation).toBe(270)
  expect(() => spot([{ next_to: 'throne' }])).toThrow('throne')
  expect(() => spot([])).toThrow('a list has 1 to')
  expect(() => spot([{ nextto: 'table' } as Place])).toThrow('unknown field "nextto"')
})

test('two prints in one spot are in each other, thin as they are', () => {
  const print = (id: string, w: number, lift: number, x: number): HouseObject => ({
    id, type: 'custom', name: id, floor: 'ground', position: [x, 3], rotation: 0, lift,
    parts: [{ name: 'frame', shape: 'box', size: [w, 0.04, w * 0.7], at: [0, 0, 0] }],
  }) as unknown as HouseObject // prettier-ignore
  const both = (x: number): House => ({ ...empty, objects: [print('large', 1.6, 0.9, 3), print('small', 0.9, 1.1, x)] })
  const told = (x: number) => placementWarnings(both(x), ['small']).filter((text) => text.includes('overlaps'))
  expect(told(3)).toHaveLength(1)
  expect(told(3.6)).toHaveLength(1)
  expect(told(4.4)).toEqual([])
})

test('turn counts from how it would stand there, whatever says the place', () => {
  const h: House = { ...empty, objects: [{ id: 'sofa', type: 'sofa', floor: 'ground', position: [2.55, 7.36], rotation: 0 }] } // prettier-ignore
  const window = 'living-window-south'
  const size = [1.2, 0.45, 0.9] as const
  const spots = (type: string, place: Place, turn: number) => {
    const [as, turned] = [at(type, place, h, { size: [...size] }), at(type, { ...place, turn }, h, { size: [...size] })]
    expect([place, turned.rotation]).toEqual([place, normalRotation(as.rotation + turn)])
    return [as, turned].map((spot) => ({ ...spot, shape: footprint({ id: 'new', type, size: [...size], ...spot }) }))
  }
  for (const [type, place] of [
    ['plant', { next_to: 'sofa', side: 'front' }],
    ['plant', { on: 'sofa' }],
    ['rug', { beneath: 'sofa' }],
  ] as [string, Place][]) {
    const [as, turned] = spots(type, place, 90)
    expect([place, turned!.position]).toEqual([place, as!.position])
  }
  // At a wall it keeps its distance from it, whichever side it turns to it.
  for (const turn of [90, -90, 180, 30])
    for (const [type, place, side] of [
      ['dresser', { room: 'living', against: 'west' }, 'west'],
      ['dresser', { under: window }, 'south'],
      ['dresser', { under: window, distance: 0.3 }, 'south'],
      ['dresser', { next_to: window }, 'south'],
      ['picture', { above: 'sofa' }, 'north'],
      ['picture', { above: window }, 'south'],
    ] as [string, Place, 'west' | 'south' | 'north'][]) {
      const [near, there] = spots(type, place, turn).map(({ shape }) => {
        const values = shape.map((p) => p[side === 'west' ? 0 : 1])
        return side === 'north' ? Math.max(...values) : Math.min(...values)
      })
      expect(Math.abs(there! - near!), `${JSON.stringify(place)} ${turn}`).toBeLessThan(0.011)
    }
})

test('outside in a garden without a house: on its sides, but at no wall', () => {
  const garden: House = { ...empty, floors: [], roofs: [] }
  expect(at('tree', { outside: 'north', distance: 2 }, garden).position.every(Number.isFinite)).toBe(true)
  for (const place of [
    { outside: 'north', distance: 0 },
    { outside: 'north', against: 'north' },
  ] as Place[])
    expect(() => at('bench', place, garden)).toThrow('place.outside: the house has no outer wall on its north side')
  expect(() => at('picture', { outside: 'north' }, garden)).toThrow(PlaceError)
})

test('outerSide along a wall and at an opening agree across a narrow outdoor gap', () => {
  // Two rooms separated by an 8 cm gap outside a 0.24 m exterior wall: PROBE (0.02 m) stays in the gap,
  // while a 0.15 m probe would cross into the adjacent room and flip the side.
  const floor: House['floors'][number] = {
    id: 'ground',
    name: 'Ground',
    height: 2.6,
    walls: [
      { id: 'south', from: [4, 0], to: [0, 0], thickness: 0.24, exterior: true, openings: [] },
      { id: 'south-flipped', from: [0, 0], to: [4, 0], thickness: 0.24, exterior: true, openings: [] },
    ],
    rooms: [
      {
        id: 'main',
        name: 'Main',
        outline: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
        floor: 'planks',
        walls: '#fff',
      },
      {
        id: 'shed',
        name: 'Shed',
        outline: [
          [0, -2],
          [4, -2],
          [4, -0.2],
          [0, -0.2],
        ],
        floor: 'planks',
        walls: '#fff',
      },
    ],
  }
  const [south, flipped] = floor.walls as [
    House['floors'][number]['walls'][number],
    House['floors'][number]['walls'][number],
  ]
  // For south ([4,0]->[0,0]), south (y < 0, outdoors) is to its left (1).
  expect(outerSide(floor, south)).toBe(1)
  expect(outerSide(floor, south, 2)).toBe(1)
  // For flipped ([0,0]->[4,0]), south (y < 0, outdoors) is to its right (-1).
  expect(outerSide(floor, flipped)).toBe(-1)
  expect(outerSide(floor, flipped, 2)).toBe(-1)
})

test('the garden side of a wall whose room ends some centimetres before it', () => {
  const at = (from: P2, to: P2, gap: number) => {
    const wall = { id: 'south', from, to, thickness: 0.24, exterior: true, openings: [] }
    const y = 0.12 + gap
    const outline: P2[] = [[0.12, y], [3.88, y], [3.88, 4], [0.12, 4]] // prettier-ignore
    const rooms = [{ id: 'main', name: 'Main', outline, floor: 'planks', walls: '#fff' }]
    const floor = { id: 'ground', name: 'Ground', height: 2.6, walls: [wall], rooms }
    return [outerSide(floor, wall), outerSide(floor, wall, 2)]
  }
  for (const gap of [0, 0.03, 0.1]) {
    expect(at([0, 0], [4, 0], gap)).toEqual([-1, -1])
    expect(at([4, 0], [0, 0], gap)).toEqual([1, 1])
  }
})

test('a porch before a part of a wall does not hide the room behind it', () => {
  // The room ends 5 cm before the wall, the porch reaches it.
  const box = (id: string, [w, s, e, n]: Rect) => {
    const outline: P2[] = [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore
    return { id, name: id, outline, floor: 'planks', walls: '#fff' }
  }
  const wall = { id: 'south', from: [10, 0] as P2, to: [0, 0] as P2, thickness: 0.3, exterior: true, openings: [] }
  const rooms = [box('main', [0, 0.2, 10, 8]), box('porch', [8, -2, 10, 0])]
  expect(outerSide({ id: 'ground', name: 'Ground', height: 2.6, walls: [wall], rooms }, wall)).toBe(1)
})

test('what stands just as far from a door as is needed still blocks it', () => {
  const house = blankHouse('Test', { floor: 'Ground', room: 'Room' })
  house.objects.push({ id: 'w', type: 'wardrobe', floor: 'ground', position: [5, 1], rotation: 0, size: [1, 0.6, 2] })
  expect(placementWarnings(house, ['w']).join()).toContain('blocks the door')
})

test('listOf returns the owning list for every addressable entry except house and scene', () => {
  const full: House = {
    ...structuredClone(house),
    lines: [
      {
        id: 'c1',
        type: 'power',
        floor: 'ground',
        path: [
          [0, 0, 1],
          [1, 0, 1],
        ],
        state: 'planned',
      },
    ],
    circuits: [{ id: 'cir1', name: 'Main', fuse: 16, wire: 1.5 }],
    underlays: [{ id: 'u1', surface: 'photo', position: [0, 0] }],
  }
  for (const found of entries(full)) {
    const list = listOf(full, found)
    if (found.kind === 'house' || found.kind === 'scene') expect(list).toBeUndefined()
    else expect(list).toContain(found.item)
  }
})
