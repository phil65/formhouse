import { expect, test } from 'bun:test'
import {
  buildGeoHouse,
  type GeoBuilding,
  type GeoWay,
  localToWgs84,
  type OverpassElement,
  overpassQuery,
  type OvertureFeature,
  parseOverpass,
  parseOverture,
} from '../src/geo/index.js'
import { checkHouse } from '../src/index.js'
import type { P2 } from '../src/house/schema.js'

const origin = { lon: 7, lat: 51, elevation: 0 }

function ring(x: number, y: number, width: number, depth: number) {
  const points: P2[] = [
    [x, y],
    [x + width, y],
    [x + width, y + depth],
    [x, y + depth],
    [x, y],
  ]
  return points.map((point) => localToWgs84(point, origin))
}

function rectangle(x: number, y: number, width = 10, depth = 10) {
  return ring(x, y, width, depth).map(([lon, lat]) => ({ lon, lat }))
}

function signs(buildings: GeoBuilding[], ways: GeoWay[]) {
  const allFootprints = buildings.map((building) => building.footprint)
  return buildings.flatMap((building, index) => {
    const { house } = buildGeoHouse(building, { ways, allFootprints, options: {}, index })!
    expect(checkHouse(house)).toEqual([])
    return house.objects.flatMap((object) =>
      object.parts!.filter((part) => part.shape === 'text').map((part) => part.text),
    )
  })
}

test('the buildings query includes the six kinds of grounds', () => {
  const box = [6, 50, 7, 51] as const
  expect(overpassQuery([...box])).toContain(
    'wr["amenity"~"^(school|kindergarten|fire_station|hospital|college|university)$"]',
  )
  expect(overpassQuery([...box], { buildings: false })).not.toContain('fire_station')
})

test('the large hall on the street gets the sign, retaining its address and the other buildings their uses', () => {
  const buildings: OverpassElement[] = [
    { type: 'way', id: 1, tags: { building: 'yes' }, geometry: rectangle(5, 50, 27, 16) },
    {
      type: 'way',
      id: 2,
      tags: { building: 'yes', 'addr:street': 'High Street', 'addr:housenumber': '7' },
      geometry: rectangle(7, 4, 24, 14),
    },
    { type: 'way', id: 3, tags: { building: 'fire_station' }, geometry: rectangle(34, 3) },
    { type: 'way', id: 4, tags: { building: 'garage' }, geometry: rectangle(46, 4) },
    { type: 'way', id: 5, tags: { building: 'shed' }, geometry: rectangle(34, 40) },
    { type: 'way', id: 6, tags: { building: 'yes', shop: 'bakery' }, geometry: rectangle(45, 50) },
    { type: 'way', id: 7, tags: { building: 'yes' }, geometry: rectangle(59, 5) },
    { type: 'way', id: 8, tags: { highway: 'residential' }, geometry: rectangle(0, -4, 70, 1).slice(0, 2) },
  ]
  const site: OverpassElement = {
    type: 'way',
    id: 9,
    tags: { amenity: 'fire_station', name: 'Central & West' },
    geometry: rectangle(0, 0, 60, 70),
  }
  const elements = [...buildings, site]
  const scene = parseOverpass({ elements })
  expect(scene.origin).toEqual(parseOverpass({ elements: buildings }).origin)
  expect(scene).toEqual(parseOverpass({ elements }))
  expect(scene.buildings.map((building) => building.use)).toEqual([
    'fire_station',
    'fire_station',
    'fire_station',
    'garage',
    'shed',
    'retail',
    undefined,
  ])
  expect(scene.buildings[1]).toMatchObject({ name: 'High Street 7', signName: 'Central & West' })
  expect(signs(scene.buildings, scene.ways)).toEqual(['Central & West'])
  expect(parseOverpass({ elements: elements.toReversed() }).buildings.find((b) => b.signName)?.id).toBe('way-2')
})

test('one school sign for a multipolygon with a hole and a detached wing', () => {
  const scene = parseOverpass({
    elements: [
      {
        type: 'relation',
        id: 1,
        tags: { type: 'multipolygon', amenity: 'school', name: 'North School' },
        members: [
          { type: 'way', ref: 10, role: 'outer', geometry: rectangle(0, 0, 60, 60) },
          { type: 'way', ref: 11, role: 'inner', geometry: rectangle(30, 30, 20, 20) },
          { type: 'way', ref: 12, role: 'outer', geometry: rectangle(70, 0, 30, 30) },
        ],
      },
      { type: 'way', id: 2, tags: { building: 'school' }, geometry: rectangle(5, 5, 20, 15) },
      { type: 'way', id: 3, tags: { building: 'yes' }, geometry: rectangle(35, 35) },
      { type: 'way', id: 4, tags: { building: 'yes' }, geometry: rectangle(75, 5) },
    ],
  })
  expect(scene.buildings.map((building) => building.use)).toEqual(['school', undefined, 'school'])
  expect(scene.buildings[0]!.signName).toBe('North School')
  expect(signs(scene.buildings, scene.ways)).toEqual(['North School'])
})

test('an additional amenity area leaves the fallback origin alone too', () => {
  const park: OverpassElement = { type: 'way', id: 1, tags: { leisure: 'park' }, geometry: rectangle(0, 0) }
  const college: OverpassElement = { type: 'way', id: 2, tags: { amenity: 'college' }, geometry: rectangle(80, 40) }
  expect(parseOverpass({ elements: [park, college] }).origin).toEqual(parseOverpass({ elements: [park] }).origin)
})

test('Overture land use supplies a use and a single entrance sign, respecting inner rings', () => {
  const buildings: OvertureFeature[] = [0, 15, 30, 45].map((x, index) => ({
    id: 'wing-' + index,
    type: 'Feature',
    properties: { class: [undefined, 'yes', 'garage', 'yes'][index] },
    geometry: { type: 'Polygon', coordinates: [ring(x, 0, 10, 10)] },
  }))
  for (const use of ['kindergarten', 'university', 'college', 'hospital']) {
    const landUse: OvertureFeature[] = [
      {
        id: 'grounds',
        type: 'Feature',
        properties: { class: use, names: { primary: 'St. Mary' } },
        geometry: { type: 'Polygon', coordinates: [ring(-5, -5, 70, 25), ring(43, -2, 14, 14)] },
      },
    ]
    const scene = parseOverture({ buildings, landUse })
    expect(scene.origin).toEqual(parseOverture({ buildings }).origin)
    expect(scene.buildings.map((building) => building.use)).toEqual([use, use, 'garage', 'yes'])
    expect(signs(scene.buildings, scene.ways)).toEqual(['St. Mary'])
  }
})
