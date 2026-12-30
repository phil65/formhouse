import { beforeEach, expect, test } from 'bun:test'
import * as THREE from 'three'
import { poseOf, resolve } from '../src/build/poses'
import { floorElevation, roomAt } from '../src/house/plan'
import type { House, View } from '../src/house/schema'
import type { ViewTarget } from '../src/agent/tools'
import { Cameras, type Mode } from '../src/view/cameras'
import { sees } from '../src/view/sees'
import type { Stage } from '../src/view/stage'
import { testHouse } from './house'

const SIZE = { left: 0, top: 0, width: 800, height: 600 }

/** As much of a canvas as the camera touches. */
class Canvas extends EventTarget {
  style = {}
  ownerDocument = new EventTarget()
  clientWidth = SIZE.width
  clientHeight = SIZE.height
  getBoundingClientRect = () => SIZE
  getRootNode = () => new EventTarget()
  setPointerCapture() {}
  releasePointerCapture() {}
}

/** A stage without a graphics card: nothing is built, a ray meets nothing. */
const stageOf = (house: House) => ({
  house,
  sight: 400,
  renderer: { domElement: new Canvas() },
  marks: new THREE.Group(),
  lamp: new THREE.PointLight(),
  hazy: true,
  box: () => null,
  hit: () => null,
  hidden: () => false,
  group: () => new THREE.Group(),
  pose: (target: ViewTarget & { view: View }, aspect: number) => poseOf(house, target, aspect, () => null),
})

let calm = true
Object.assign(globalThis, { matchMedia: () => ({ matches: calm }) })
beforeEach(() => void (calm = true))

function viewer(house = testHouse('en')) {
  const stage = stageOf(house)
  const cameras = new Cameras(stage as unknown as Stage, () => {})
  const heard: string[] = []
  cameras.onMode = (mode) => heard.push(`mode ${mode}`)
  cameras.onView = (view) => heard.push(`view ${view}`)
  cameras.onDrop = (landed) => heard.push(landed ? 'landed' : 'nowhere')
  cameras.resize(SIZE.width, SIZE.height)
  cameras.show({ view: 'outside' })
  heard.length = 0
  /** So many frames, or until nothing moves. */
  const run = (frames = 2000) => {
    let now = performance.now()
    for (let i = 0; i < frames && cameras.tick((now += 16), 0.016); i++);
  }
  return { cameras, stage, heard, run }
}
const key = (code: string, more = {}) =>
  ({ code, key: code === 'Plus' ? '+' : code, ctrlKey: false, metaKey: false, altKey: false, ...more }) as KeyboardEvent
/** From where the camera looks at what it turns around: to the east, up, to the south. */
const side = ({ camera, controls }: Cameras) => camera.position.clone().sub(controls.target).normalize()

test('from every side and every corner', () => {
  const { cameras } = viewer()
  for (const [from, x, z] of [
    ['north', 0, -1],
    ['north-east', 1, -1],
    ['east', 1, 0],
    ['south-east', 1, 1],
    ['south', 0, 1],
    ['south-west', -1, 1],
    ['west', -1, 0],
    ['north-west', -1, -1],
  ] as const) {
    cameras.show({ view: 'outside', from })
    const at = side(cameras)
    expect(new THREE.Vector2(at.x, at.z).normalize().dot(new THREE.Vector2(x, z).normalize()), from).toBeGreaterThan(
      0.96,
    )
    // The dollhouse comes to the same corner.
    if (!x || !z) continue
    cameras.show({ mode: 'dollhouse', view: 'ground', from })
    const slant = side(cameras)
    expect([Math.sign(slant.x), Math.sign(slant.z)], from).toEqual([x, z])
    cameras.setMode('free')
  }
})

test('each way of looking has its lens, and a floor plan is one of a floor', () => {
  const { cameras, stage, heard } = viewer()
  cameras.show({ mode: 'plan' })
  expect(cameras.current.view).toBe('ground')
  expect(heard.at(-1)).toBe('view ground')
  expect(side(cameras).y).toBeCloseTo(1)
  const { fov } = cameras.camera
  expect(stage.hazy).toBe(false)
  expect(cameras.look).toMatchObject({ view: 'ground', underlays: true })
  // The floors go by the arrows, the way of looking stays.
  expect(cameras.press(key('ArrowUp'))).toBe(true)
  expect([cameras.current.view, cameras.mode]).toEqual(['upper', 'plan'])
  cameras.show({ mode: 'dollhouse' })
  expect([cameras.current.view, cameras.camera.fov > fov]).toEqual(['upper', true])
  cameras.setMode('free')
  expect(cameras.camera.fov).toBeGreaterThan(30)
  expect(stage.hazy).toBe(true)
})

test('into a room, through the doors with the keys, and out again', () => {
  const { cameras, stage, run } = viewer()
  cameras.show({ mode: 'plan' })
  cameras.show({ mode: 'walk', focus: 'bedroom' })
  const upper = stage.house.floors.find((f) => f.id === 'upper')!
  expect(roomAt(upper, cameras.standing!.position)!.id).toBe('bedroom')
  expect(cameras.look).toMatchObject({ view: 'outside', room: 'upper', lit: true })
  run()
  expect(cameras.camera.position.y).toBeCloseTo(floorElevation(stage.house, 'upper') + 1.62)
  expect(cameras.controls.enabled).toBe(false)
  const { x, z } = cameras.camera.position
  expect(cameras.press(key('KeyW'))).toBe(true)
  run(5)
  cameras.release(key('KeyW'))
  run()
  expect(Math.hypot(cameras.camera.position.x - x, cameras.camera.position.z - z)).toBeGreaterThan(0.1)
  // Not for the camera: somebody may want to copy, or go to the next field.
  expect(cameras.press(key('KeyW', { ctrlKey: true }))).toBe(false)
  expect(cameras.press(key('Tab'))).toBe(false)
  cameras.leave()
  expect([cameras.mode, cameras.current.view, cameras.controls.enabled]).toEqual(['plan', 'upper', true])
})

test('the figure stands where it is dropped, but not in the sky', () => {
  const { cameras, stage, heard, run } = viewer()
  cameras.show({ view: 'ground', from: 'above' })
  heard.length = 0
  const middle = { clientX: 400, clientY: 300 }
  // Nothing in hand yet.
  cameras.drop(middle)
  expect(cameras.aim(middle)).toBe(false)
  expect(heard).toEqual([])
  calm = false
  cameras.placing = true
  expect(cameras.aim(middle)).toBe(true)
  cameras.drop(middle)
  expect(heard).toEqual(['mode walk', 'landed'])
  heard.length = 0
  expect([cameras.mode, cameras.falling, cameras.placing, cameras.standing]).toEqual(['walk', true, false, null])
  run()
  expect(cameras.falling).toBe(false)
  expect(cameras.standing!.floor).toBe('ground')
  // Who listens has heard of the walk already.
  expect(heard).toEqual(['view ground'])
  // From the garden one looks up into the sky.
  cameras.setMode('free')
  cameras.placing = true
  cameras.camera.position.set(5, 1, 20)
  cameras.camera.lookAt(5, 1, 0)
  cameras.camera.updateMatrixWorld()
  heard.length = 0
  cameras.drop({ clientX: 400, clientY: 5 })
  expect(heard).toEqual(['nowhere'])
  expect(cameras.placing).toBe(true)
  expect(stage.marks.children).toHaveLength(1)
})

test('Escape on the way down leads back, a wish for something else lands first', () => {
  const { cameras, run } = viewer()
  calm = false
  const fall = () => {
    cameras.show({ mode: 'dollhouse', view: 'ground' })
    run()
    cameras.placing = true
    cameras.drop({ clientX: 400, clientY: 300 })
    run(10)
    expect(cameras.falling).toBe(true)
  }
  fall()
  cameras.leave()
  expect([cameras.falling, cameras.mode, cameras.camera.fov]).toEqual([false, 'dollhouse', 11])
  fall()
  cameras.show({ view: 'upper' })
  expect([cameras.falling, cameras.mode, cameras.standing!.floor]).toEqual([false, 'walk', 'upper'])
})

test('a flight takes its time, unless one wants no motion', () => {
  const { cameras, run } = viewer()
  const before = cameras.camera.position.clone()
  calm = false
  cameras.show({ view: 'outside', from: 'north' })
  expect(cameras.camera.position.distanceTo(before)).toBe(0)
  run()
  const { position } = poseOf(testHouse('en'), resolve(testHouse('en'), { from: 'north' }), 4 / 3, () => null)
  expect(cameras.camera.position.distanceTo(position)).toBeLessThan(0.01)
  calm = true
  cameras.show({ view: 'outside', from: 'south' })
  expect(cameras.camera.position.z).toBeGreaterThan(0)
})

test('while a thing is dragged the camera keeps still, whatever happens meanwhile', () => {
  const { cameras } = viewer()
  cameras.held = true
  for (const mode of ['plan', 'walk', 'free'] satisfies Mode[]) {
    cameras.setMode(mode)
    expect(cameras.controls.enabled, mode).toBe(false)
  }
  cameras.held = false
  expect(cameras.controls.enabled).toBe(true)
})

test('whoever asks right after a wish hears of what was wished for, not of the way there', () => {
  const { cameras, stage } = viewer()
  const seen = () => sees(stage as unknown as Stage, cameras.eyes)
  calm = false
  cameras.show({ mode: 'plan', view: 'upper' })
  cameras.show({ mode: 'walk', focus: 'bedroom' })
  expect(seen()).toStartWith('they stand in bedroom at eye level')
  expect(cameras.camera.position.y).toBeCloseTo(floorElevation(stage.house, 'upper') + 1.62)
  expect(stage.lamp.intensity).toBeGreaterThan(0)
  // The light is in the next room at once, too.
  const lamp = stage.lamp.position.clone()
  cameras.show({ focus: 'bath' })
  expect(seen()).toStartWith('they stand in bath')
  expect(stage.lamp.position.distanceTo(lamp)).toBeGreaterThan(1)
  cameras.show({ mode: 'free', view: 'outside' })
  cameras.show({ from: 'north' })
  expect(seen()).toStartWith('seen from the north,')
})

test('another way of looking at something else is one step, not two', () => {
  const { cameras, heard, run } = viewer()
  calm = false
  cameras.show({ mode: 'dollhouse', view: 'ground', from: 'north-east' })
  expect(heard).toEqual(['mode dollhouse', 'view ground'])
  // There at once: a flight between lenses would make dizzy.
  const { x, z } = side(cameras)
  expect([Math.sign(x), Math.sign(z)]).toEqual([1, -1])
  cameras.placing = true
  cameras.drop({ clientX: 400, clientY: 300 })
  run(5)
  // "They should walk", while they are on their way down: where they wanted to.
  const spot = { ...cameras.eyes.target }
  cameras.show({ mode: 'walk' })
  expect([cameras.falling, cameras.standing!.floor]).toEqual([false, 'ground'])
  expect(Math.hypot(cameras.standing!.position[0] - spot.x, cameras.standing!.position[1] + spot.z)).toBeLessThan(3)
})

test('on a floor without rooms one stands outside, and everybody knows', () => {
  const house = testHouse('en')
  house.floors[1]!.rooms = []
  const { cameras, heard } = viewer(house)
  cameras.show({ mode: 'walk', view: 'upper' })
  expect([cameras.standing!.floor, cameras.current.view, heard.at(-1)]).toEqual([undefined, 'outside', 'view outside'])
})

test('a second finger does not end the look around of the first', () => {
  const { cameras, stage } = viewer()
  cameras.show({ mode: 'walk', view: 'ground' })
  const touch = (type: string, pointerId: number, clientX: number, more = {}) =>
    stage.renderer.domElement.dispatchEvent(
      Object.assign(new Event(type), {
        pointerId,
        clientX,
        clientY: 300,
        isPrimary: pointerId === 1,
        button: 0,
        ...more,
      }),
    )
  const looks = () => {
    cameras.tick(0, 0)
    return cameras.camera.getWorldDirection(new THREE.Vector3())
  }
  const before = looks()
  touch('pointerdown', 1, 400)
  touch('pointerdown', 2, 100)
  touch('pointerup', 2, 100)
  touch('pointermove', 1, 200)
  const after = looks()
  expect(after.angleTo(before)).toBeGreaterThan(0.1)
  touch('pointerup', 1, 200)
  touch('pointerdown', 1, 200, { button: 2 })
  touch('pointermove', 1, 400)
  expect(looks().angleTo(after)).toBeCloseTo(0)
})

test('another shape of the picture on the way somewhere: the camera goes on to there', () => {
  const there = (meanwhile: boolean) => {
    calm = true
    const { cameras, run } = viewer()
    calm = false
    cameras.show({ view: 'ground' })
    run(meanwhile ? 5 : undefined)
    cameras.resize(SIZE.width, SIZE.height, 300)
    cameras.refit(SIZE.width / SIZE.height)
    run()
    return cameras.camera.position
  }
  expect(there(true).distanceTo(there(false))).toBeLessThan(0.01)
})

test('on a walk nobody is taken from the room in which something got another color', () => {
  const { cameras } = viewer()
  cameras.show({ mode: 'walk', focus: 'bedroom' })
  const place = () => [...cameras.standing!.position]
  const before = place()
  cameras.reveal('bedroom')
  expect(place()).toEqual(before)
  cameras.reveal('bath')
  expect(place()).not.toEqual(before)
})
