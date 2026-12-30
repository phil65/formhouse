import { describe, expect, test } from 'bun:test'
import example from './house.json'
import type { Floor, House, P2, Wall } from '../src/house/schema'
import { footprint } from '../src/house/place'
import { bounds, pointInPolygon } from '../src/house/plan'
import { dropAt, inFrontOf, standFor, standNear, startAt, step, type Walker } from '../src/house/walk'

const house = example as unknown as House
const go = (from: Walker, to: P2) => step(house, from, [to[0] - from.position[0], to[1] - from.position[1]])

test('from the garden through the front door into the hall, but not through a wall', () => {
  const start = startAt(house, undefined)
  expect(start.floor).toBeUndefined()
  expect(start.facing).toEqual([6, 0])
  expect(start.position[0]).toBeCloseTo(6)
  const hall = go(start, [6, 1.5])
  expect(hall.floor).toBe('ground')
  expect(hall.position[1]).toBeCloseTo(1.5)
  expect(hall.height).toBeCloseTo(0.15)
  // Left of the door is the wall of the house.
  const stuck = go({ ...start, position: [3, -3] }, [3, 2])
  expect(stuck.floor).toBeUndefined()
  expect(stuck.position[1]).toBeLessThan(-0.3)
  // Slantwise one slides along it.
  expect(go({ ...start, position: [2, -1] }, [4, 1]).position[0]).toBeCloseTo(4)
})

test('up the stairs and down again, not into them from the side', () => {
  const stairs = house.objects.find((o) => o.type === 'stairs')!
  const [x, y] = stairs.position
  const below: Walker = { position: [x, y - 2], floor: 'ground', height: 0.15 }
  const half = go(below, [x, y])
  expect(half.height).toBeGreaterThan(1)
  const up = go(half, [x, y + 1.55])
  expect(up.floor).toBe('upper')
  expect(up.height).toBeGreaterThan(2.7)
  const down = go(up, [x, y - 2])
  expect(down).toMatchObject({ floor: 'ground' })
  expect(down.height).toBeCloseTo(0.15)
  expect(go({ position: [x + 0.8, y + 1.2], floor: 'ground', height: 0.15 }, [x, y + 1.2]).height).toBeCloseTo(0.15)
})

test('upstairs nobody walks out of the house, nor out of the garden', () => {
  const start = startAt(house, 'upper')
  expect(start.floor).toBe('upper')
  for (const to of [
    [-5, 4],
    [15, 4],
    [5, -5],
    [5, 14],
  ] as P2[])
    expect(go(start, to).floor).toBe('upper')
  const [, south] = house.scene.plot
  expect(go(startAt(house, undefined), [6, south - 5]).position[1]).toBeGreaterThanOrEqual(south)
})

test('every room and every thing can be visited', () => {
  for (const floor of house.floors) {
    expect(startAt(house, floor.id).floor).toBe(floor.id)
    for (const room of floor.rooms) {
      const [x, y] = [0, 1].map((i) => room.outline.reduce((s, p) => s + p[i]!, 0) / room.outline.length) as P2
      expect({ room: room.id, floor: standNear(house, floor.id, [x, y])?.floor }).toEqual({
        room: room.id,
        floor: floor.id,
      })
    }
  }
  for (const object of house.objects) {
    const spot = inFrontOf(house, object)
    expect({ id: object.id, floor: spot?.floor, found: spot !== undefined }).toEqual({
      id: object.id,
      floor: object.floor,
      found: true,
    })
  }
})

test('the figure is set down in the room, beside the wardrobe and in the garden', () => {
  const living = house.floors[0]!.rooms.find((r) => r.id === 'living')!
  const [w, s, e, n] = bounds(living.outline)
  const empty = { ...house, objects: [] }
  const there = dropAt(empty, 'ground', [w + 0.8, s + 0.8])!
  expect(there.floor).toBe('ground')
  expect(there.position).toEqual([w + 0.8, s + 0.8])
  expect(there.facing).toEqual([(w + e) / 2, (s + n) / 2])
  // In the middle one looks along the room.
  const middle = dropAt(empty, 'ground', [(w + e) / 2, (s + n) / 2])!
  expect(Math.hypot(middle.facing[0] - middle.position[0], middle.facing[1] - middle.position[1])).toBeGreaterThan(1.5)
  const spot: P2 = [w + 0.8, s + 0.8]
  const wardrobe = { id: 'box', type: 'wardrobe', floor: 'ground', position: spot, rotation: 0 }
  const beside = dropAt({ ...house, objects: [wardrobe] }, 'ground', spot)!
  expect(pointInPolygon(beside.position, footprint(wardrobe))).toBe(false)
  // The garden also with the ground floor on view, but not from upstairs.
  const garden = dropAt(house, 'ground', [5, -3])!
  expect(garden.floor).toBeUndefined()
  expect(garden.facing[1]).toBeGreaterThan(0)
  expect(dropAt(house, 'upper', [5, -6])).toBeUndefined()
  // Right before the wall one doesn't look at it from close by.
  const close = dropAt(house, undefined, [3, -0.6])!
  expect(close.position[1]).toBeLessThan(-0.4)
  expect(close.facing[1]).toBeLessThan(0.2)
  // Nor far away from the garden.
  expect(dropAt(house, undefined, [500, 500])).toBeUndefined()
})

describe('where somebody stands for', () => {
  const near = (id: string, before?: number, of = house) => {
    const spot = standFor(of, id, before)
    return spot && { ...spot, position: spot.position.map((n) => Math.round(n * 1000) / 1000) }
  }
  const door = { id: 'front-door', type: 'door' as const, at: 6, width: 1, height: 2.1, sill: 0 }

  test('a door: outside of it, in it, and behind it', () => {
    // Its wall is 0.3 m thick.
    expect(near('front-door')).toMatchObject({ position: [6, -0.95], floor: undefined, facing: [6, 0] })
    expect(near('front-door', 0)).toMatchObject({ position: [6, 0], floor: 'ground', height: 0.15, facing: [6, -1] })
    expect(near('front-door', -1)).toMatchObject({ position: [6, 1.15], floor: 'ground', facing: [6, 0] })
    // Whichever way its wall runs.
    const turned = structuredClone(house)
    const wall = turned.floors[0]!.walls.find(({ id }) => id === 'g-south')!
    const long = Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1])
    ;[wall.from, wall.to] = [wall.to, wall.from]
    for (const one of wall.openings) one.at = long - one.at
    expect(near('front-door', undefined, turned)).toEqual(near('front-door'))
  })

  test('a door between two rooms: in one of them; a door upstairs that leads nowhere: nobody', () => {
    const spot = near('living-door')!
    expect(spot.floor).toBe('ground')
    const high = structuredClone(house)
    high.floors[1]!.walls.find(({ exterior }) => exterior)!.openings = [{ ...door, id: 'high', at: 2 }]
    expect(near('high', undefined, high)).toBeUndefined()
    expect(near('high', -1, high)?.floor).toBe('upper')
  })

  test('a thing: before its front, or on it', () => {
    const chair = {
      id: 'seat',
      type: 'chair',
      floor: 'upper',
      position: [3, 3] as P2,
      rotation: 90,
      size: [0.5, 0.6, 0.9],
    }
    const one = { ...house, objects: [chair] } as House
    // At 0 its front looks south, at 90 east.
    expect(near('seat', 0.5, one)).toMatchObject({ position: [3.8, 3], floor: 'upper', facing: [3, 3] })
    expect(near('seat', 0, one)).toMatchObject({ position: [3, 3], facing: [4, 3] })
    expect(near('seat', 0, one)!.height).toBeCloseTo(standNear(house, 'upper', [3, 3])!.height)
  })

  test('a room and a path: in the middle, at the height of the ground there', () => {
    expect(near('study')).toMatchObject({ position: [8.5, 6.25], floor: 'ground', height: 0.15 })
    const terrace = house.scene.zones.find(({ elevation }) => elevation)!
    expect(near(terrace.id)).toMatchObject({ floor: undefined, height: terrace.elevation! })
    expect([near('g-south'), near('roof'), near('nothing')]).toEqual([undefined, undefined, undefined])
  })
})

describe('a room with a niche in its outline', () => {
  const L: P2[] = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 6], [0, 6]] // prettier-ignore
  const U: P2[] = [[0, 0], [7, 0], [7, 6], [5, 6], [5, 2], [2, 2], [2, 6], [0, 6]] // prettier-ignore
  const room = (id: string, outline: P2[]) => ({ id, name: id, outline, floor: 'parquet', walls: '#ffffff' })
  /** On both floors, with walls all around and doors to the niche and to the north, both at the end of a wing. */
  const houseOf = (outline: P2[], more: Partial<House> = {}, ...rooms: Floor['rooms']): House => {
    const walls = outline.map((from, i): Wall => {
      const to = outline[(i + 1) % outline.length]!
      const length = Math.hypot(to[0] - from[0], to[1] - from[1])
      const [isNiche, isNorth] = [from.join() === '2,2', from.join() === '2,6']
      const door = { id: `door-${i}`, type: 'door' as const, width: 0.9, height: 2.1, sill: 0 }
      const openings = isNiche ? [{ ...door, at: length / 2 }] : isNorth ? [{ ...door, at: 0.6 }] : []
      return { id: `w${i}`, from, to, thickness: 0.2, exterior: true, openings }
    })
    const floors = house.floors.slice(0, 2).map((floor) => ({ ...floor, walls, rooms: [room('wings', outline), ...rooms] })) // prettier-ignore
    return { ...house, floors, objects: [], roofs: [], ...more }
  }
  const upstairs = (position: P2): Walker => ({ position, floor: 'upper', height: 2.9 })

  for (const [name, outline] of Object.entries({ L, U })) {
    test(`${name}: upstairs through the door to a room there, and no further than the doorway without one`, () => {
      // Its outline runs along the faces of its walls.
      const chamber = room('chamber', [[2.3, 2.3], [4.8, 2.3], [4.8, 6], [2.3, 6]]) // prettier-ignore
      const beyond = step(houseOf(outline, {}, chamber), upstairs([1, 4]), [3, 0])
      expect(beyond).toMatchObject({ floor: 'upper' })
      expect(beyond.position[0]).toBeCloseTo(4)
      const [x] = step(houseOf(outline), upstairs([1, 4]), [3, 0]).position
      expect(x).toBeGreaterThan(2.1)
      expect(x).toBeLessThan(2.21)
      // Beside the door is a wall.
      expect(step(houseOf(outline, {}, chamber), upstairs([1, 5.5]), [3, 0]).position[0]).toBeLessThan(1.7)
    })

    test(`${name}: at the inner corner one is outside, also without walls`, () => {
      const open = houseOf(outline)
      for (const floor of open.floors) floor.walls = []
      const canStand = (point: P2) =>
        standNear(open, 'upper', point, ({ position }) => position.join() === point.join()) !== undefined
      // On the threshold, so far from the nearest edge.
      expect([canStand([1.9, 1.9]), canStand([2.1, 2.1]), canStand([2.2, 2.2]), canStand([3, 3])]).toEqual([
        true,
        true,
        false,
        false,
      ])
    })

    test(`${name}: out of a flat in a larger building through the door at the end of a wing`, () => {
      const flat = houseOf(outline, { building: { storeys: 3, storey: 0, rect: [-0.1, -0.1, 12, 6.1] } })
      const inside: Walker = { position: [1.4, 5], floor: 'ground', height: 0.15 }
      expect(step(flat, inside, [0, 3])).toMatchObject({ floor: undefined, position: [1.4, expect.closeTo(8)] })
      // From the garden not along its walls into the rest of the building, here or at the other side.
      for (const x of [2.5, outline === L ? 2.6 : 7.5])
        expect(step(flat, { position: [x, 8], floor: undefined, height: 0 }, [0, -4]).position[1]).toBeGreaterThan(6.3)
      // Nor through the door to the niche: the building is solid there.
      const [x] = step(flat, { ...inside, position: [1, 4] }, [3, 0]).position
      expect(x).toBeGreaterThan(1.8)
      expect(x).toBeLessThan(2.1)
      // Not through the wall into the rest of the building.
      expect(step(flat, { ...inside, position: [1, 5.5] }, [3, 0]).position[0]).toBeLessThan(1.7)
    })

    test(`${name}: who is set down in a wing beside the niche is in the room, in the niche in the garden`, () => {
      const garden = houseOf(outline)
      expect(dropAt(garden, 'ground', [1.7, 3])!.floor).toBe('ground')
      expect(dropAt(garden, 'ground', [3.5, 4])!.floor).toBeUndefined()
    })
  }
})
