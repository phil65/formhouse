import { expect, test } from 'bun:test'
import { buildGeoHouse, type GeoBuilding, type GeoTenant, type GeoWay } from '../src/geo/index.js'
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
