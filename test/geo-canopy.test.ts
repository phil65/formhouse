import { expect, test } from 'bun:test'
import {
  buildGeoHouse,
  buildGeoScenery,
  type GeoBuilding,
  type GeoWay,
  localToWgs84,
  parseOverture,
} from '../src/geo/index.js'
import { rect } from '../src/house/clipping.js'
import { shellPartPolys } from '../src/house/plan.js'
import type { P2 } from '../src/house/schema.js'
import { checkHouse, findWay, pointInPolygon } from '../src/index.js'
import { growScenery } from '../src/scenery/index.js'
import { through } from '../src/scenery/regions.js'

const origin = { lon: 6.95, lat: 50.95, elevation: 0 }
const roof = { id: 'roof', use: 'roof', footprint: rect(-12, -10, 12, 10) }
function build(building: GeoBuilding, neighbours: P2[][] = [], ways: GeoWay[] = []) {
  const built = buildGeoHouse(building, {
    index: 0,
    allFootprints: [building.footprint, ...neighbours],
    ways,
    options: {},
  })!
  expect(checkHouse(built.house)).toEqual([])
  return built.house
}

test('the slab follows a recess, with feet inside the roof and clear of an overlapping house', () => {
  const footprint: P2[] = [
    [-12, -10],
    [12, -10],
    [12, 2],
    [5, 2],
    [5, 10],
    [-12, 10],
  ]
  const house = build({ ...roof, footprint, height: 4.7 }, [rect(-13, -12, -6, 12)])
  expect(house.floors[0]?.walls).toEqual([])
  expect(house.roofs).toEqual([])
  const slab = house.objects[0]!.parts![0]!
  expect(slab.outline).toEqual(footprint)
  expect(slab.at![2] + Number(slab.thick)).toBeCloseTo(4.7)
  const feet = shellPartPolys(house, 'contact')
  expect(feet.length).toBeGreaterThan(5)
  expect(feet.flat().every((p) => p[0] > -6 && pointInPolygon(p, footprint))).toBe(true)
  expect(feet.some((poly) => poly.every(([x, y]) => Math.abs(x) < 5 && Math.abs(y) < 5))).toBe(true)
})

test('Overture roofs and carports give shelter without walls', () => {
  for (const kind of ['roof', 'carport']) {
    const raw = {
      type: 'Feature' as const,
      properties: { id: kind, class: kind },
      geometry: {
        type: 'Polygon' as const,
        coordinates: [[...roof.footprint, roof.footprint[0]!].map((p) => localToWgs84(p, origin))],
      },
    }
    const scene = parseOverture({ buildings: [raw] }, { origin })
    const house = build(scene.buildings[0]!)
    expect(house.floors[0]!.walls).toHaveLength(0)
    expect(house.objects[0]!.parts![0]!.at![2]).toBeGreaterThan(2)
  }
})

test('the street and a walk stay open under the roof, with only the post bases on the ground', async () => {
  const street: GeoWay = {
    name: 'Market',
    is: 'street',
    wide: 5,
    line: [
      [-50, 0],
      [50, 0],
    ],
  }
  const { scenery, houses } = buildGeoScenery({ origin, buildings: [roof], ways: [street], open: [] }, { size: 160 })
  const house = houses[0]!.house
  const way = findWay(house, { position: [-13, 0], floor: undefined }, { position: [13, 0], floor: undefined })
  expect('length' in way && way.length).toBeCloseTo(26, 0)
  const { grown } = await growScenery(scenery)
  expect(grown!.ways.some((w) => w.name === 'Market')).toBe(true)
  const region = grown!.regions![0]!
  expect(region.area).toBeGreaterThan(0)
  expect(region.area).toBeLessThan(8)
  expect(through(region, street.line)).toBe(false)
})
