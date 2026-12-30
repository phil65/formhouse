import { expect, test } from 'bun:test'
import { GERMAN } from '../src/de'
import { restSpot, sinkOf } from '../src/house/catalog'
import { isOver } from '../src/house/rests'
import {
  applyOps,
  bench,
  checkProp,
  fillProps,
  freezeHouse,
  type House,
  type HouseObject,
  liftOf,
  names,
  objectSize,
  powerOf,
  restNamed,
  topOf,
  validateHouse,
  wattsOf,
} from '../src/index'

function room(): House {
  const house = bench()
  house.floors[0]!.rooms = [
    {
      id: 'one',
      name: 'Room',
      floor: 'tiles',
      walls: 'plaster',
      outline: [
        [0, 0],
        [5, 0],
        [5, 4],
        [0, 4],
      ],
    },
  ]
  return house
}

function piece(id: string, from: string, x: number): HouseObject {
  return { type: 'custom', id, from, floor: 'bench', position: [x, 2], rotation: 0 }
}

test('the piece says what it does, whatever the file, the look or the name', async () => {
  const home = room()
  home.look = { kinds: { thing: 'mine.prop.ts' } }
  const text = `export default () => ({ as: 'stove', parts: [part('plate', { shape: 'box', size: [0.6, 0.6, 0.9], surface: 'iron' })] })`
  const files = { 'mine.prop.ts': text }
  home.objects = [
    { ...piece('a', 'thing', 1), circuit: 'main' },
    { ...piece('b', 'fridge', 2), name: 'Pantry' },
    { ...piece('c', 'washer', 3), outlet: 'plug' },
    { id: 'plug', type: 'socket', floor: 'bench', position: [2, 2.4], rotation: 0 },
  ]
  home.circuits = [{ id: 'main', name: 'Cooker', phases: 3, fuse: 16, wire: 2.5 }]
  const filled = await fillProps(home, files)
  const frozen = await freezeHouse(home, files)
  expect([...filled.problems, ...frozen.problems, ...validateHouse(frozen.house)]).toEqual([])
  for (const house of [filled.house, frozen.house]) {
    const { devices, circuits } = powerOf(house)
    expect(devices.get('a')).toMatchObject({ watts: 10000, outlet: 'a' })
    expect(circuits[0]?.load).toBe(10000)
    expect(devices.get('b')).toMatchObject({ watts: 120, outlet: 'plug' })
    expect(devices.get('c')).toMatchObject({ watts: 2200, outlet: 'plug' })
    expect(wattsOf({ ...house.objects[0]!, power: 0 })).toEqual({ watts: 0, guessed: false })
    expect(names(house, GERMAN).get('a')).toBe('Herd')
    expect(names(house, GERMAN).get('b')).toBe('Pantry')
  }
  expect(home.objects[0]).not.toHaveProperty('as')
  expect(wattsOf({ type: 'custom', as: 'basin', name: 'Fridge' }).watts).toBe(0)
  const bad = await checkProp(text.replace('stove', 'stovve'))
  expect(bad.problems[0]?.message).toContain('as needs a catalog type')
})

test('a stretched replacement can put its sink on the left', () => {
  const base: HouseObject = {
    id: 'unit',
    type: 'custom',
    as: 'kitchen',
    position: [0, 0],
    rotation: 0,
    size: [2, 0.6, 0.9],
    parts: [
      {
        name: 'worktop',
        rest: true,
        shape: 'box',
        size: [1, 0.6, 0.9],
        surface: 'wood',
        cut: [{ shape: 'box', at: [-0.2, 0, 0.7], size: [0.3, 0.4, 0.3] }],
      },
    ],
  }
  const sink = sinkOf(objectSize(base), base.parts)
  expect(sink.at).toBeCloseTo(-0.4)
  expect(sink.width).toBeCloseTo(0.6)
  const top = restNamed(base)!
  expect(isOver(base, top, [-0.4, 0])).toBe(false)
  expect(isOver(base, top, [0.46, 0])).toBe(true)
  expect(restSpot(base, [0.35, 0.25])[0]).toBeCloseTo(0.46)
})

test.each([true, false])('the worktop is beside the sink, with wall cupboards %s', async (upper) => {
  const home = room()
  home.objects = [{ ...piece('unit', 'sinkunit', 2), options: { width: 0.8, upper } }]
  const { of } = await fillProps(home, {})
  const { house: written } = applyOps(
    home,
    [{ op: 'add', id: 'cup', type: 'candles', size: [0.18, 0.1, 0.2], place: { on: 'unit' } }],
    undefined,
    { props: of },
  )
  expect(written.objects[0]).not.toHaveProperty('as')
  const { house } = await fillProps(written, {})
  const base = house.objects[0]!
  const cup = house.objects[1]!
  const sink = sinkOf(objectSize(base))
  expect(Math.abs(cup.position[0] - 2 - sink.at)).toBeGreaterThan(sink.width / 2 + 0.09)
  expect(liftOf(house, cup)).toBe(upper ? 0.92 : 0.9)
  expect(topOf(house, base)).toBe(restNamed(base, 'worktop')!.height)
  if (upper) expect(restNamed(base, 'cupboards')?.height).toBe(2.1)
})
