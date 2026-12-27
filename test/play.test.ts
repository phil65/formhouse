import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { buildStructure } from '../src/build/structure'
import { applyOps } from '../src/house/edit'
import { testHouse } from './house'
import { atWalls, distance, straight } from '../src/house/measure'
import type { House, HouseObject, Part } from '../src/house/schema'
import { hoursOf, sunAt, timeOf } from '../src/house/sun'
import { switched, switchOps } from '../src/house/switch'
import { validateHouse } from '../src/house/validate'
import { forBench } from '../src/house/workshop'

const house = testHouse('de')
const lib = new MaterialLibrary(house)
const flip = (from: House, id: string) => applyOps(from, switchOps(from, id)).house
const lamp = house.objects.find((o) => o.type === 'floorlamp')!.id
const lights = (among: House, id: string) => {
  let count = 0
  buildObject(
    among.objects.find((o) => o.id === id)!,
    lib,
    among.scene,
  ).traverse((n) => {
    if (n instanceof THREE.PointLight) count++
  })
  return count
}

test('a lamp goes with the time of day until somebody switches it', () => {
  expect([switched(house, lamp)?.on, lights(house, lamp)]).toEqual([false, 0])
  const on = flip(house, lamp)
  expect([switched(on, lamp)?.on, lights(on, lamp)]).toEqual([true, 1])
  const evening = applyOps(house, [{ op: 'set', id: 'scene', time: 'evening' }]).house
  expect([switched(evening, lamp)?.on, lights(evening, lamp)]).toEqual([true, 1])
  const off = flip(evening, lamp)
  expect([switched(off, lamp)?.on, lights(off, lamp)]).toEqual([false, 0])
  expect(validateHouse(off)).toEqual([])
  // A fire burns by day, a sofa can't be switched.
  expect(switched(house, house.objects.find((o) => o.type === 'fireplace')!.id)?.on).toBe(true)
  expect(switchOps(house, house.objects.find((o) => o.type === 'sofa')!.id)).toEqual([])
})

test('a tv follows the time of day like other lamps until switched', () => {
  const withTv = applyOps(house, [
    { op: 'add', to: 'objects', item: { id: 'telly', type: 'tv', room: 'living' } },
  ]).house
  expect([switched(withTv, 'telly')?.on, lights(withTv, 'telly')]).toEqual([false, 0])
  const evening = applyOps(withTv, [{ op: 'set', id: 'scene', time: 'evening' }]).house
  expect([switched(evening, 'telly')?.on, lights(evening, 'telly')]).toEqual([true, 1])
  const off = flip(evening, 'telly')
  expect([switched(off, 'telly')?.on, lights(off, 'telly')]).toEqual([false, 0])
  const backOn = flip(off, 'telly')
  expect([switched(backOn, 'telly')?.on, lights(backOn, 'telly')]).toEqual([true, 1])
})

test('a lamp from the workshop, and one that is a part of something, can be switched like any other', () => {
  const { id, floor, position, rotation } = house.objects.find((o) => o.id === lamp)!
  const as = (more: Partial<HouseObject>): House => ({
    ...house,
    objects: [{ id, floor, position, rotation, type: 'custom', ...more }],
  })
  const built = as(forBench({ type: 'floorlamp' }))
  expect(built.objects[0]!.parts).toMatchObject([{ shape: 'piece', piece: 'floorlamp' }])
  expect([switched(built, lamp)?.on, lights(built, lamp)]).toEqual([false, 0])
  const on = flip(built, lamp)
  expect([switched(on, lamp)?.on, lights(on, lamp)]).toEqual([true, 1])
  const evening: House = { ...built, scene: { ...built.scene, time: 'evening' } }
  expect([switched(evening, lamp)?.on, lights(evening, lamp)]).toEqual([true, 1])
  const off = flip(evening, lamp)
  expect([switched(off, lamp)?.on, lights(off, lamp)]).toEqual([false, 0])

  // Candles on a designed desk burn by day; a desk with a plant can't be switched.
  const top: Part = { shape: 'box', size: [1, 0.6, 0.7], surface: 'wood' }
  const desk = (piece: string) => as({ parts: [top, { shape: 'piece', piece, at: [0, 0, 0.7] }] })
  expect(switched(desk('candles'), lamp)?.on).toBe(true)
  expect(switched(desk('plant'), lamp)).toBeUndefined()
})

test('doors open and shut', () => {
  const doors = house.floors.flatMap((f) => f.walls.flatMap((w) => w.openings.map((o) => ({ o, w }))))
  const boxOf = (among: House, id: string) => {
    const group = buildStructure(among, 'outside', lib).getObjectByName(id)!
    return new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3())
  }
  for (const type of ['door', 'glassdoor', 'garage'] as const) {
    const { o } = doors.find((d) => d.o.type === type && d.w.exterior)!
    const open = flip(house, o.id)
    expect(switched(open, o.id)).toEqual({ kind: 'door', on: true })
    // Wide open it reaches into the room (a sliding one only behind the other pane).
    const [before, after] = [boxOf(house, o.id), boxOf(open, o.id)]
    if (type !== 'glassdoor') expect(Math.min(after.x, after.z)).toBeGreaterThan(Math.min(before.x, before.z) + 0.05)
    expect(
      flip(open, o.id)
        .floors[0]!.walls.flatMap((w) => w.openings)
        .find((x) => x.id === o.id)!.open,
    ).toBe(false)
  }
  expect(switched(house, doors.find((d) => d.o.type === 'window')!.o.id)).toBeUndefined()
})

test('measuring counts from the wall and along the house', () => {
  const floor = house.floors[0]!
  const [west, z] = [floor.walls.find((w) => w.from[0] === 0 && w.to[0] === 0)!, 0.15]
  const face = west.thickness / 2
  expect(atWalls(house, floor.id, [face + 0.1, 1.5, z])[0]).toBeCloseTo(face)
  expect(atWalls(house, floor.id, [face + 0.5, 1.5, z])[0]).toBeCloseTo(face + 0.5)
  expect(atWalls(house, undefined, [face + 0.1, 1.5, z])[0]).toBeCloseTo(face + 0.1)
  expect(straight([0, 0, 0], [4, 0.1, 0.2])).toEqual([4, 0, 0])
  expect(straight([0, 0, 0], [0.05, 0.1, 2.4])).toEqual([0, 0, 2.4])
  expect(straight([0, 0, 0], [3, 4, 0])).toEqual([3, 4, 0])
  expect(distance([0, 0, 0], [3, 4, 0])).toBe(5)
})

test('the sun is where it should be', () => {
  const at = (month: number, hour: number) => {
    const [east, north, up] = sunAt({ month, hour })
    return {
      height: (Math.asin(up) * 180) / Math.PI,
      from: ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360,
    }
  }
  // Middle of Germany: 62° at noon in June, about 16° in December; it rises in the north-east in summer.
  expect(at(6, 13.33).height).toBeCloseTo(62.3, 0)
  expect(at(6, 13.33).from).toBeCloseTo(180, 0)
  expect(at(12, 12.33).height).toBeCloseTo(15.7, 0)
  expect(at(6, 6).from).toBeLessThan(80)
  expect(at(12, 15).from).toBeGreaterThan(210)
  expect(timeOf({ month: 6, hour: 21 })).toBe('day')
  expect(timeOf({ month: 12, hour: 17 })).toBe('evening')
  expect(timeOf({ month: 12, hour: 21 })).toBe('night')
  expect(hoursOf('evening', 10)).toBe('18.3 to 19.2')
  expect(hoursOf('night', 6)).toBe('22.6 to 24')
  // Months that go by, as in a film: from one day to the next the sun never jumps.
  const up = (month: number) => (Math.asin(sunAt({ month, hour: 17 })[2]) * 180) / Math.PI
  for (let month = 1; month < 12.9; month += 0.03) expect(Math.abs(up(month + 0.03) - up(month))).toBeLessThan(1)
  const sunny = applyOps(house, [{ op: 'set', id: 'scene', sun: { month: 12, hour: 21 } }]).house
  expect(sunny.scene.time).toBe('night')
  // The buttons for the time of day bring the usual light back.
  expect(applyOps(sunny, [{ op: 'set', id: 'scene', time: 'day' }]).house.scene.sun).toBeUndefined()
  expect(() => applyOps(house, [{ op: 'set', id: 'scene', sun: { month: 13, hour: 2 } }])).toThrow('month')
})
