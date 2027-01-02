import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildObject } from '../src/build/objects'
import { MaterialLibrary } from '../src/build/materials'
import { fillProps, validateHouse } from '../src/index'
import type { House, HouseObject, Part } from '../src/house/schema'
import { bench } from '../src/house/workshop'

const bulb = (x: number, glow: Part['glow']): Part => ({
  shape: 'sphere',
  size: [0.2, 0.2, 0.2],
  at: [x, 1, 0.9],
  surface: '#ffcc88',
  glow,
})
const lamp = (parts: Part[], more: Partial<HouseObject> = {}): HouseObject => ({
  id: 'lamp',
  type: 'custom',
  position: [0, 0],
  rotation: 0,
  parts,
  ...more,
})
const evening: House['scene'] = { ...bench().scene, time: 'evening' }
function lights(object: HouseObject, scene = evening) {
  const found: THREE.PointLight[] = []
  buildObject(object, new MaterialLibrary(), scene).traverse((node) => {
    if (node instanceof THREE.PointLight) found.push(node)
  })
  return found
}

test('a number makes one light in the middle of all that have one', () => {
  const [light, ...others] = lights(lamp([bulb(-0.5, 0.5), bulb(0.7, 1.2), bulb(3, true)]))
  expect(others).toEqual([])
  expect(light!.intensity).toBeCloseTo(3.6)
  expect(light!.position.toArray().map((v) => Number(v.toFixed(3)))).toEqual([0.1, 1, -1])
  expect(light!.userData.light).toBe(true)
})

test('what only shines lights nothing, nor does a lamp by day or switched off', () => {
  const lit = [bulb(0, 1)]
  expect(lights(lamp([bulb(0, true)]))).toEqual([])
  expect(lights(lamp(lit), { ...evening, time: 'day' })).toEqual([])
  expect(lights(lamp(lit, { on: false }))).toEqual([])
  expect(lights(lamp(lit, { on: true }), { ...evening, time: 'day' })).toHaveLength(1)
})

test('a light is from 0.1 to 3', () => {
  const house = (glow: unknown) => ({ ...bench(), objects: [lamp([bulb(0, glow as number)], { floor: 'bench' })] })
  expect(validateHouse(house(0.1))).toEqual([])
  for (const glow of [0, 4, 'bright']) expect(validateHouse(house(glow)).join()).toContain('glow')
})

test('metal options take the polished metals by name, other colors do not', async () => {
  const house = (options: Record<string, string>) => ({
    ...bench(),
    objects: [{ id: 'sconce', type: 'custom', from: 'sconce', position: [0, 0], rotation: 0, options }],
  })
  const good = await fillProps(house({ metal: 'brass' }) as never, {})
  expect(good.problems).toEqual([])
  const surfaces = new Set(good.house.objects[0]!.parts!.map(({ surface }) => surface))
  expect(surfaces.has('brass')).toBe(true)
  expect([...surfaces].some((one) => one?.startsWith('metal:brass'))).toBe(false)
  const bad = await fillProps(house({ light: 'brass' }) as never, {})
  expect(bad.problems[0]!.message).toContain('light')
})
