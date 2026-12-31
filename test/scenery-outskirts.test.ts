import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary } from '../src/build/index.js'
import type { P2 } from '../src/index.js'
import { corners, farFrom, meet, onPlan } from '../src/scenery/box.js'
import {
  checkScenery,
  depthAt,
  describeScenery,
  type Grown,
  growScenery,
  heightAt,
  type Scenery,
  SCENERY_SCHEMA,
  standAt,
} from '../src/scenery/index.js'
import { outskirtsOf } from '../src/scenery/city/outskirts.js'
import { FACHWERK } from '../src/scenery/fachwerk/index.js'
import { nearestOn } from '../src/scenery/ground.js'
import { layoutOf } from '../src/scenery/layout.js'
import { drawnLine, LANE, wayUp } from '../src/scenery/stand.js'

const grow = async (more: Partial<Scenery> = {}): Promise<Grown> => {
  const scenery: Scenery = { seed: 7, style: 'fachwerk', city: { avenues: 4, streets: 3 }, ...more }
  const { grown, problems, style } = await growScenery(scenery, { timeout: 60_000 })
  expect([...problems, ...style]).toEqual([])
  return grown!
}
const city = await grow()
const belt = city.city!.outskirts!
/** How far a point is beyond the last pavements. */
const off = (grown: Grown, [x, y]: P2) => {
  const [west, south, east, north] = grown.city!.bounds
  return Math.max(west - x, x - east, south - y, y - north)
}
const built = ({ city: one }: Grown) => one!.outskirts!.lots.filter(({ kind }) => kind !== 'green' && kind !== 'field')

describe('the outskirts of a city', () => {
  test('are low houses that get fewer further out', () => {
    const { houses, lots } = belt
    expect(houses.length).toBeGreaterThan(15)
    expect(houses.length).toBeLessThan(60)
    const most = Math.max(...city.houses.map(({ house }) => house.floors.length))
    for (const { house } of houses) expect(house.floors.length).toBeLessThanOrEqual(Math.min(4, most))
    const share = (from: number, to: number) => {
      const there = lots.filter(({ at }) => off(city, at) >= from && off(city, at) < to)
      return there.filter((lot) => built(city).includes(lot)).length / there.length
    }
    expect(share(0, 30)).toBeGreaterThan(share(30, 65) + 0.1)
    expect(share(75, 200)).toBeLessThan(share(30, 65) / 2)
    expect(new Set(lots.map(({ kind }) => kind))).toEqual(new Set(['house', 'shed', 'parking', 'green', 'field']))
  })

  test('take nothing from the city: its plots, houses and ways are as without them', async () => {
    const without = await grow({ city: { avenues: 4, streets: 3, outskirts: 0 } })
    expect(without.city!.outskirts).toBeUndefined()
    expect(without.plots).toEqual(city.plots)
    expect(without.ways).toEqual(city.ways)
    expect(without.houses).toEqual(city.houses)
    expect(without.ground).toEqual(city.ground)
  })

  test('are the same from the same file, and others with another seed', async () => {
    expect((await grow()).city).toEqual(city.city!)
    expect((await grow({ seed: 8 })).city!.outskirts!.lots).not.toEqual(belt.lots)
  })

  test('lie beside each other, off the ways, the pavements and the lanes', () => {
    for (const [i, lot] of belt.lots.entries()) {
      const around = [...belt.lots.slice(i + 1), ...city.city!.blocks, ...belt.walks]
      expect(around.some((other) => meet(lot, other, -0.05))).toBe(false)
      for (const p of corners(lot)) {
        for (const { line, wide } of belt.lanes) expect(nearestOn(line, p).far).toBeGreaterThan(wide / 2)
        for (const way of city.ways) expect(nearestOn(drawnLine(way), p).far).toBeGreaterThan(way.wide / 2)
      }
    }
    for (const house of belt.houses) expect(belt.lots.some((lot) => corners(house).every((p) => farFrom(lot, p) === 0))).toBe(true) // prettier-ignore
    for (const { at } of city.trees) {
      expect(belt.houses.some((house) => farFrom(house, at) < 0.5)).toBe(false)
      expect(belt.lanes.some(({ line, wide }) => nearestOn(line, at).far < wide / 2)).toBe(false)
    }
  })

  test('have streets that go on through them, with lines to their end', () => {
    const { group, dispose } = buildScenery({ ...city, houses: [], trees: [], outside: undefined } as Grown, new MaterialLibrary()) // prettier-ignore
    group.updateMatrixWorld(true)
    const under = ([x, y]: P2) =>
      new THREE.Raycaster(new THREE.Vector3(x, 50, -y), new THREE.Vector3(0, -1, 0)).intersectObject(group)[0]!
    const [west, , , north] = city.city!.bounds
    const surfaceAt = (p: P2) => ((under(p).object as THREE.Mesh).material as THREE.Material).name
    const asphalt = surfaceAt([west - 60, city.ways[4]!.line[0]![1] + 1.6])
    for (const way of city.ways) {
      const [a] = way.line
      const isAvenue = a![0] === way.line[1]![0]
      const on = (far: number, aside: number): P2 => (isAvenue ? [a![0] + aside, north + far] : [west - far, a![1] + aside]) // prettier-ignore
      for (const far of [20, 70, belt.wide]) expect([way.id, far, surfaceAt(on(far, 1.6))]).toEqual([way.id, far, asphalt]) // prettier-ignore
      // Somewhere on the last metres there is a dash of the line in its middle, on each avenue two that go on.
      const last = Array.from({ length: 14 }, (_, i) => surfaceAt(on(belt.wide - 2 - i / 2, isAvenue ? 0.14 : 0)))
      expect(last.some((name) => name !== asphalt)).toBe(true)
    }
    // Lanes meet them, and one stands where they are drawn.
    for (const { line } of belt.lanes) {
      const spot = line[0]!.map((n, k) => (n + line[1]![k]!) / 2) as P2
      expect(surfaceAt(spot)).toBe(asphalt)
      expect(under(spot).point.y).toBeCloseTo(standAt(city, spot), 3)
    }
    for (const { paved = [] } of belt.lots)
      for (const box of paved) expect(standAt(city, box.at) - heightAt(city, box.at)).toBeCloseTo(0.07, 5)
    dispose()
  })

  test('keep out of water', async () => {
    const grown = await grow({ water: 'river' })
    const { lots, houses } = grown.city!.outskirts!
    const { outline } = grown.water!.waters[0]!
    expect(houses.length).toBeGreaterThan(8)
    for (const lot of lots) expect(outline.every((p) => farFrom(lot, p) > 3)).toBe(true)
  })

  test('keep out of a river beyond the edge of the ground', async () => {
    const { grown } = await growScenery({
      style: 'fachwerk',
      seed: 5,
      ground: { size: 300 },
      city: { avenues: 3, streets: 3, outskirts: 140 },
      water: 'river',
    })
    for (const lot of grown!.city!.outskirts!.lots)
      for (let u = -1; u <= 1; u += 0.5)
        for (let v = -1; v <= 1; v += 0.5)
          expect(depthAt(grown!, onPlan(lot, [u * lot.half[0], v * lot.half[1]]))).toBe(0)
  })

  test('have no pavement through a pond between the city and a lane', () => {
    const layout = layoutOf({ seed: 7, style: 'fachwerk', city: { avenues: 4, streets: 3 } }, FACHWERK.room)
    const way = city.ways[1]!
    const pond = { at: [way.line[0]![0] + way.wide / 2 + 1, city.city!.bounds[1] - 9] as P2, rotation: 0, half: [2, 2] as P2 } // prettier-ignore
    const water = {
      off: (p: P2) => farFrom(pond, p),
      isNear: (box: typeof pond, more: number) => meet(box, pond, more),
    }
    const { outskirts } = outskirtsOf({ ...layout, water } as unknown as typeof layout, city)!
    const isThere = (walk: typeof pond) => meet(walk, pond, 0)
    expect(outskirts.lanes).toEqual(belt.lanes)
    expect(belt.walks.filter(isThere)).toHaveLength(1)
    expect(outskirts.walks).toEqual(belt.walks.filter((walk) => !isThere(walk)))
  })

  test('leave a way as high as it is where a lane comes to it', () => {
    let count = 0
    for (const { line } of belt.lanes)
      for (const [end, before] of [
        [line[0]!, line[1]!],
        [line.at(-1)!, line.at(-2)!],
      ] as const) {
        // prettier-ignore
        const long = Math.hypot(end[0] - before[0], end[1] - before[1])
        const on = (far: number) => end.map((n, k) => n + ((n - before[k]!) * far) / long) as P2
        const up = (p: P2) => standAt(city, p) - heightAt(city, p)
        expect(up(on(1.5))).toBeCloseTo(wayUp(city, on(1.5)), 5)
        expect(up(on(-1))).toBeCloseTo(LANE, 5)
        count++
      }
    expect(count).toBeGreaterThan(20)
    // At a corner a lane is there up to its outer edges.
    const [a, b, c] = belt.lanes.find(({ line }) => line.length > 2)!.line as [P2, P2, P2]
    const outer = b.map((n, k) => n + 2.4 * Math.sign(2 * n - a[k]! - c[k]!)) as P2
    expect(standAt(city, outer) - heightAt(city, outer)).toBeCloseTo(LANE, 5)
  })

  test('have hedges beside the cars of a car park', () => {
    const parks = belt.lots.filter(({ kind, border }) => kind === 'parking' && border)
    expect(parks.length).toBeGreaterThan(2)
    for (const { bays = [], border } of parks)
      for (const { at, rotation } of bays)
        for (const p of corners({ at, rotation, half: [1.35, 2.7] }))
          for (const line of border!.lines) expect(nearestOn(line, p).far).toBeGreaterThan(border!.wide / 2)
  })

  test('stay before the hills of a horizon', async () => {
    const { ground, city: one } = await grow({ ground: { horizon: 'mountains' } })
    const { lots } = one!.outskirts!
    expect(lots.length).toBeGreaterThan(30)
    for (const p of lots.flatMap(corners)) expect(Math.hypot(...p)).toBeLessThan((ground.size / 2) * Math.SQRT2)
  })

  test('have level ground on hills', async () => {
    const grown = await grow({ ground: { hills: 12 } })
    const { houses } = grown.city!.outskirts!
    expect(houses.length).toBeGreaterThan(5)
    // No wall goes deeper than 0.7 m.
    for (const house of houses)
      for (const p of corners(house)) expect(Math.abs(heightAt(grown, p) - house.height)).toBeLessThan(0.7)
  })

  test('are green beside a park, and not there where the city has no houses', async () => {
    const park = await grow({ changes: { 'block-1-1': 'none' } })
    const block = park.city!.blocks.find(({ id }) => id === 'block-1-1')!
    const isBeside = ({ at }: { at: P2 }) => at[1] < block.at[1] - block.half[1] && Math.abs(at[0] - block.at[0]) < block.half[0] // prettier-ignore
    expect(built(city).some(isBeside)).toBe(true)
    expect(built(park).some(isBeside)).toBe(false)
    expect(park.city!.outskirts!.lots.some(isBeside)).toBe(true)
    const few = await grow({ city: { avenues: 4, streets: 3, houses: 3 } })
    expect(few.city!.outskirts).toBeUndefined()
  })

  test('have some of the cars, and none where nobody wants one', async () => {
    const parked = ({ outside }: Grown) => outside!.things.filter(({ id }) => id.startsWith('outskirts-car-'))
    const all = parked(city)
    expect(all.length).toBeGreaterThan(10)
    for (const { at } of all)
      expect(belt.lots.some(({ bays = [] }) => bays.some((bay) => bay.at[0] === at[0] && bay.at[1] === at[1]))).toBe(true) // prettier-ignore
    const { id } = all[0]!
    const less = await grow({ changes: { [id]: 'none' } })
    expect(parked(less).map((one) => one.id)).toEqual(all.slice(1).map((one) => one.id))
    expect(parked(await grow({ outside: { cars: 0 } }))).toEqual([])
  })

  test('are told, and what is wrong with them as well', () => {
    expect(describeScenery(city)).toMatch(/Outskirts, 110 m beyond the last ways: \d+ low houses, .* car parks, .* fields; \d+ cars, such as outskirts-car-\d+\./) // prettier-ignore
    const own = (outskirts: unknown) =>
      checkScenery({ style: 'fachwerk', city: { outskirts } }).map(({ message, path }) => [message, path])
    expect(own(0)).toEqual([])
    expect(own(60)).toEqual([])
    for (const wrong of [-1, 500, 'wide'])
      expect(own(wrong)).toEqual([
        [
          expect.stringContaining('outskirts must be a number from 0 to 160 (metres; 0 for open land'),
          ['city', 'outskirts'],
        ],
      ])
    const { properties } = SCENERY_SCHEMA as { properties: Record<string, { properties: Record<string, object> }> }
    expect(properties.city!.properties.outskirts).toMatchObject({ minimum: 0, maximum: 160, default: 110 })
  })
})

test('fields outside keep off a belt, and trees out of its houses', async () => {
  const { city: one, outside, trees } = await grow({ city: { avenues: 4, streets: 3, outskirts: 20 }, outside: { fields: true } }) // prettier-ignore
  const { lots, houses } = one!.outskirts!
  expect(outside!.fields.length).toBeGreaterThan(2)
  for (const field of outside!.fields) expect(lots.some((lot) => meet(lot, field, 0))).toBe(false)
  for (const { at } of trees) expect(houses.some((house) => farFrom(house, at) < 0.5)).toBe(false)
})

test('a narrow belt is only one row', async () => {
  const { outskirts } = (await grow({ city: { avenues: 4, streets: 3, outskirts: 30 } })).city!
  expect(outskirts!.lanes).toEqual([])
  expect(outskirts!.lots.every((lot) => corners(lot).every((p) => off(city, p) < 30))).toBe(true)
})
