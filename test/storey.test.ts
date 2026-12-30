/** One more storey on top, in one step. */
import { describe, expect, test } from 'bun:test'
import { blankHouse } from '../src/house/blank'
import { buildingFaults } from '../src/house/building-check'
import { applyOps } from '../src/house/edit'
import { area, floorElevation } from '../src/house/plan'
import { findWay } from '../src/house/route'
import type { House, HouseObject, P2 } from '../src/house/schema'
import { isStairs } from '../src/house/stairs'
import { addStorey, type NewStorey } from '../src/house/storey'
import { growHouse } from '../src/scenery/house'
import { testHouse } from './house'

const home = testHouse('en')
/** The ground floor of the example, right under its roof; the garage beside it has one of its own. */
const bungalow: House = {
  ...home,
  floors: home.floors.slice(0, 1),
  roofs: home.roofs.map((roof) => (roof.id === 'main-roof' ? { ...roof, eaves: 2.75 } : roof)),
  objects: home.objects.filter(({ floor, type }) => floor !== 'upper' && !isStairs(type)),
  lines: [],
}

function add(house: House, options: NewStorey = {}) {
  const { ops, notes, id } = addStorey(house, options)
  const { house: after } = applyOps(house, ops)
  expect(buildingFaults(after, house).map(({ message }) => message)).toEqual([])
  const floor = after.floors.at(-1)!
  const stairs = after.objects.filter((one) => isStairs(one.type) && !house.objects.some(({ id }) => id === one.id))
  return { after, notes, id, floor, stairs: stairs[0] as HouseObject }
}
const why = (work: () => unknown): string => {
  try {
    work()
  } catch (error) {
    return (error as Error).message
  }
  return 'it works'
}

describe('a storey on a bungalow', () => {
  const { after, notes, id, floor, stairs } = add(bungalow, { stairs: 'hall', name: 'Upstairs', room: 'Landing' })

  test('over the house, not over the garage with its own roof, which is told', () => {
    expect([floor.id, floor.name, id, floor.rooms[0]!.name]).toEqual(['upstairs', 'Upstairs', 'landing', 'Landing'])
    expect(area(floor.rooms[0]!.outline)).toBeCloseTo(80)
    expect(floor.walls).toHaveLength(4)
    expect(floor.walls.every(({ exterior, thickness }) => exterior && thickness === 0.3)).toBe(true)
    expect(notes.join('\n')).toContain('"garage" has a roof of its own')
  })

  test('the roof goes up by what the storey is high, that of the garage stays', () => {
    const eaves = Object.fromEntries(after.roofs.map((roof) => [roof.id, roof.eaves]))
    expect(eaves).toEqual({ 'main-roof': 2.75 + 2.6 + 0.25, 'garage-roof': 2.75 })
    expect(after.roofs[0]!.items).toEqual(bungalow.roofs[0]!.items)
  })

  test('windows above those below, none above doors', () => {
    const places = (walls: House['floors'][number]['walls']) =>
      walls
        .filter(({ exterior, id }) => exterior && !id.startsWith('garage'))
        .flatMap(({ from, to, openings }) => {
          const length = Math.hypot(to[0] - from[0], to[1] - from[1])
          const on = (i: 0 | 1, at: number) => +(from[i] + ((to[i] - from[i]) * at) / length).toFixed(2)
          return openings.filter(({ type }) => type === 'window').map(({ at }) => `${on(0, at)} ${on(1, at)}`)
        })
        .toSorted()
    expect(places(floor.walls)).toEqual(places(bungalow.floors[0]!.walls))
    expect(add(bungalow, { windows: false }).floor.walls.flatMap(({ openings }) => openings)).toEqual([])
  })

  test('stairs in the room that was named, and one gets up and still everywhere', () => {
    expect(stairs.floor).toBe('ground')
    expect(stairs.size![2]).toBeCloseTo(floorElevation(after, 'upstairs') - floorElevation(after, 'ground'))
    expect(notes.join('\n')).toContain('lead up from "hall"')
    for (const room of ['landing', 'living', 'kitchen', 'study'])
      expect(findWay(after, 'front-door', room)).not.toHaveProperty('why')
  })
})

test('a third storey under a roof that begins low: low again, and which eaves would change that', () => {
  const { after, notes, floor } = add(home)
  expect(after.roofs[0]!.eaves).toBeCloseTo(home.roofs[0]!.eaves + 2.75)
  const upright = Number(/eaves ([\d.]+) would/.exec(notes.join('\n'))![1])
  expect(upright).toBeCloseTo(floorElevation(after, floor.id) + floor.height)
  // Its windows are only where the slope leaves room for them: in the gables.
  expect(floor.walls.filter(({ openings }) => openings.length).map(({ id }) => id)).toEqual([
    `${floor.id}-east`,
    `${floor.id}-west`,
  ])
})

test('stairs of a type, at a place, or none', () => {
  const round = add(bungalow, { stairs: { room: 'living', type: 'spiralstairs' }, height: 2.4 })
  expect([round.stairs.type, round.floor.height]).toEqual(['spiralstairs', 2.4])
  const at = add(blankHouse('x', { floor: 'g', room: 'r' }), { stairs: { position: [5, 4], rotation: 90 } })
  expect(at.stairs).toMatchObject({ type: 'stairs', position: [5, 4], rotation: 90 })
  const { ops, notes } = addStorey(bungalow, { stairs: false })
  expect(ops.some((op) => op.op === 'add' && isStairs(String((op.item as { type?: string }).type)))).toBe(false)
  expect(notes.join('\n')).toContain('no stairs lead to')
})

test('null is no wish, as for a field of a thing', () => {
  const nothing = { stairs: null, room: null, name: null } as unknown as NewStorey
  expect(addStorey(bungalow, nothing)).toEqual(addStorey(bungalow))
})

test('only a part of the house, when the roof is only over that', () => {
  const said = (options: object) => why(() => addStorey(bungalow, options as NewStorey))
  expect(said({ over: ['living'] })).toContain('"main-roof" lies over "hall", "kitchen", "study" as well')
  const { house: after } = applyOps(bungalow, addStorey(bungalow, { over: 'garage', stairs: false }).ops)
  expect(area(after.floors[1]!.rooms[0]!.outline)).toBeCloseTo(21)
  expect(after.roofs.map(({ eaves }) => eaves)).toEqual([2.75, 2.75 + 2.6 + 0.25])
})

test('refused with a reason, and nothing changes', () => {
  const said = (options: object, house = bungalow) => why(() => addStorey(house, options as NewStorey))
  expect(said({ storeys: 2 })).toContain('not "storeys"')
  expect(said({ over: ['attic'] })).toContain('no room "attic" on "ground"')
  expect(said({ stairs: 'garage' })).toContain('none of the rooms it goes over')
  expect(said({ stairs: { type: 'ladder' } })).toContain('type is one of stairs')
  expect(said({ height: 0.5 })).toContain('1.5 to 10')
  expect(said({}, { ...bungalow, floors: [] })).toContain('no storey yet')
  // A cupboard of a room, where no stairs go.
  const tiny = structuredClone(blankHouse('x', { floor: 'g', room: 'r' }))
  const square: P2[] = [[0, 0], [1.6, 0], [1.6, 1.6], [0, 1.6]] // prettier-ignore
  tiny.floors[0]!.rooms[0]!.outline = square
  tiny.floors[0]!.walls = square.map((from, i) => ({ ...tiny.floors[0]!.walls[1]!, id: `w${i}`, from, to: square[(i + 1) % 4]!, openings: [] })) // prettier-ignore
  tiny.roofs = []
  expect(said({}, tiny)).toContain('no place for any')
})

test('what is on a roof goes up with it, what reaches there from the ground is told', () => {
  const box = (id: string, at: number, high: number, lift?: number): HouseObject => ({
    id,
    type: 'custom',
    position: [3, 4],
    rotation: 0,
    ...(lift !== undefined && { lift }),
    parts: [{ shape: 'box', size: [0.4, 0.4, high], at: [0, 0, at], surface: 'wood' }],
  })
  const house = { ...bungalow, objects: [...bungalow.objects, box('vane', 0, 1, 6), box('dome', 4, 2), box('mast', 0, 9)] } // prettier-ignore
  const { after, notes } = add(house, { stairs: 'hall' })
  const liftOf = (id: string) => after.objects.find((one) => one.id === id)!.lift
  expect([liftOf('vane'), liftOf('dome'), liftOf('mast')]).toEqual([8.85, 2.85, undefined])
  expect(notes.join('\n')).toContain('mast reached as high as the old roof')
})

describe('what a review found', () => {
  const said = (options: object, house = bungalow) => why(() => addStorey(house, options as NewStorey))
  const rect = (w: number, s: number, e: number, n: number): P2[] => [[w, s], [e, s], [e, n], [w, n]] // prettier-ignore

  test('stairs: sizes that are none, and a place where nobody gets up', () => {
    expect(said({ stairs: { size: [1, -1e20, 2.85] } })).toContain('size is [width, depth]')
    expect(said({ stairs: { position: [30, 4] } })).toContain('in none of the rooms')
    expect(said({ stairs: { position: 'hall' } })).toContain('in none of the rooms')
    expect(said({ stairs: { room: 'hall', position: [2, 4] } })).toContain('is in "living", not in "hall"')
    // Up against the wall at which they end.
    const { notes } = addStorey(bungalow, { stairs: { room: 'study', position: [9.4, 6.2], rotation: 270 } })
    expect(notes.join('\n')).toContain('nobody gets up there from that place')
  })

  test('a low storey: the roof begins at its floor at least, and goes up with the next one', () => {
    const low = { ...bungalow, roofs: bungalow.roofs.map((roof) => (roof.id === 'main-roof' ? { ...roof, eaves: 0.3 } : roof)) } // prettier-ignore
    const one = applyOps(low, addStorey(low, { height: 1.8, stairs: false }).ops).house
    expect(one.roofs[0]!.eaves).toBeCloseTo(floorElevation(one, one.floors[1]!.id))
    const two = applyOps(one, addStorey(one, { height: 2.5, stairs: false }).ops).house
    expect(two.roofs[0]!.eaves).toBeGreaterThanOrEqual(floorElevation(two, two.floors[2]!.id))
  })

  test('an L around a garage: its roof is not over the L', () => {
    const base = blankHouse('x', { floor: 'g', room: 'r' })
    const [floor, roof] = [base.floors[0]!, base.roofs[0]!]
    const ell: P2[] = [[0, 0], [8, 0], [8, 3], [3, 3], [3, 8], [0, 8]] // prettier-ignore
    const wall = (from: P2, to: P2, i: number) => ({ ...floor.walls[1]!, id: `w${i}`, from, to, openings: [] })
    const around = (outline: P2[], n: number) =>
      outline.map((p, i) => wall(p, outline[(i + 1) % outline.length]!, n + i))
    const house: House = {
      ...base,
      floors: [{ ...floor, walls: [...around(ell, 0), ...around(rect(3, 3, 8, 8), 10).slice(1, 3)], rooms: [{ ...floor.rooms[0]!, id: 'ell', outline: ell }, { ...floor.rooms[0]!, id: 'garage', outline: rect(3, 3, 8, 8) }] }], // prettier-ignore
      roofs: [
        { ...roof, id: 'wing', type: 'flat', rect: [-0.15, -0.15, 8.15, 3.15] },
        { ...roof, id: 'other', type: 'flat', rect: [-0.15, 3.15, 3.15, 8.15] },
        { ...roof, id: 'low', type: 'flat', rect: [3.15, 3.15, 8.15, 8.15], overhang: 0 },
      ],
      objects: [{ id: 'vane', type: 'custom', position: [3.3, 5], rotation: 0, lift: 2.8, parts: [{ shape: 'box', size: [0.2, 0.2, 1], surface: 'wood' }] }], // prettier-ignore
    }
    const { house: after } = applyOps(house, addStorey(house, { over: ['ell'], stairs: false }).ops)
    expect(after.roofs.map(({ eaves }) => eaves > 3)).toEqual([true, true, false])
    // It stands on the garage, within the overhang of the roof beside that.
    expect(after.objects[0]!.lift).toBe(2.8)
  })

  test('windows that nearly touch, and a cellar under a flat', () => {
    const near = structuredClone(bungalow)
    const wall = near.floors[0]!.walls[0]!
    wall.openings = [1.006, 2.012].map((at, i) => ({ ...wall.openings[0]!, id: `near-${i}`, width: 1.005, at }))
    expect(why(() => applyOps(near, addStorey(near, { stairs: false }).ops))).toBe('it works')
    const cellar = { ...bungalow.floors[0]!, id: 'cellar', elevation: -2.6, height: 2.3, walls: [], rooms: [] }
    const flat = {
      ...bungalow,
      floors: [cellar, { ...bungalow.floors[0]!, elevation: 0.15 }],
      building: { storey: 0, storeys: 2 },
    }
    expect(said({ stairs: false }, flat)).toBe('it works')
    expect(said({ stairs: false }, { ...flat, building: { storey: 1, storeys: 2 } })).toContain('only 2 storeys')
  })
})

test('on a home from a style', async () => {
  const { house } = await growHouse({ from: 'crooked', seed: 3 })
  const { after, floor, stairs } = add(house!)
  expect(after.floors).toHaveLength(house!.floors.length + 1)
  expect(findWay(after, stairs.id, floor.rooms[0]!.id)).not.toHaveProperty('why')
}, 20_000)

test('a roof beside the house that only just reaches over it stays where it is', () => {
  const house = blankHouse('Test', { floor: 'Ground', room: 'Main' })
  const [floor] = house.floors
  const box = ([w, s, e, n]: number[]) => [[w, s], [e, s], [e, n], [w, n]] as P2[] // prettier-ignore
  const walls = (id: string, outline: P2[]) =>
    outline.map((from, i) => {
      const to = outline[(i + 1) % 4]!
      return { id: `${id}-${i}`, from, to, thickness: 0.3, exterior: true, openings: [] }
    })
  const [main, annex] = [box([0, 3.6, 10, 11.6]), box([10, 3.6, 13, 5.6])]
  const [room] = floor!.rooms
  floor!.walls = [...walls('m', main), ...walls('a', annex)]
  floor!.rooms = [{ ...room!, id: 'main', outline: main }, { ...room!, id: 'annex', name: 'Annex', outline: annex }] // prettier-ignore
  const [roof] = house.roofs
  house.roofs = [
    { ...roof!, id: 'main-roof', rect: [-0.4, 3.2, 10.4, 12] },
    {
      id: 'annex-roof',
      type: 'flat',
      rect: [9.55, 3.2, 13, 6],
      eaves: roof!.eaves,
      overhang: 0,
      items: [],
    } as House['roofs'][number],
  ]
  const { ops } = addStorey(house, { over: 'main', stairs: false })
  expect(JSON.stringify(ops)).toContain('main-roof')
  expect(JSON.stringify(ops)).not.toContain('annex-roof')
})
