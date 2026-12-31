import { expect, test } from 'bun:test'
import { objectSize } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { testHouse } from './house'
import { stairOpenings } from '../src/house/place'
import { area, floorElevation, pointInPolygon } from '../src/house/plan'
import type { House, HouseObject, P2 } from '../src/house/schema'
import { flightOf, madeSize, riseOf, stairsGround, stepsOf, upStairs, wayUp } from '../src/house/stairs'
import { standNear, step, type Walker } from '../src/house/walk'

const plain = (): House => {
  const house = testHouse('de')
  const room = (id: string) => ({
    id,
    name: id,
    outline: [
      [0, 0],
      [8, 0],
      [8, 8],
      [0, 8],
    ] as P2[],
    floor: 'parquet',
    walls: '#ffffff',
  })
  const floors = house.floors.slice(0, 2).map((f, i) => ({ ...f, walls: [], rooms: [room(`room-${i}`)] }))
  return { ...house, floors, roofs: [], objects: [] }
}
const KINDS: Partial<HouseObject>[] = [
  { type: 'stairs' },
  { type: 'cornerstairs' },
  { type: 'cornerstairs', turn: -90 },
  { type: 'windingstairs' },
  { type: 'windingstairs', turn: -180, size: [1.7, 1.8, 2.85] },
  { type: 'spiralstairs' },
  { type: 'spiralstairs', turn: -270 },
  { type: 'spiralstairs', turn: 330, size: [1.6, 1.6, 2.85] },
  { type: 'spiralstairs', turn: 360 },
  { type: 'spiralstairs', turn: -360 },
]
const along = (house: House, from: Walker, way: P2[]) => {
  let walker = from
  for (const [x, y] of way) {
    for (let i = 0; i < 60; i++) {
      const [dx, dy] = [x - walker.position[0], y - walker.position[1]]
      const far = Math.hypot(dx, dy)
      if (far < 0.05) break
      walker = step(house, walker, [(dx / far) * Math.min(far, 0.05), (dy / far) * Math.min(far, 0.05)])
    }
  }
  return walker
}

/** The highest single step on the way to a point. */
function fallen(house: House, from: Walker, [x, y]: P2): number {
  let [walker, most] = [from, 0]
  for (let i = 0; i < 80; i++) {
    const [dx, dy] = [x - walker.position[0], y - walker.position[1]]
    const far = Math.max(Math.hypot(dx, dy), 0.05)
    const next = step(house, walker, [(dx / far) * 0.05, (dy / far) * 0.05])
    most = Math.max(most, Math.abs(next.height - walker.height))
    walker = next
  }
  return most
}

for (const kind of KINDS) {
  for (const rotation of [0, 90, 200]) {
    test(`${kind.type} ${kind.turn ?? ''} turned by ${rotation}: up, down, and a hole above`, () => {
      const base = plain()
      const [low, high] = base.floors as [House['floors'][0], House['floors'][0]]
      const stairs = { id: 's', floor: low.id, position: [4, 4], rotation, ...kind } as HouseObject
      const house = { ...base, objects: [stairs] }
      const flight = flightOf(stairs)
      for (const part of stairsGround(stairs)) expect(area(part)).toBeGreaterThan(0)
      const steps = Array.from({ length: 16 }, (_, i) =>
        flight.tread((i * flight.length) / 16, ((i + 1) * flight.length) / 16),
      )
      const whole = flight.ground.reduce((sum, part) => sum + area(part), 0)
      for (const tread of steps) expect(area(tread)).toBeGreaterThan(0.02)
      if (kind.type !== 'windingstairs' && kind.type !== 'cornerstairs')
        expect(steps.reduce((sum, tread) => sum + area(tread), 0)).toBeCloseTo(whole, 1)
      const way = wayUp(stairs)
      const inside = way.slice(1, -1)
      const progress = inside.slice(1, -1).map((p) => upStairs(stairs, p)!)
      expect(progress).toEqual([...progress].sort((a, b) => a - b))
      const holes = stairOpenings(house, 1)
      for (const p of inside.slice(1, -1)) expect(holes.some((hole) => pointInPolygon(p, hole))).toBe(true)
      for (const p of [way[0]!, way.at(-1)!]) expect(upStairs(stairs, p)).toBeUndefined()

      const start: Walker = { position: way[0]!, floor: low.id, height: 0.15 }
      const top = along(house, start, way)
      expect(top.floor).toBe(high.id)
      expect(top.height).toBeGreaterThan(2.8)
      expect(Math.hypot(top.position[0] - way.at(-1)![0], top.position[1] - way.at(-1)![1])).toBeLessThan(0.1)
      const down = along(house, top, [...way].reverse())
      expect(down).toMatchObject({ floor: low.id })
      expect(down.height).toBeCloseTo(0.15)
      // Nobody falls into the hole from the floor above, nor jumps up from the side.
      for (let angle = 0; angle < 6.2; angle += 0.4) {
        const from: P2 = [4 + Math.cos(angle) * 3, 4 + Math.sin(angle) * 3]
        for (const floor of [low.id, high.id]) {
          const height = floor === low.id ? 0.15 : top.height
          expect(fallen(house, { position: from, floor, height }, [4, 4])).toBeLessThan(0.46)
        }
      }
    })
  }
}

test('one flight above the other: up to the third floor and down again, whichever stands first in the file', () => {
  const base = plain()
  const first = base.floors[1]!
  const floors = [...base.floors, { ...first, id: 'attic', rooms: first.rooms.map((r) => ({ ...r, id: 'room-2' })) }]
  const stairs = base.floors.map((f, i): HouseObject => ({
    id: `s${i}`,
    type: 'stairs',
    floor: f.id,
    position: [4, 4],
    rotation: 0,
  }))
  for (const objects of [stairs, stairs.toReversed()]) {
    const house = { ...base, floors, objects }
    const up = along(house, { position: [4, 1.8], floor: first.id, height: 3 }, [
      [4, 4],
      [4, 6.2],
    ])
    expect(up).toMatchObject({ floor: 'attic' })
    expect(up.height).toBeCloseTo(floorElevation(house, 'attic'))
    const down = along(house, up, [
      [4, 4],
      [4, 1.8],
    ])
    expect(down).toMatchObject({ floor: first.id })
    expect(down.height).toBeCloseTo(3)
    // From the side neither of them is walked on.
    expect(fallen(house, { position: [2, 3.5], floor: first.id, height: 3 }, [4, 3.5])).toBeLessThan(0.46)
    // Its first steps are a place to begin, although the other one is far below there.
    expect(standNear(house, first.id, [4, 2.6])?.position).toEqual([4, 2.6])
  }
})

test('the opening of spiral stairs is whole, whatever their size and turn', () => {
  for (const [size, turn] of [
    [1.5, 210],
    [1.5, -210],
    [2.5, 240],
  ] as const) {
    const stairs: HouseObject = {
      id: 's',
      type: 'spiralstairs',
      floor: 'ground',
      position: [0, 0],
      rotation: 0,
      size: [size, size, 2.65],
      turn,
    }
    const whole = (Math.PI * (size / 2) ** 2 * Math.abs(turn)) / 360
    const sum = (parts: P2[][]) => parts.reduce((all, part) => all + area(part), 0)
    expect(sum(stairsGround(stairs)) / whole).toBeCloseTo(1, 1)
    expect(sum(stepsOf(stairs).map((one) => one.outline)) / whole).toBeCloseTo(1, 1)
  }
})

test('the next flight stands above the one from below, but one does not step onto it over the opening', () => {
  const house = plain()
  house.floors.push({ ...house.floors[1]!, id: 'attic', rooms: [{ ...house.floors[1]!.rooms[0]!, id: 'room-2' }] })
  const flight = (floor: string, kind: object, more: object = {}) => ({
    op: 'add',
    to: 'objects',
    item: { id: `${floor}-stairs`, position: [4, 4], rotation: 0, ...kind, size: null, floor, ...more },
  })
  const both = (kind: object, upper?: object) =>
    applyOps(house, [flight('ground', kind), flight('upper', kind, upper)]).warnings
  for (const kind of KINDS) expect(both(kind)).toEqual([])
  expect(both({ type: 'stairs' }, { rotation: 180 })).toEqual([])
  // In front of its first step one would fall down the stairs below.
  expect(both({ type: 'stairs' }, { position: [4, 5] })).toEqual([
    'upper-stairs stands over the opening the stairs come up through: move it off there',
  ])
  // Also when it is a gap that ends before one stands in front of the first step.
  for (const upper of [{ position: [4, 4.4] }, { position: [5.6, 4], rotation: 270 }, { position: [4, 5.2] }])
    expect(both({ type: 'stairs' }, upper).join(), JSON.stringify(upper)).toContain('over the opening')
  expect(both({ type: 'stairs' }, { position: [4, 4.05] })).toEqual([])
})

test('stairs take a turn, other things do not', () => {
  const house = plain()
  const add = (item: object) => () =>
    applyOps(house, [{ op: 'add', to: 'objects', item: { position: [4, 4], ...item } }])
  expect(add({ type: 'spiralstairs', floor: 'ground', turn: -300 })).not.toThrow()
  expect(add({ type: 'sofa', floor: 'ground', turn: 90 })).toThrow('only stairs that wind')
})

test('the original size of stairs reaches the next floor', () => {
  const house = plain()
  // 2.35 m and the slab from floor to floor; the stairs of the catalog are 2.85 m high.
  house.floors[0]!.height = 2.35
  const add = { op: 'add', to: 'objects', item: { id: 's', type: 'stairs', floor: 'ground', position: [4, 4] } }
  const set = (from: House, item: object) => applyOps(from, [{ op: 'set', id: 's', ...item }])
  const stairs = (from: House) => from.objects.find((o) => o.id === 's')!
  const wide = set(applyOps(house, [add]).house, { size: [1.2, 4, 3.6] }).house
  expect(madeSize(wide, stairs(wide))).toEqual([0.95, 3.2, 2.6])
  expect(riseOf(wide, stairs(wide))).toBe(2.6)
  const back = set(wide, { size: null })
  expect(objectSize(stairs(back.house))).toEqual([0.95, 3.2, 2.6])
  expect(back.warnings).toEqual([])
  // Another kind of stairs as well.
  expect(objectSize(stairs(set(wide, { type: 'spiralstairs' }).house))[2]).toBe(2.6)
  // Where nothing is above them they may be as high as one likes, and so may everything else.
  const top = applyOps(house, [{ ...add, item: { ...add.item, floor: 'upper' } }]).house
  expect([riseOf(top, stairs(top)), madeSize(top, stairs(top))[2]]).toEqual([undefined, 2.85])
  expect(riseOf(house, { ...stairs(wide), type: 'wardrobe' })).toBeUndefined()
})

test('the line up spiral stairs is as far from the pole at its ends as between them', () => {
  for (const turn of [90, 270, -270, 360]) {
    const stairs = {
      id: 's',
      type: 'spiralstairs',
      position: [0, 0],
      rotation: 0,
      size: [1.8, 1.8, 2.8],
      turn,
    } as HouseObject
    const line = wayUp(stairs).slice(1, -1)
    for (const [x, y] of line) expect(Math.hypot(x, y)).toBeCloseTo(0.6, 6)
    const { length, middle } = flightOf(stairs)
    const steps = [0, 0.01, length - 0.01, length].map(middle)
    expect(Math.hypot(steps[1]![0] - steps[0]![0], steps[1]![1] - steps[0]![1])).toBeCloseTo(0.01, 4)
    expect(Math.hypot(steps[3]![0] - steps[2]![0], steps[3]![1] - steps[2]![1])).toBeCloseTo(0.01, 4)
  }
})
