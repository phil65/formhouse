/** The order in which a house or a piece would be built. */
import { expect, test } from 'bun:test'
import { entries } from '../src/house/find.js'
import { buildOrder, HOUSE_WORK, type HouseStep, partOrder } from '../src/house/order.js'
import type { House, HouseObject, Line, Part } from '../src/house/schema.js'
import { testHouse } from './house.js'

const home = testHouse('en')
const order = buildOrder(home)
const turnOf = (steps: HouseStep[], id: string) => steps.findIndex((step) => step.id === id)
const ids = (steps: HouseStep[], pick: (step: HouseStep) => boolean) => steps.filter(pick).map(({ id }) => id)

/** A frame of beams at the south wall, a plant on a tray on the table, and a cable. */
function furnished(): House {
  const beams: HouseObject = {
    id: 'beams',
    type: 'custom',
    position: [4, -0.2],
    rotation: 0,
    parts: [{ name: 'post', shape: 'box', size: [0.2, 0.2, 2.6], surface: 'wood' }],
  }
  const on = (id: string, stands: string): HouseObject => ({
    id,
    type: 'plant',
    floor: 'ground',
    position: home.objects.find((one) => one.id === 'dining-table')!.position,
    rotation: 0,
    stands,
  })
  const cable: Line = {
    id: 'cable',
    type: 'power',
    floor: 'upper',
    state: 'planned',
    path: [
      [1, 1, 0.3],
      [3, 1, 0.3],
    ],
  }
  // The plant is in the file before what it stands on.
  return { ...home, objects: [on('plant', 'tray'), on('tray', 'dining-table'), ...home.objects, beams], lines: [cable] }
}

test('every thing of the house is in it once', () => {
  const house = furnished()
  const built = entries(house).filter(({ kind }) =>
    ['zone', 'room', 'wall', 'opening', 'roof', 'roofItem', 'object', 'line'].includes(kind),
  )
  const steps = buildOrder(house)
  expect(steps.map(({ kind, id }) => `${kind} ${id}`).sort()).toEqual(
    built.map(({ kind, id }) => `${kind} ${id}`).sort(),
  )
  expect(new Set(steps.map(({ id }) => id)).size).toBe(steps.length)
})

test('it comes from 0 to 1, each thing a little later than the one before', () => {
  expect(order[0]!.at).toBeGreaterThan(0)
  expect(order.at(-1)!.at).toBe(1)
  expect(order.every((step, i) => !i || step.at > order[i - 1]!.at)).toBe(true)
  expect(buildOrder({ ...home, floors: [], roofs: [], objects: [], scene: { ...home.scene, zones: [] } })).toEqual([])
})

test('a house rises: slab, walls, openings and stairs of each storey from the bottom, the roofs, what is inside, the garden', () => {
  const work = order.map(({ step, floor }) => `${step} ${floor ?? ''}`.trim())
  expect(work.filter((one, i) => one !== work[i - 1])).toEqual([
    'slab ground',
    'walls ground',
    'openings ground',
    'stairs ground',
    'slab upper',
    'walls upper',
    'openings upper',
    'roof',
    'facade',
    'inside ground',
    'inside upper',
    'garden',
  ])
  // Once the storeys stand, the work never goes back.
  const after = order.slice(order.findIndex(({ step }) => step === 'roof')).map(({ step }) => HOUSE_WORK.indexOf(step))
  expect(after.every((work, i) => !i || work >= after[i - 1]!)).toBe(true)
  expect(turnOf(order, 'stairs')).toBeLessThan(turnOf(order, 'landing'))
  expect(turnOf(order, 'main-roof')).toBeLessThan(turnOf(order, 'chimney'))
  expect(turnOf(order, 'chimney')).toBeLessThan(turnOf(order, 'solar'))
})

test('no opening comes before its wall, and no wall before the slab it stands on', () => {
  for (const floor of home.floors) {
    const slab = Math.max(...floor.rooms.map(({ id }) => turnOf(order, id)))
    for (const wall of floor.walls) {
      expect(turnOf(order, wall.id)).toBeGreaterThan(slab)
      for (const opening of wall.openings) expect(turnOf(order, opening.id)).toBeGreaterThan(turnOf(order, wall.id))
    }
  }
  const roofs = Math.min(...home.roofs.map(({ id }) => turnOf(order, id)))
  expect(roofs).toBeGreaterThan(
    Math.max(...home.floors.flatMap(({ walls }) => walls.map(({ id }) => turnOf(order, id)))),
  )
})

test('within a step it goes around the house or from the front door inwards', () => {
  // The front door is in the south wall: once around from there, against the clock, then the walls inside.
  expect(ids(order, ({ step, floor }) => step === 'walls' && floor === 'ground').slice(0, 7)).toEqual([
    'g-south',
    'garage-south',
    'g-east',
    'garage-east',
    'garage-north',
    'g-north',
    'g-west',
  ])
  expect(ids(order, ({ step, floor }) => step === 'slab' && floor === 'ground')[0]).toBe('hall')
  expect(ids(order, ({ kind, step }) => step === 'garden' && kind === 'zone')[0]).toBe('path')
  // A rug lies before the sofa stands on it; the lamp at the ceiling is the last of the room.
  expect(turnOf(order, 'rug')).toBeLessThan(turnOf(order, 'sofa'))
  expect(turnOf(order, 'dining-lamp')).toBeGreaterThan(turnOf(order, 'living-picture'))
  expect(turnOf(order, 'living-picture')).toBeGreaterThan(turnOf(order, 'fireplace'))
})

test('the order of the file decides nothing', () => {
  const turned: House = {
    ...home,
    floors: home.floors.map((floor) => ({
      ...floor,
      rooms: floor.rooms.toReversed(),
      walls: floor.walls.toReversed().map((wall) => ({ ...wall, openings: wall.openings.toReversed() })),
    })),
    roofs: home.roofs.toReversed().map((roof) => ({ ...roof, items: roof.items.toReversed() })),
    objects: home.objects.toReversed(),
    scene: { ...home.scene, zones: home.scene.zones.toReversed() },
  }
  expect(buildOrder(turned)).toEqual(order)
  expect(buildOrder(structuredClone(home))).toEqual(order)
})

test('what stands on a thing comes right after it, beams at the walls before the furniture, cables between', () => {
  const steps = buildOrder(furnished())
  const table = turnOf(steps, 'dining-table')
  expect(steps.slice(table, table + 3).map(({ id }) => id)).toEqual(['dining-table', 'tray', 'plant'])
  expect(steps.find(({ id }) => id === 'beams')!.step).toBe('facade')
  expect(steps.find(({ id }) => id === 'wreath')!.step).toBe('facade')
  expect(steps.find(({ id }) => id === 'garden-table')!.step).toBe('garden')
  expect(turnOf(steps, 'beams')).toBeLessThan(turnOf(steps, 'cable'))
  expect(turnOf(steps, 'cable')).toBeLessThan(turnOf(steps, 'hall-dresser'))
  expect(turnOf(steps, 'main-roof')).toBeLessThan(turnOf(steps, 'beams'))
})

test('two things that are said to stand on each other are both in it', () => {
  const on: Record<string, string> = { sofa: 'armchair', armchair: 'sofa' }
  const objects = home.objects.map((one) => (on[one.id] ? { ...one, stands: on[one.id]! } : one))
  const steps = buildOrder({ ...home, objects })
  expect(ids(steps, ({ kind }) => kind === 'object').sort()).toEqual(home.objects.map(({ id }) => id).sort())
})

test('a piece is put together in the order of its parts', () => {
  const box = (name?: string): Part => ({
    ...(name !== undefined && { name }),
    shape: 'box',
    size: [1, 1, 1],
    surface: 'wood',
  })
  const parts = [box('seat'), box('leg'), box(), box('leg'), box('lamp.shade')]
  expect(partOrder({ parts })).toEqual([
    { id: 'seat', kind: 'part', step: 'part', at: 0.25 },
    { id: 'leg', kind: 'part', step: 'part', at: 0.5 },
    { id: '3', kind: 'part', step: 'part', at: 0.75 },
    { id: 'lamp.shade', kind: 'part', step: 'part', at: 1 },
  ])
  expect(partOrder({})).toEqual([])
  // A finished model is there as a whole: its parts only say how large it is.
  expect(partOrder({ parts, from: 'sofa.glb' })).toEqual([])
})

test("a piece from a file at a wall is fixed to the house before it is filled, and a staircase of one's own goes up with the stairs", () => {
  const porch: HouseObject = { id: 'porch', type: 'custom', from: 'porch.glb', position: [4, -0.2], rotation: 0 }
  const steps: HouseObject = {
    id: 'steps',
    type: 'custom',
    as: 'stairs',
    floor: 'ground',
    position: [6, 3],
    rotation: 0,
    parts: [{ shape: 'box', size: [1, 3, 2.6], surface: 'wood' }],
  }
  const lamp: HouseObject = { ...steps, id: 'chandelier', as: 'pendant', position: [6, 2] }
  const all = buildOrder({ ...home, objects: [...home.objects, porch, steps, lamp] })
  const stepOf = (id: string) => all.find((one) => one.id === id)!.step
  expect([stepOf('porch'), stepOf('steps'), stepOf('chandelier')]).toEqual(['facade', 'stairs', 'inside'])
  // What hangs from the ceiling comes last in its room, whoever made it.
  const hall = all.filter(({ step, floor }) => step === 'inside' && floor === 'ground').map(({ id }) => id)
  const room = hall.slice(0, hall.indexOf('chandelier') + 1)
  expect(room.at(-1)).toBe('chandelier')
  expect(room).toContain('hall-dresser')
})
