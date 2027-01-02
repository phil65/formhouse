import { expect, test } from 'bun:test'
import {
  buildGeoHouse,
  type BuildHouseContext,
  buildGeoScenery,
  type GeoBuilding,
  type GeoWay,
  localToWgs84,
  overpassQuery,
  parseOverpass,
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

function coordinate(point: P2) {
  const [lon, lat] = localToWgs84(point, origin)
  return { lon, lat }
}

function area(id: number, outline: P2[], tags: Record<string, string>) {
  return { type: 'way' as const, id, geometry: [...outline, outline[0]!].map(coordinate), tags }
}

const shelter = area(1, roof.footprint, { building: 'roof', 'roof:shape': 'flat', height: '4.6', min_height: '4' })
const forecourt = area(2, rect(-15, -12, 26, 12), { amenity: 'fuel', name: 'West & East' })
const point = {
  type: 'node' as const,
  id: 3,
  ...coordinate([3, -2]),
  tags: { amenity: 'fuel', name: 'West & East', shop: 'convenience' },
}

test('asking for fuel with buildings leaves the origin and other buildings where they were', () => {
  const box = [6, 50, 7, 51] as const
  expect(overpassQuery([...box])).toContain('nwr["amenity"="fuel"](50,6,51,7)')
  expect(overpassQuery([...box], { buildings: false })).not.toContain('="fuel"')
  const other = area(4, rect(48, 50, 55, 65), { building: 'house' })
  const before = parseOverpass({ elements: [shelter, other] })
  for (const extra of [point, { ...point, tags: { amenity: 'fuel' } }, forecourt]) {
    const after = parseOverpass({ elements: [extra, shelter, other] })
    expect(after.origin).toEqual(before.origin)
    expect(after.buildings[1]).toEqual(before.buildings[1])
    expect(after.buildings[0]?.tenants).toBeUndefined()
    expect(after.buildings[0]?.use).toBe('fuel')
  }
})

test('fuel on a site, a point or the roof itself gives the same signed station', () => {
  const direct = { ...shelter, tags: { ...shelter.tags, ...point.tags } }
  const houses = [[shelter, forecourt], [point, shelter], [direct]].map((elements) => {
    const scene = parseOverpass({ elements }, { origin })
    expect(scene.buildings).toHaveLength(1)
    return build(scene.buildings[0]!)
  })
  const house = houses[0]!
  expect(houses[1]).toEqual(house)
  expect(houses[2]).toEqual(house)
  const parts = house.objects[0]!.parts!
  expect(parts[0]!.at![2]).toBe(4)
  expect(parts.filter((p) => p.shape === 'text').map((p) => p.text)).toEqual(Array(4).fill('West & East'))
  expect(parts.some((p) => p.shape === 'tube')).toBe(true)
  expect(shellPartPolys(house, 'contact').length).toBeGreaterThan(3)
  expect(house.floors[0]!.walls).toEqual([])
})

test('a named shop and a tagged shop stay separate from the pumps and get ordinary glazed fronts', () => {
  for (const tags of [{ name: 'Corner Shop' }, { shop: 'convenience' }] as Record<string, string>[]) {
    const shop = area(5, rect(14, -6, 24, 7), { building: 'yes', ...tags })
    const scene = parseOverpass({ elements: [forecourt, shelter, shop] }, { origin })
    const house = build(scene.buildings[1]!, [roof.footprint])
    expect(house.floors[0]!.walls.some((w) => w.openings.some((o) => o.type === 'glassdoor'))).toBe(true)
    const names = house.objects.flatMap((o) => o.parts?.filter((p) => p.shape === 'text').map((p) => p.text) ?? [])
    expect(names).toEqual(tags.name ? [tags.name] : [])
  }
})

test('the nearest road sets the direction of the islands and overlapping buildings keep their ground', () => {
  const way: GeoWay = {
    name: 'Station Road',
    is: 'lane',
    line: [
      [15, -30],
      [15, 30],
    ],
  }
  const building = { ...roof, use: 'fuel' }
  const context: BuildHouseContext = {
    index: 0,
    allFootprints: [roof.footprint, rect(3, -11, 13, 11)],
    ways: [
      {
        name: 'Walk',
        is: 'footpath',
        line: [
          [-20, 1],
          [20, 1],
        ],
      },
      way,
    ],
    options: {},
  }
  const result = buildGeoHouse(building, context)!
  expect(result.rotation).toBe(90)
  const islands = shellPartPolys(result.house, 'contact')
  expect(islands.length).toBeGreaterThan(1)
  expect(islands.every((poly) => poly.every(([, y]) => -y < 3))).toBe(true)
  expect(result).toEqual(buildGeoHouse(building, context)!)
})

test('a point outside, a courtyard and a separate fuel building do not turn into pump islands', () => {
  const courtyard = area(6, rect(-13, -11, 13, 11), {})
  const relation = {
    type: 'relation' as const,
    id: 7,
    tags: { ...forecourt.tags, type: 'multipolygon' },
    members: [forecourt, courtyard].map((way, i) => ({
      type: 'way' as const,
      role: i ? 'inner' : 'outer',
      ref: way.id,
      geometry: way.geometry,
    })),
  }
  const shop = area(8, rect(14, -4, 24, 4), { building: 'fuel', 'addr:street': 'Main Street' })
  const outside = { ...point, ...coordinate([55, 0]) }
  const scene = parseOverpass({ elements: [shelter, shop, relation, outside] }, { origin })
  expect(scene.buildings[0]!.use).toBe('roof')
  expect(build(scene.buildings[1]!).floors[0]!.walls.length).toBeGreaterThan(0)
  const filled = { ...relation, members: relation.members.slice(0, 1) }
  expect(parseOverpass({ elements: [shelter, filled] }, { origin }).buildings[0]!.use).toBe('fuel')
})
