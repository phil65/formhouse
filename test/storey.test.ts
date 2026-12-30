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

test('on a home from a style', async () => {
  const { house } = await growHouse({ from: 'crooked', seed: 3 })
  const { after, floor, stairs } = add(house!)
  expect(after.floors).toHaveLength(house!.floors.length + 1)
  expect(findWay(after, stairs.id, floor.rooms[0]!.id)).not.toHaveProperty('why')
}, 20_000)
