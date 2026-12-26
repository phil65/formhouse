import { expect, test } from 'bun:test'
import example from './house.json'
import { applyOps } from '../src/house/edit'
import { moveOps } from '../src/house/move'
import { restsOn, slide } from '../src/house/place'
import { drag, type Spot } from '../src/house/snap'
import type { House, HouseObject, P2, Part } from '../src/house/schema'

/** Two rooms of 6 x 5 m side by side; a short wall juts into the left one from the north. */
const wall = (id: string, from: P2, to: P2, exterior = true) => ({
  id,
  from,
  to,
  thickness: 0.2,
  exterior,
  openings: [] as unknown[],
})
const north = wall('north', [12, 5], [0, 5])
north.openings.push({ id: 'window', type: 'window', at: 9.5, width: 1, height: 1.2, sill: 0.9 })
const house = {
  ...(example as unknown as House),
  roofs: [],
  lines: [],
  objects: [],
  floors: [
    {
      ...(example as unknown as House).floors[0]!,
      walls: [
        wall('south', [0, 0], [12, 0]),
        wall('east', [12, 0], [12, 5]),
        north,
        wall('west', [0, 5], [0, 0]),
        wall('between', [6, 0], [6, 5], false),
        wall('short', [4, 5], [4, 3], false),
      ],
      rooms: [
        {
          id: 'left',
          name: 'Left',
          outline: [
            [0, 0],
            [6, 0],
            [6, 5],
            [0, 5],
          ],
          floor: 'wood',
          walls: '#ffffff',
        },
        {
          id: 'right',
          name: 'Right',
          outline: [
            [6, 0],
            [12, 0],
            [12, 5],
            [6, 5],
          ],
          floor: 'wood',
          walls: '#ffffff',
        },
      ],
    },
  ],
} as unknown as House
const floor = house.floors[0]!.id
const thing = (id: string, type: string, position: P2, more: Partial<HouseObject> = {}): HouseObject => ({
  id,
  type,
  floor,
  position,
  rotation: 0,
  ...more,
})
const withThings = (...objects: HouseObject[]): House => ({ ...house, objects })
/** Dragged there at once, looking straight down. */
const pull = (h: House, object: HouseObject, to: P2, last: Spot = object): Spot =>
  drag(h, object, { position: last.position, rotation: last.rotation }, () => to, 0.08)!

test('a sofa turns its back to the wall it is dragged to, and looks as before away from it', () => {
  const sofa = thing('sofa', 'sofa', [2, 4.4])
  const h = withThings(sofa)
  const west = pull(h, sofa, [0.6, 2.2])
  expect(west.rotation).toBe(90)
  expect(west.position[0]).toBe(0.6)
  // In the corner it stays with the wall it has.
  expect(pull(h, sofa, [0.6, 1.0], west).rotation).toBe(90)
  expect(pull(h, sofa, [2.4, 2.5], west).rotation).toBe(0)
  // Held behind the wall it still stands before it.
  expect(pull(h, sofa, [-1, 2.2]).position[0]).toBeCloseTo(0.6, 1)
})

test('what somebody put sideways to a wall stays so there', () => {
  const desk = thing('desk', 'desk', [0.85, 2.5], { rotation: 0 })
  const h = withThings(desk)
  expect(pull(h, desk, [0.8, 2]).rotation).toBe(0)
  expect(pull(h, desk, [2, 0.4]).rotation).toBe(180)
})

test('along a wall that juts into the room instead of getting stuck at it', () => {
  const box = thing('box', 'custom', [2.5, 4], { size: [1, 1, 1] })
  // The wall is at x = 4, from y = 3 up.
  expect(slide(withThings(box), box, [3.9, 4])!.position).toEqual([3.38, 4])
  expect(slide(withThings(box), box, [4.3, 4])!.position[0]).toBeCloseTo(4.62, 2)
  expect(slide(withThings(box), box, [4, 2.7])!.position[1]).toBeLessThan(2.5)
})

test('it lines up with its neighbours, and says with which line', () => {
  const [a, b] = [thing('a', 'dresser', [8, 2]), thing('b', 'dresser', [9.7, 3])]
  const h = withThings(a, b)
  // Side by side: 1.2 m wide each.
  const side = pull(h, b, [9.25, 2.05])
  expect(side.position).toEqual([9.2, 2])
  expect(side.guides).toHaveLength(2)
  // Too far for it.
  const alone = pull(h, b, [9.5, 3.3])
  expect(alone).toMatchObject({ position: [9.5, 3.3] })
  expect(alone.guides).toBeUndefined()
  // Under the window, 9.5 m from the east end of the north wall.
  const plant = thing('plant', 'plant', [2, 2])
  expect(pull(withThings(plant), plant, [2.45, 4.4]).position[0]).toBe(2.5)
})

test('a lamp goes onto the table it is held over, and down again', () => {
  const table = thing('table', 'table', [8, 2])
  const lamp = thing('lamp', 'custom', [10, 3], {
    size: [0.2, 0.2, 0.4],
    parts: [{ shape: 'cylinder', size: [0.2, 0.2, 0.4], surface: '#ffffff' }] as unknown as Part[],
  })
  const h = withThings(table, lamp)
  const on = pull(h, lamp, [8.3, 2.1])
  expect(on.lift).toBe(0.75)
  const standing = applyOps(h, moveOps(h, lamp, on)).house
  const lifted = standing.objects.find((o) => o.id === 'lamp')!
  expect(restsOn(standing, lifted)?.id).toBe('table')
  // From the side the floor lies further away than the tabletop: the pointer decides at the right height.
  const slanted = (above: number): P2 => [10.5 + above, 3]
  const down = drag(standing, lifted, lifted, slanted, 0.05)!
  expect(down.lift).toBeNull()
  expect(down.position).toEqual([9.75, 3])
  const floorAgain = applyOps(standing, moveOps(standing, lifted, down)).house.objects.find((o) => o.id === 'lamp')!
  expect(floorAgain.lift).toBeUndefined()
  // A sofa doesn't climb.
  const sofa = thing('sofa', 'sofa', [10, 3])
  expect(pull(withThings(table, sofa), sofa, [8, 2]).lift).toBeUndefined()
})

test('a built desk holds a lamp only where its top is', () => {
  const parts = [
    { shape: 'box', size: [1.4, 0.7, 0.75] },
    { shape: 'box', size: [0.6, 0.1, 0.4], at: [0, 0.2, 0.75] },
  ] as unknown as Part[]
  const desk = thing('desk', 'custom', [8, 2], { parts })
  const lamp = thing('lamp', 'candles', [10, 3])
  // Its height is that of the screen; beside the screen nothing would hold the lamp there.
  expect(pull(withThings(desk, lamp), lamp, [7.5, 2]).lift).toBeUndefined()
  expect(pull(withThings(desk, lamp), lamp, [8, 2.2]).lift).toBeUndefined()
})

test('nothing is put into a wall where there is too little room for it', () => {
  // Between the short wall and the next room there are 1.8 m.
  const sofa = thing('sofa', 'sofa', [2, 2])
  const h = withThings(sofa)
  const { position } = pull(h, sofa, [5, 4.4])
  expect(position[0] < 2.9 || position[1] < 2.6).toBe(true)
  // Across a corridor it stood in the walls already: it isn't nailed there.
  const long = thing('long', 'custom', [5, 4], { size: [2.2, 0.4, 1] })
  expect(pull(withThings(long), long, [5, 4.3]).position[1]).toBeGreaterThan(4.1)
})

test('a stack does not climb onto itself', () => {
  const box = (id: string, lift: number) =>
    thing(id, 'custom', [9, 2], { size: [0.4, 0.4, 0.3], ...(lift && { lift }) })
  const [a, b, c] = [box('a', 0), box('b', 0.3), box('c', 0.6)]
  expect(pull(withThings(a, b, c), a, [9.01, 2]).lift).toBeUndefined()
})

test('a door of another room is nothing to hold on to', () => {
  const closet = wall('closet', [7, 0], [7, 5], false)
  closet.openings.push({ id: 'closet-door', type: 'door', at: 1.7, width: 0.9, height: 2, sill: 0 })
  const plant = thing('plant', 'plant', [2, 2])
  const h = withThings(plant)
  const ground = h.floors[0]!
  const more = { ...h, floors: [{ ...ground, walls: [...ground.walls, closet as (typeof ground.walls)[0]] }] }
  expect(pull(more, plant, [5.6, 1.72]).position[1]).toBe(1.72)
})

test('with a reach of 0 it holds on to nothing, and looks as before', () => {
  const [sofa, table] = [thing('sofa', 'sofa', [2, 4.4]), thing('table', 'table', [8, 2])]
  const lamp = thing('lamp', 'candles', [8, 2], { lift: 0.75 })
  const h = withThings(sofa, table, lamp)
  const free = drag(h, sofa, { position: [0.6, 2], rotation: 90 }, () => [2, 2.6], 0)!
  expect(free).toEqual({ position: [2, 2.6], rotation: 0 })
  // Off its table it comes down, still under the pointer.
  const down = drag(h, lamp, { position: [10, 3], rotation: 0, lift: null }, (above): P2 => [10.5 + above, 3], 0)!
  expect(down).toEqual({ position: [9.75, 3], rotation: 0, lift: null })
})
