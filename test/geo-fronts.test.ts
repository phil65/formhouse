import { expect, test } from 'bun:test'
import { buildGeoHouse, mergeGeoScenes, type GeoBuilding, type GeoTenant, type GeoWay } from '../src/geo/index.js'
import { checkHouse } from '../src/index.js'
import type { P2 } from '../src/house/schema.js'

const south: GeoWay = {
  name: 'South',
  is: 'street',
  line: [
    [-10, -6],
    [40, -6],
  ],
}
const east: GeoWay = {
  name: 'East',
  is: 'street',
  line: [
    [26, -10],
    [26, 20],
  ],
}
const footprint: P2[] = [
  [0, 0],
  [20, 0],
  [20, 12],
  [0, 12],
]
const flats = { id: 'flats', use: 'apartments', footprint, floors: 3 }
function build(building: GeoBuilding, ways = [south], openings = true, neighbours: P2[][] = []) {
  return buildGeoHouse(building, {
    ways,
    options: { openings },
    index: 0,
    allFootprints: [building.footprint, ...neighbours],
  })!.house
}

test('tenants face the nearest street, in order, leaving the flats their entrance and upper windows', () => {
  const tenants: GeoTenant[] = [
    { kind: 'bakery', at: [16, 1], name: 'Bread' },
    { kind: 'cafe', at: [19, 6], name: 'On the corner' },
    { kind: 'books', at: [3, 2], name: 'A very long name for a small book shop with many shelves' },
  ]
  const base = build(flats, [south, east])
  const house = build({ ...flats, tenants }, [south, east])
  expect(checkHouse(house)).toEqual([])
  expect(house.floors.slice(1)).toEqual(base.floors.slice(1))
  const ground = house.floors[0]!.walls
  const door = base.floors[0]!.walls.flatMap((w) => w.openings).find((o) => o.type === 'door')!
  expect(ground.flatMap((w) => w.openings)).toContainEqual(door)
  expect(house.objects.map((o) => o.parts!.find((p) => p.shape === 'text')?.text)).toEqual([
    tenants[2]!.name,
    'Bread',
    'On the corner',
  ])
  expect(house.objects.map((o) => o.rotation)).toEqual([0, 0, 90])
  expect(house.objects[0]!.position[0]).toBeLessThan(house.objects[1]!.position[0])
  expect(house.objects[2]!.position[0]).toBeCloseTo(10.15)
  expect(house.objects[0]!.parts!.find((p) => p.shape === 'text')!.size![0]).toBeLessThan(door.at - door.width / 2)
  expect(build({ ...flats, tenants }, [south, east], false).objects).toEqual([])
  const party: P2[] = [
    [20, 0],
    [30, 0],
    [30, 12],
    [20, 12],
  ]
  expect(build({ ...flats, tenants }, [south, east], true, [party]).objects.every((o) => o.rotation === 0)).toBe(true)
})

test('only the nearest tenants fit, even when a more distant one was read first', () => {
  const tenants: GeoTenant[] = [
    { at: [3, 6], kind: 'restaurant', name: 'Far' },
    { at: [2, 1], kind: 'hairdresser', name: 'Near' },
    { at: [6, 2], kind: 'bank' },
  ]
  const building: GeoBuilding = {
    ...flats,
    footprint: [
      [0, 0],
      [8, 0],
      [8, 10],
      [0, 10],
    ],
    tenants,
  }
  const house = build(building)
  expect(house.objects).toHaveLength(2)
  expect(house.objects.flatMap((o) => o.parts!.filter((p) => p.shape === 'text').map((p) => p.text))).toEqual(['Near'])
  expect(house.floors[0]!.walls.flatMap((w) => w.openings).filter((o) => o.type === 'glassdoor')).toHaveLength(2)
  expect(checkHouse(house)).toEqual([])
  expect(build({ ...building, tenants: tenants.toReversed() })).toEqual(house)
})

test('a supermarket fills the street wall and can also fit beside a door to the flats', () => {
  const market = { id: 'market', footprint, use: 'supermarket', name: 'The Market' }
  const house = build(market)
  expect(checkHouse(house)).toEqual([])
  expect(house.floors).toHaveLength(1)
  expect(house.objects[0]!.parts!.some((p) => p.shape === 'text' && p.text === market.name)).toBe(true)
  expect(house.objects[0]!.parts![0]!.size![0]).toBeGreaterThan(19)
  expect(house.floors[0]!.walls[0]!.openings.filter((o) => o.type === 'glassdoor')).toHaveLength(1)
  expect(build({ ...market, floors: 3 }).floors).toHaveLength(3)
  expect(build({ ...market, eaves: 10 }).floors).toHaveLength(3)
  const shared = build({ ...flats, tenants: [{ kind: 'supermarket', name: market.name, at: [4, 3] }] })
  expect(checkHouse(shared)).toEqual([])
  expect(shared.floors).toHaveLength(3)
  expect(shared.objects[0]!.parts!.some((p) => p.size?.[1] === 1.05)).toBe(true)
  expect(
    shared.floors[0]!.walls[0]!.openings.filter((o) => o.type !== 'window')
      .map((o) => o.type)
      .sort(),
  ).toEqual(['door', 'glassdoor'])
})

test('the school has wide classroom windows on all storeys and one sheltered entrance', () => {
  const house = build({ ...flats, use: 'school', name: 'École de la cité' }, [south, east])
  expect(checkHouse(house)).toEqual([])
  expect(house.objects).toHaveLength(1)
  const parts = house.objects[0]!.parts!
  expect(parts.some((p) => p.shape === 'text' && p.text === 'École de la cité')).toBe(true)
  expect(parts.some((p) => p.shape === 'box' && p.size![1] > 1 && p.at![2] > 2)).toBe(true)
  for (const [i, floor] of house.floors.entries()) {
    const openings = floor.walls.flatMap((w) => w.openings)
    expect(openings.filter((o) => o.type === 'glassdoor')).toHaveLength(i === 0 ? 1 : 0)
    const windows = openings.filter((o) => o.type === 'window')
    expect(windows.length).toBeGreaterThan(10)
    expect(windows.every((o) => o.width >= 2 && o.panes === 3 && o.sill > 0.6)).toBe(true)
  }
})

test('a shop in a supermarket has a stretch clear of the main fascia', () => {
  const house = build({
    id: 'market',
    footprint,
    use: 'supermarket',
    name: 'Grocery',
    tenants: [{ kind: 'bakery', at: [3, 2], name: 'Bread' }],
  })
  expect(checkHouse(house)).toEqual([])
  const signs = house.objects
    .flatMap((o) =>
      o
        .parts!.filter((p) => p.shape === 'text')
        .map((p) => ({
          left: o.position[0] - p.size![0] / 2,
          right: o.position[0] + p.size![0] / 2,
        })),
    )
    .sort((a, b) => a.left - b.left)
  expect(signs).toHaveLength(2)
  expect(signs[0]!.right).toBeLessThan(signs[1]!.left)
})

test('a place point for the supermarket itself leaves its full front intact, including after a merge', () => {
  const market = { id: 'market', footprint, use: 'supermarket', name: 'Aldi Sued', shop: 'supermarket' }
  const tenants: GeoTenant[] = [{ kind: 'supermarket', name: '  ALDI  SUED ', at: [4, 3] }]
  const alone = build(market)
  expect(build({ ...market, tenants })).toEqual(alone)
  const scene = { origin: { lon: 6.9, lat: 50.9, elevation: 0 }, ways: [south], open: [] }
  const merged = mergeGeoScenes(
    { ...scene, buildings: [market] },
    { ...scene, buildings: [{ id: 'market', footprint, tenants }] },
  )
  expect(build(merged.buildings[0]!)).toEqual(alone)
})

test('a shop without a special front also has only one entrance when its point repeats its name', () => {
  const house = build({
    ...flats,
    use: 'retail',
    shop: 'florist',
    name: 'Green House',
    tenants: [{ kind: 'florist', name: 'greenhouse', at: [2, 4] }],
  })
  expect(house.objects.flatMap((o) => o.parts!.filter((p) => p.shape === 'text').map((p) => p.text))).toEqual([
    'Green House',
  ])
  expect(house.floors[0]!.walls.flatMap((w) => w.openings).filter((o) => o.type === 'glassdoor')).toHaveLength(1)
  expect(checkHouse(house)).toEqual([])
})
