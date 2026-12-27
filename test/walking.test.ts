import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { bounds, floorElevation, pointInPolygon } from '../src/house/plan'
import type { P2 } from '../src/house/schema'
import { dropAt, standIn, standNear, startAt } from '../src/house/walk'
import { Descent, EYE_FOV } from '../src/view/descent'
import { EYES, Walk } from '../src/view/walk'
import { testHouse } from './house'

const house = testHouse('en')
const stairs = house.objects.find((o) => o.type === 'stairs')!
const STILL = { ahead: 0, aside: 0, turn: 0 }

/** Frame by frame until nothing moves any more. */
function arrive(walk: Walk): number[] {
  const eyes = [walk.eyes]
  for (let i = 0; i < 2000 && walk.stride(house, 1 / 60, STILL); i++) eyes.push(walk.eyes)
  return eyes
}

test('a tap on the stairs leads up, another one down again', () => {
  const walk = new Walk(dropAt(house, 'ground', [stairs.position[0], stairs.position[1] - 2.2])!)
  expect(walk.climb(house, stairs)).toBe(true)
  const up = arrive(walk)
  expect(walk.floor).toBe('upper')
  expect(walk.eyes).toBeCloseTo(floorElevation(house, 'upper') + EYES)
  // Softly: never more than a few centimetres from one picture to the next.
  expect(Math.max(...up.slice(1).map((y, i) => Math.abs(y - up[i]!)))).toBeLessThan(0.1)
  expect(walk.climb(house, stairs)).toBe(true)
  arrive(walk)
  expect(walk.floor).toBe('ground')
})

test('keys go the way one looks, and end the way to a goal', () => {
  const start = startAt(house, undefined)
  const walk = new Walk({ ...start, facing: [start.position[0], start.position[1] + 5] })
  walk.goTo([start.position[0] - 3, start.position[1]])
  walk.stride(house, 0.1, { ...STILL, ahead: 1 })
  expect(walk.position[0]).toBeCloseTo(start.position[0])
  expect(walk.position[1]).toBeCloseTo(start.position[1] + 0.24)
  // Let go, one stands.
  expect(walk.stride(house, 0.1, STILL)).toBe(false)
  // A quarter to the right, then ahead: to the east.
  walk.turnHead(Math.PI / 2, 0)
  const [x] = walk.position
  walk.stride(house, 0.1, { ...STILL, ahead: 1 })
  expect(walk.position[0]).toBeCloseTo(x + 0.24)
  // Slantwise nobody is faster.
  const before = walk.position
  walk.stride(house, 0.1, { ahead: 1, aside: 1, turn: 0 })
  expect(Math.hypot(walk.position[0] - before[0], walk.position[1] - before[1])).toBeCloseTo(0.24)
})

test('against a wall one stops instead of walking on for ever', () => {
  const walk = new Walk({ position: [3, -3], floor: undefined, height: 0, facing: [3, 0] })
  walk.goTo([3, 4])
  arrive(walk)
  expect(walk.floor).toBeUndefined()
  expect(walk.position[1]).toBeLessThan(-0.3)
})

test('in every room one stands at its side and looks across it', () => {
  for (const floor of house.floors) {
    for (const room of floor.rooms) {
      const spot = standIn(house, floor, room)!
      expect(spot.floor, room.id).toBe(floor.id)
      expect(pointInPolygon(spot.position, room.outline), room.id).toBe(true)
      // Not in a doorway, whose frame would be half of what one sees.
      const nearest = floor.walls.map((wall) => {
        const line = new THREE.Line3(new THREE.Vector3(...wall.from), new THREE.Vector3(...wall.to))
        const at = new THREE.Vector3(...spot.position)
        return line.closestPointToPoint(at, true, new THREE.Vector3()).distanceTo(at) - wall.thickness / 2
      })
      expect(Math.min(...nearest), room.id).toBeGreaterThan(0.2)
      const [w, s, e, n] = bounds(room.outline)
      const far = Math.hypot(spot.facing[0] - spot.position[0], spot.facing[1] - spot.position[1])
      expect(far, room.id).toBeGreaterThan(Math.min(e - w, n - s) / 4)
    }
  }
})

test('the way down begins with the picture there was and ends in the eyes of who stands there', () => {
  const camera = new THREE.PerspectiveCamera(7, 4 / 3, 5, 1500)
  const target = new THREE.Vector3(5, 0, -4)
  camera.position.set(5, 150, -3.9)
  camera.lookAt(target)
  const [position, { quaternion }] = [camera.position.clone(), camera.clone()]
  const spot = dropAt(house, 'ground', [3, 3])!
  const descent = new Descent(camera, target, spot, house, 1000)
  descent.move(camera, 1000)
  expect(camera.position.distanceTo(position)).toBeLessThan(0.01)
  expect(camera.quaternion.angleTo(quaternion)).toBeLessThan(0.01)
  // Always further down, and never upside down.
  let height = camera.position.y
  for (let now = 1100; descent.move(camera, now); now += 100) {
    expect(camera.position.y).toBeLessThan(height)
    height = camera.position.y
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).y).toBeGreaterThan(-0.01)
  }
  descent.move(camera, 2199.99)
  expect(camera.fov).toBeCloseTo(EYE_FOV, 1)
  const [x, y]: P2 = spot.position
  expect(camera.position.distanceTo(new THREE.Vector3(x, spot.height + EYES, -y))).toBeLessThan(0.02)
})

test('whoever walks stays on their feet when the house changes', () => {
  const walk = new Walk(startAt(house, 'upper'))
  walk.stride(house, 0.1, STILL)
  const [position, { yaw }] = [walk.position, walk]
  const higher = structuredClone(house)
  higher.floors[0]!.height += 0.8
  walk.stride(higher, 0.1, STILL)
  expect([walk.position, walk.yaw, walk.floor]).toEqual([position, yaw, 'upper'])
  expect(walk.height).toBeCloseTo(floorElevation(higher, 'upper'))
  // They get on, and further changes that aren't theirs move nobody.
  walk.stride(structuredClone(higher), 0.1, { ...STILL, ahead: 1 })
  expect(walk.position).not.toEqual(position)
  // Halfway up the stairs a new color elsewhere is no reason to be anywhere else.
  const climbs = new Walk(dropAt(house, 'ground', [stairs.position[0], stairs.position[1] - 2.2])!)
  climbs.climb(house, stairs)
  while (climbs.height < 1.4) climbs.stride(house, 1 / 60, STILL)
  const { height } = climbs
  expect(climbs.stride(structuredClone(house), 1 / 60, STILL)).toBe(true)
  expect(Math.abs(climbs.height - height)).toBeLessThan(0.1)
  arrive(climbs)
  expect(climbs.floor).toBe('upper')
})

test('for a room that is full nobody is sent into the next one', () => {
  const [floor] = house.floors
  const hall = floor!.rooms.find((r) => r.id === 'hall')!
  const [w, s] = bounds(hall.outline)
  // So narrow that there is no place for a person between its walls.
  const closet = {
    ...hall,
    id: 'closet',
    outline: [
      [w, s],
      [w + 0.3, s],
      [w + 0.3, s + 0.3],
      [w, s + 0.3],
    ] as P2[],
  }
  expect(standNear(house, floor!.id, [w + 0.15, s + 0.15])).toBeDefined()
  expect(standIn(house, floor!, closet)).toBeUndefined()
})
