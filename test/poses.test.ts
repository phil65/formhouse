import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { withTrack } from '../src/agent/moves'
import type { ViewTarget } from '../src/agent/tools'
import type { HouseObject, P2, P3 } from '../src/house/schema'
import { boundsOf, placeObject, roomBox } from '../src/build/placing'
import { fitting, fly, poseOf, resolve } from '../src/build/poses'
import { blankFlat } from '../src/house/blank'
import { CATALOG } from '../src/house/catalog'
import { floorElevation, innerPoint } from '../src/house/plan'
import { Moves } from '../src/view/moves'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { buildStructure } from '../src/build/structure'
import { testHouse } from './house'

const house = testHouse('en')
const boxAt = ([x, y, z]: P3, size = 1) =>
  new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, z, -y), new THREE.Vector3(size, size, size))

test('a target gets the view that shows it, else the one there is', () => {
  const viewOf = (target: Parameters<typeof resolve>[1]) => resolve(house, target, 'upper').view
  expect(viewOf({})).toBe('upper')
  expect(viewOf({ focus: 'sofa' })).toBe('ground')
  expect(viewOf({ focus: 'bath' })).toBe('upper')
  expect(viewOf({ focus: 'apple-tree' })).toBe('outside')
  expect(viewOf({ focus: 'apple-tree', eyes: 'sofa' })).toBe('ground')
  expect(viewOf({ focus: 'sofa', view: 'outside' })).toBe('outside')
  // An outer wall is seen from outside, but not that of a cellar.
  const [ground] = house.floors
  const walls = ground!.walls.map((wall) => ({ ...wall, id: `c-${wall.id}`, openings: [] }))
  const deep = {
    ...house,
    floors: [{ ...ground!, id: 'cellar', elevation: -2.3, height: 2.2, walls }, ...house.floors],
  }
  const seen = ['g-south', 'front-door', 'c-g-south'].map((focus) => resolve(deep, { focus }).view)
  expect(seen).toEqual(['outside', 'outside', 'cellar'])
})

test('the camera stands where one asks for it, and far enough away', () => {
  const none = () => null
  const south = poseOf(house, { view: 'outside', from: 'south' }, 4 / 3, none)
  const north = poseOf(house, { view: 'outside', from: 'north' }, 4 / 3, none)
  expect(south.position.z).toBeGreaterThan(south.target.z)
  expect(north.position.z).toBeLessThan(north.target.z)
  const above = poseOf(house, { view: 'ground', from: 'above' }, 4 / 3, none)
  expect(above.position.y - above.target.y).toBeGreaterThan(10)
  // A narrow picture needs more distance.
  const narrow = poseOf(house, { view: 'ground', from: 'above' }, 0.5, none)
  expect(narrow.position.y).toBeGreaterThan(above.position.y)
  expect(fitting(0.5)).toBeGreaterThan(fitting(1))
  // Something small isn't looked at from so near that nobody sees where it is.
  const cup = poseOf(house, { view: 'ground', focus: 'cup' }, 1, () => boxAt([2, 2, 1], 0.1))
  expect(cup.position.distanceTo(cup.target)).toBeCloseTo(6.5)
  // On the sofa one sits.
  const seated = poseOf(house, { view: 'ground', eyes: 'sofa', focus: 'cat' }, 1, () => boxAt([4, 4, 0.5]))
  expect(seated.position.y).toBeCloseTo(0.15 + 1.15)
  expect(seated.target.toArray()).toEqual([4, 0.5, -4])
})

test('who sits high up on a stand has the eyes there', () => {
  const chair = { ...house.objects.find(({ id }) => id === 'chair-1')!, id: 'seat', lift: 8.5, position: [60, 9] as P2 }
  const { floor: _, ...outside } = chair
  const eyes = (object: HouseObject) =>
    poseOf({ ...house, objects: [object] }, { view: 'outside', eyes: object.id }, 1, () => null).position.toArray()
  expect(eyes(outside)).toEqual([60, 8.5 + 1.15, -9])
  // Beside it one stands up there, too; before a shelf or under a lamp on the floor.
  expect(eyes({ ...outside, type: 'plant' })[1]).toBeCloseTo(8.5 + 1.6)
  expect(eyes({ ...outside, type: 'plant', lift: 1.2 })[1]).toBeCloseTo(1.6)
  expect(eyes({ ...house.objects.find(({ type }) => type === 'pendant')! })[1]).toBeCloseTo(0.15 + 1.6)
})

test("from a place of its own the camera looks at a thing, also at one that isn't shown", () => {
  const at: P3 = [1, 2, 3]
  const pose = (target: ViewTarget, boxOf = () => null as THREE.Box3 | null) => {
    const { position, target: goal } = poseOf(house, target, 1, boxOf)
    expect(position.toArray()).toEqual([1, 3, -2])
    return goal.toArray().map((value) => Math.round(value * 100) / 100)
  }
  expect(pose({ at, look: [4, 5, 6] })).toEqual([4, 6, -5])
  expect(pose({ at, focus: 'sofa' }, () => boxAt([4, 4, 0.5]))).toEqual([4, 0.5, -4])
  const [x, , y] = pose({ at, view: 'upper', focus: 'sofa' })
  expect([x, -y!]).toEqual(house.objects.find(({ id }) => id === 'sofa')!.position)
  expect(pose({ at, focus: 'house' })[1]).toBeGreaterThan(2)
})

test('a flight goes around the house and arrives', () => {
  const pose = (x: number) => ({ position: new THREE.Vector3(x, 0, 0), target: new THREE.Vector3() })
  const flight = { from: pose(-10), to: { ...pose(0), position: new THREE.Vector3(0, 0, 10) }, start: 1000 }
  const [camera, target] = [new THREE.PerspectiveCamera(), new THREE.Vector3()]
  expect(fly(flight, 1450, camera, target)).toBe(true)
  expect(camera.position.distanceTo(target)).toBeCloseTo(10)
  expect(fly(flight, 1900, camera, target)).toBe(false)
  expect(camera.position.toArray()).toEqual([0, 0, 10])
})

test('what is on its way is seen on the floor where it is', () => {
  const motion = withTrack(house, undefined, 'chair-1', [{ at: [2, 2] }, { at: [3.6, 2] }], 0)
  const group = new THREE.Group()
  const moves = new Moves(house, motion, [])
  moves.time = 100
  moves.carry(house, 'ground', () => group)
  expect(group.visible).toBe(true)
  expect(group.position.x).toBeCloseTo(3.6)
  expect(group.position.z).toBeCloseTo(-2)
  moves.carry(house, 'upper', () => group)
  expect(group.visible).toBe(false)
  moves.dispose()
})

test('a way ends when its thing is taken out of the house, and takes its new size', () => {
  const motion = withTrack(house, undefined, 'chair-1', [{ at: [2, 2] }, { at: [3.6, 2] }], 0)
  const moves = new Moves(house, motion, [])
  const width = () => {
    const [lines] = moves.outlines
    lines!.geometry.computeBoundingBox()
    return lines!.geometry.boundingBox!.getSize(new THREE.Vector3()).x
  }
  const before = width()
  expect(moves.follow(house)).toBe(true)
  expect(width()).toBe(before)
  const larger = house.objects.map((o) => (o.id === 'chair-1' ? { ...o, size: [2, 0.5, 0.9] as P3 } : o))
  expect(moves.follow({ ...house, objects: larger })).toBe(true)
  expect(width()).toBeCloseTo(2)
  expect(moves.follow({ ...house, objects: house.objects.filter((o) => o.id !== 'chair-1') })).toBe(false)
  expect(moves.follow({ ...house, floors: house.floors.slice(1) })).toBe(false)
  moves.dispose()
})

test('a thing is put on its floor, on the terrace or under the ceiling', () => {
  const placed = (id: string, more: object = {}) => {
    const group = new THREE.Group()
    const object = { ...house.objects.find((o) => o.id === id)!, ...more }
    placeObject(house, object, group)
    return { group, object }
  }
  const { group, object } = placed('sofa', { floor: 'upper', rotation: 90 })
  expect(group.position.x).toBe(object.position[0])
  expect(group.position.z).toBe(-object.position[1])
  expect(group.position.y).toBeCloseTo(floorElevation(house, 'upper'))
  expect(group.rotation.y).toBeCloseTo(Math.PI / 2)
  const height = house.floors.find((f) => f.id === 'ground')!.height
  expect(placed('sofa', { type: 'pendant', lift: undefined }).group.position.y).toBeCloseTo(
    floorElevation(house, 'ground') + height + (CATALOG['pendant']!.lift ?? 0),
  )
  const terrace = { ...house.scene.zones[0]!, elevation: 0.4 }
  const garden = { ...house, scene: { ...house.scene, zones: [terrace] } }
  const outside = new THREE.Group()
  placeObject(garden, { ...object, floor: undefined, lift: 0, position: innerPoint(terrace.outline) }, outside)
  expect(outside.position.y).toBeCloseTo(0.4)
})

test('a thing called like the terrain or the block around a flat is only itself', () => {
  const flat = blankFlat('Flat', 2, { floor: 'Flat', room: 'Room', stairwell: 'Stairs', balcony: 'Balcony' })
  const materials = new MaterialLibrary(flat)
  const scene = new THREE.Group()
  scene.add(buildStructure(flat, 'outside', materials))
  expect(boundsOf(scene, 'ground')).toBeNull()
  expect(boundsOf(scene, 'building')).toBeNull()
  for (const id of ['ground', 'building']) {
    const object = { id, type: 'chair', position: [2, -9] as [number, number], rotation: 0 }
    const group = buildObject(object, materials, flat.scene)
    placeObject(flat, object, group)
    scene.add(group)
    expect(boundsOf(scene, id)!.getSize(new THREE.Vector3()).length()).toBeLessThan(2)
  }
})

test('a room seen from outside is its part of the house, up to the ceiling', () => {
  const box = roomBox(house, 'study')!
  const ground = floorElevation(house, 'ground')
  expect(box.min.toArray()).toEqual([7, ground, -8])
  expect(box.max.toArray()).toEqual([10, ground + 2.6, -4.5])
  expect(roomBox(house, 'sofa')).toBeNull()
})
