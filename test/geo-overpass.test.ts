import { describe, expect, test } from 'bun:test'
import {
  OVERPASS_DEFAULT_ENDPOINT,
  importOverpass,
  overpassQuery,
  overpassRequest,
  parseOsmDirection,
  parseOsmLength,
  parseOverpass,
  type OverpassCoord,
  type OverpassElement,
  type OverpassResponse,
} from '../src/geo/overpass.js'
import { localToWgs84 } from '../src/geo/project.js'
import type { GeoBbox, GeoOrigin } from '../src/geo/types.js'
import type { P2 } from '../src/house/schema.js'
import { validateHouse } from '../src/house/validate.js'
import { checkScenery } from '../src/scenery/check.js'
import { growScenery } from '../src/scenery/grow.js'

const ORIGIN: GeoOrigin = { lon: 10.179, lat: 49.377, elevation: 0 }

/** Convert local metres [east, north] to Overpass { lat, lon } around ORIGIN. */
function pt(east: number, north: number): OverpassCoord {
  const [lon, lat] = localToWgs84([east, north], ORIGIN)
  return { lat, lon }
}

/** Build a closed rectangular OverpassCoord ring from [w, s, e, n] in local metres. */
function rectGeom(w: number, s: number, e: number, n: number): OverpassCoord[] {
  return [pt(w, s), pt(e, s), pt(e, n), pt(w, n), pt(w, s)]
}

function lineGeom(points: readonly P2[]): OverpassCoord[] {
  return points.map(([x, y]) => pt(x, y))
}

describe('parseOsmLength', () => {
  test('parses metric and imperial lengths accurately', () => {
    expect(parseOsmLength('12')).toBe(12)
    expect(parseOsmLength('12.5 m')).toBe(12.5)
    expect(parseOsmLength('12,5m')).toBe(12.5)
    expect(parseOsmLength('1200 cm')).toBe(12)
    expect(parseOsmLength('2500 mm')).toBe(2.5)
    expect(parseOsmLength('35 ft')).toBeCloseTo(10.668, 3)
    expect(parseOsmLength(`35'6"`)).toBeCloseTo(10.82, 2)
    expect(parseOsmLength(`10'`)).toBeCloseTo(3.048, 3)
    expect(parseOsmLength('100 in')).toBeCloseTo(2.54, 3)
    expect(parseOsmLength('')).toBeUndefined()
    expect(parseOsmLength('unknown')).toBeUndefined()
    expect(parseOsmLength('-5 m')).toBeUndefined()
  })
})

describe('parseOsmDirection', () => {
  test('converts OSM compass bearings (0=N clockwise) to formhouse world angles (0=S, 90=E, 180=N, 270=W)', () => {
    expect(parseOsmDirection('0')).toBe(180)
    expect(parseOsmDirection('90')).toBe(90)
    expect(parseOsmDirection('180')).toBe(0)
    expect(parseOsmDirection('270')).toBe(270)
    expect(parseOsmDirection('45')).toBe(135)
    expect(parseOsmDirection('N')).toBe(180)
    expect(parseOsmDirection('north')).toBe(180)
    expect(parseOsmDirection('NNE')).toBe(157.5)
    expect(parseOsmDirection('NE')).toBe(135)
    expect(parseOsmDirection('E')).toBe(90)
    expect(parseOsmDirection('east')).toBe(90)
    expect(parseOsmDirection('SE')).toBe(45)
    expect(parseOsmDirection('S')).toBe(0)
    expect(parseOsmDirection('SW')).toBe(315)
    expect(parseOsmDirection('W')).toBe(270)
    expect(parseOsmDirection('NW')).toBe(225)
    expect(parseOsmDirection('along')).toBeUndefined()
    expect(parseOsmDirection('')).toBeUndefined()
  })
})

describe('overpassQuery and overpassRequest', () => {
  const bbox: GeoBbox = [10.175, 49.375, 10.183, 49.379]

  test('formats bounding box in Overpass (south,west,north,east) order', () => {
    const q = overpassQuery(bbox)
    expect(q).toContain('[out:json][timeout:25];')
    expect(q).toContain('(49.375,10.175,49.379,10.183)')
    expect(q).not.toContain('(10.175,49.375')
    expect(q).toContain('way["building"](49.375,10.175,49.379,10.183);')
    expect(q).toContain('way["building:part"](49.375,10.175,49.379,10.183);')
    expect(q).toContain('way["highway"](49.375,10.175,49.379,10.183);')
    expect(q).toContain('node["natural"="tree"](49.375,10.175,49.379,10.183);')
    expect(q.trim().endsWith('out geom;')).toBe(true)
  })

  test('supports body output mode and layer toggles', () => {
    const q = overpassQuery(bbox, {
      timeout: 45,
      outputMode: 'body',
      roads: false,
      water: false,
      trees: false,
      openSpaces: false,
    })
    expect(q).toContain('[out:json][timeout:45];')
    expect(q).toContain('way["building"]')
    expect(q).not.toContain('way["highway"]')
    expect(q).not.toContain('waterway')
    expect(q).not.toContain('natural"="tree')
    expect(q).toContain('out body;\n>;\nout skel qt;')
  })

  test('builds a pure POST RequestSpec with url-encoded data body', () => {
    const req = overpassRequest(bbox, { timeout: 30 })
    expect(req.url).toBe(OVERPASS_DEFAULT_ENDPOINT)
    expect(req.method).toBe('POST')
    expect(req.headers?.['content-type']).toBe('application/x-www-form-urlencoded')
    expect(req.body?.startsWith('data=')).toBe(true)
    const decoded = decodeURIComponent(req.body!.slice(5))
    expect(decoded).toBe(overpassQuery(bbox, { timeout: 30 }))

    const custom = overpassRequest(bbox, { endpoint: 'https://maps.mail.ru/osm/tools/overpass/api/interpreter' })
    expect(custom.url).toBe('https://maps.mail.ru/osm/tools/overpass/api/interpreter')
  })
})

describe('Overpass out geom S3DB import', () => {
  const response: OverpassResponse = {
    version: 0.6,
    elements: [
      // Central pedestrian plaza (highway=pedestrian + area=yes -> GeoOpen square, NOT a road).
      {
        type: 'way',
        id: 100,
        geometry: rectGeom(-14, -10, 14, 10),
        tags: { highway: 'pedestrian', area: 'yes', name: 'Marktplatz' },
      },
      // East-west primary street passing through the plaza with a gentle bend at the center.
      {
        type: 'way',
        id: 101,
        geometry: lineGeom([
          [-170, 2],
          [0, 0],
          [170, 2],
        ]),
        tags: { highway: 'primary', name: 'Hauptstrasse', lanes: '2' },
      },
      // North-south residential street meeting Hauptstrasse at the plaza.
      {
        type: 'way',
        id: 102,
        geometry: lineGeom([
          [2, -170],
          [0, 0],
          [2, 170],
        ]),
        tags: { highway: 'residential', name: 'Gartenweg', width: '6.5 m' },
      },
      // Footpath branching off the north street.
      {
        type: 'way',
        id: 103,
        geometry: lineGeom([
          [1, 50],
          [45, 50],
        ]),
        tags: { highway: 'footway', name: 'Parkpfad' },
      },
      // Underground tunnel highway — must be filtered out.
      {
        type: 'way',
        id: 104,
        geometry: lineGeom([
          [-100, -30],
          [100, -30],
        ]),
        tags: { highway: 'primary', name: 'Subway Tunnel', tunnel: 'yes', layer: '-1' },
      },
      // Building 1: Gable roof, metric height + roof:height, brick facade, darkred roof, bakery shop.
      {
        type: 'way',
        id: 201,
        geometry: rectGeom(18, 6, 32, 16),
        tags: {
          building: 'yes',
          'addr:street': 'Hauptstrasse',
          'addr:housenumber': '4',
          shop: 'bakery',
          height: '11.5 m',
          'roof:shape': 'gabled',
          'roof:height': '3.5 m',
          'roof:colour': '#8b2500',
          'roof:orientation': 'across',
          'building:material': 'brick',
          'building:colour': '#b35a3c',
          'building:levels': '2',
        },
      },
      // Building 2: Hip roof with imperial height 35'6", slate roof, cream facade.
      {
        type: 'way',
        id: 202,
        geometry: rectGeom(-34, 6, -18, 18),
        tags: {
          building: 'residential',
          name: 'Haus Linde',
          height: `35'6"`,
          'building:levels': '3',
          'roof:shape': 'hipped',
          'roof:material': 'slate',
          'building:facade:colour': 'cream',
        },
      },
      // Building 3: Flat roof with cm height, cafe amenity.
      {
        type: 'way',
        id: 203,
        geometry: rectGeom(18, -18, 32, -6),
        tags: {
          building: 'commercial',
          name: 'Cafe Eck',
          amenity: 'cafe',
          height: '1200 cm',
          'roof:shape': 'flat',
          'building:material': 'concrete',
        },
      },
      // Building 4: Shed roof with compass roof:direction = "E" and roof:angle.
      {
        type: 'way',
        id: 204,
        geometry: rectGeom(-32, -18, -18, -6),
        tags: {
          building: 'house',
          name: 'Atelier West',
          'building:levels': '2',
          'roof:shape': 'skillion',
          'roof:direction': 'E',
          'roof:angle': '18',
          'roof:colour': 'anthracite',
        },
      },
      // Building 5: Parent building with two nested building:part footprints.
      {
        type: 'way',
        id: 205,
        geometry: rectGeom(40, 6, 60, 18),
        tags: {
          building: 'yes',
          name: 'Rathaus',
          height: '12 m',
          'building:levels': '3',
        },
      },
      {
        type: 'way',
        id: 206,
        geometry: rectGeom(40, 6, 52, 18),
        tags: {
          'building:part': 'yes',
          height: '10 m',
          'building:levels': '3',
          'roof:shape': 'gabled',
          'roof:colour': '#7a3322',
        },
      },
      {
        type: 'way',
        id: 207,
        geometry: rectGeom(52, 6, 60, 18),
        tags: {
          'building:part': 'yes',
          min_height: '0 m',
          height: '16 m',
          'building:levels': '4',
          'roof:shape': 'hipped',
          'roof:material': 'slate',
        },
      },
      // Orphan building:part (outside any parent building) — should be promoted to a standalone GeoBuilding.
      {
        type: 'way',
        id: 208,
        geometry: rectGeom(-55, 6, -42, 16),
        tags: {
          'building:part': 'yes',
          name: 'Pavillon',
          height: '6,5m',
          'roof:shape': 'flat',
        },
      },
      // Excluded non-buildings / underground buildings.
      {
        type: 'way',
        id: 209,
        geometry: rectGeom(65, 6, 75, 16),
        tags: { building: 'no' },
      },
      {
        type: 'way',
        id: 210,
        geometry: rectGeom(65, -18, 75, -6),
        tags: { building: 'yes', location: 'underground', layer: '-1' },
      },
      {
        type: 'way',
        id: 211,
        geometry: rectGeom(80, -18, 90, -6),
        tags: { building: 'yes', tunnel: 'yes', layer: '-1' },
      },
      // Park (leisure=park -> GeoOpen green).
      {
        type: 'way',
        id: 301,
        geometry: rectGeom(18, 30, 50, 48),
        tags: { leisure: 'park', name: 'Stadtpark' },
      },
      // Canal (waterway=canal -> GeoCanal).
      {
        type: 'way',
        id: 401,
        geometry: lineGeom([
          [-120, -65],
          [0, -65],
          [120, -65],
        ]),
        tags: { waterway: 'canal', name: 'Muehlkanal', width: '8 m' },
      },
      // Individual trees + small woodland patch.
      { type: 'node', id: 501, ...pt(22, 35), tags: { natural: 'tree' } },
      { type: 'node', id: 502, ...pt(28, 38), tags: { natural: 'tree' } },
      { type: 'node', id: 503, ...pt(34, 42), tags: { natural: 'tree' } },
      {
        type: 'way',
        id: 504,
        geometry: rectGeom(-80, 40, -60, 60),
        tags: { natural: 'wood' },
      },
    ],
  }

  test('parseOverpass extracts S3DB tags, parts, roads, plaza, park, canal and trees', () => {
    const scene = parseOverpass(response, { origin: ORIGIN })

    // 5 parent buildings + 1 promoted orphan building:part = 6 buildings (3 excluded).
    expect(scene.buildings).toHaveLength(6)

    const bakery = scene.buildings.find((b) => b.id === 'way-201')!
    expect(bakery.name).toBe('Hauptstrasse 4')
    expect(bakery.use).toBe('retail')
    expect(bakery.height).toBe(11.5)
    expect(bakery.eaves).toBe(8)
    expect(bakery.wallSurface).toBe('brick:#b35a3c')
    expect(bakery.roof?.type).toBe('gable')
    expect(bakery.roof?.surface).toBe('#8b2500')
    expect(bakery.roof?.ridgeAngle).toBeDefined()

    const linde = scene.buildings.find((b) => b.id === 'way-202')!
    expect(linde.height).toBeCloseTo(10.82, 2)
    expect(linde.floors).toBe(3)
    expect(linde.roof?.type).toBe('hip')
    expect(linde.roofSurface).toBe('slate')
    expect(linde.wallSurface).toBe('plaster:#f5eedc')

    const cafe = scene.buildings.find((b) => b.id === 'way-203')!
    expect(cafe.height).toBe(12)
    expect(cafe.roof?.type).toBe('flat')
    expect(cafe.use).toBe('cafe')

    const atelier = scene.buildings.find((b) => b.id === 'way-204')!
    expect(atelier.roof?.type).toBe('shed')
    expect(atelier.roof?.fallAngle).toBe(90) // OSM "E" -> 90°
    expect(atelier.roof?.pitch).toBe(18)

    const rathaus = scene.buildings.find((b) => b.id === 'way-205')!
    expect(rathaus.parts).toHaveLength(2)
    expect(rathaus.parts![0]!.roof?.type).toBe('gable')
    expect(rathaus.parts![1]!.height).toBe(16)
    expect(rathaus.parts![1]!.minHeight).toBe(0)
    expect(rathaus.parts![1]!.roof?.type).toBe('hip')

    const pavillon = scene.buildings.find((b) => b.id === 'way-208')!
    expect(pavillon.name).toBe('Pavillon')
    expect(pavillon.height).toBe(6.5)

    // Roads: 3 surface roads (tunnel way-104 skipped, pedestrian plaza way-100 is GeoOpen).
    expect(scene.ways.map((w) => w.id)).toEqual(['way-101', 'way-102', 'way-103'])
    expect(scene.ways[0]!.wide).toBe(6.4) // 2 lanes * 3.2 m
    expect(scene.ways[1]!.wide).toBe(6.5) // explicit width
    expect(scene.ways[2]!.is).toBe('footpath')
    expect(scene.ways[2]!.wide).toBe(2)

    // Open spaces: Marktplatz square + Stadtpark green.
    expect(scene.open).toHaveLength(2)
    expect(scene.open.find((o) => o.id === 'way-100')?.is).toBe('square')
    expect(scene.open.find((o) => o.id === 'way-301')?.is).toBe('green')

    // Canal & trees.
    expect(scene.canals).toHaveLength(1)
    expect(scene.canals![0]!.wide).toBe(8)
    // 3 individual tree nodes + 400 m² wood / 80 = 5 => 8 trees.
    expect(scene.trees).toBe(8)
  })

  test('importOverpass produces valid houses, valid scenery, and grows cleanly', async () => {
    const result = importOverpass(response, { origin: ORIGIN, size: 300 })

    expect(result.houses).toHaveLength(6)
    for (const h of result.houses) {
      expect(validateHouse(h.house), `house ${h.id}`).toEqual([])
    }

    // Rathaus has 2 parts -> 2 roofs.
    const rathaus = result.houses.find((h) => h.sourceId === 'way-205')!
    expect(rathaus.house.roofs).toHaveLength(2)

    expect(checkScenery(result.scenery)).toEqual([])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toEqual([])
    expect(growth.grown).toBeDefined()
    expect(result.stats.placedInScenery).toBeGreaterThan(0)
  })
})

describe('Overpass out body + multipolygon stitching', () => {
  test('resolves separate node elements and stitches reversed outer ways of multipolygon relations', async () => {
    const nodeCoords: [number, P2][] = [
      // Road nodes (east-west through origin and crossing scene bounds)
      [1, [-150, 2]],
      [2, [0, 0]],
      [3, [150, 2]],
      // Plaza multipolygon outer ring (2 ways, second way REVERSED!)
      [10, [-10, -8]],
      [11, [10, -8]],
      [12, [10, 8]],
      [13, [-10, 8]],
      // Building multipolygon outer ring (3 ways, middle way REVERSED!)
      [20, [16, 6]],
      [21, [30, 6]],
      [22, [30, 16]],
      [23, [16, 16]],
      // Inner courtyard hole (should be ignored for outer ring)
      [30, [20, 9]],
      [31, [26, 9]],
      [32, [26, 13]],
      [33, [20, 13]],
    ]

    const elements: OverpassElement[] = [
      ...nodeCoords.map(([id, [x, y]]): OverpassElement => ({ type: 'node', id, ...pt(x, y) })),
      {
        type: 'way',
        id: 1001,
        nodes: [1, 2, 3],
        tags: { highway: 'residential', name: 'Dorfstrasse' },
      },
      // Plaza outer member ways (way 1011 is reversed: [10, 13, 12] instead of [12, 13, 10])
      { type: 'way', id: 1010, nodes: [10, 11, 12] },
      { type: 'way', id: 1011, nodes: [10, 13, 12] },
      {
        type: 'relation',
        id: 2010,
        tags: { type: 'multipolygon', place: 'square', name: 'Dorfplatz' },
        members: [
          { type: 'way', ref: 1010, role: 'outer' },
          { type: 'way', ref: 1011, role: 'outer' },
        ],
      },
      // Building outer member ways (3 segments, 1021 reversed: [22, 21] instead of [21, 22]) + inner ring
      { type: 'way', id: 1020, nodes: [20, 21] },
      { type: 'way', id: 1021, nodes: [22, 21] },
      { type: 'way', id: 1022, nodes: [22, 23, 20] },
      { type: 'way', id: 1023, nodes: [30, 31, 32, 33, 30] },
      {
        type: 'relation',
        id: 2020,
        tags: {
          type: 'multipolygon',
          building: 'yes',
          name: 'Vierseithof',
          height: '9.5 m',
          'roof:shape': 'gable',
          'roof:colour': 'terracotta',
        },
        members: [
          { type: 'way', ref: 1020, role: 'outer' },
          { type: 'way', ref: 1021, role: 'outer' },
          { type: 'way', ref: 1022, role: 'outer' },
          { type: 'way', ref: 1023, role: 'inner' },
        ],
      },
    ]

    const result = importOverpass({ elements }, { origin: ORIGIN, size: 260 })
    expect(result.houses).toHaveLength(1)
    expect(result.houses[0]!.sourceId).toBe('relation-2020')
    expect(result.houses[0]!.name).toBe('Vierseithof')
    expect(result.houses[0]!.half[0]).toBeCloseTo(7, 0)
    expect(result.houses[0]!.half[1]).toBeCloseTo(5, 0)

    for (const h of result.houses) {
      expect(validateHouse(h.house)).toEqual([])
    }
    expect(checkScenery(result.scenery)).toEqual([])
    const growth = await growScenery(result.scenery)
    expect(growth.problems).toEqual([])
    expect(growth.grown).toBeDefined()
    expect(result.stats.placedInScenery).toBe(1)
  })
})

describe('Water detection and origin auto-computation', () => {
  test('detects river, lake, and coastline side into GeoScene.water', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 1,
          geometry: lineGeom([
            [-80, 40],
            [80, 40],
          ]),
          tags: { waterway: 'river', name: 'Tauber' },
        },
        {
          type: 'way',
          id: 2,
          geometry: rectGeom(30, 30, 60, 50),
          tags: { natural: 'water', water: 'lake', name: 'Waldsee' },
        },
        {
          type: 'way',
          id: 3,
          geometry: lineGeom([
            [-100, -110],
            [0, -110],
            [100, -110],
          ]),
          tags: { natural: 'coastline' },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })
    expect(scene.water).toEqual({
      river: 'Tauber',
      lake: 'Waldsee',
      sea: 'south',
    })
  })

  test('computes origin from bbox center or element median when explicit origin is omitted', () => {
    const bbox: GeoBbox = [10.0, 49.0, 10.2, 49.2]
    const fromBbox = parseOverpass({ elements: [] }, { bbox })
    expect(fromBbox.origin.lon).toBeCloseTo(10.1, 6)
    expect(fromBbox.origin.lat).toBeCloseTo(49.1, 6)
    expect(fromBbox.origin.elevation).toBe(0)

    const fromElements = parseOverpass({
      elements: [
        { type: 'node', id: 1, lat: 48.1, lon: 11.5, tags: { natural: 'tree' } },
        { type: 'node', id: 2, lat: 48.2, lon: 11.6, tags: { natural: 'tree' } },
        { type: 'node', id: 3, lat: 48.9, lon: 12.5, tags: { natural: 'tree' } },
      ],
    })
    expect(fromElements.origin.lat).toBeCloseTo(48.2, 6)
    expect(fromElements.origin.lon).toBeCloseTo(11.6, 6)
  })
})

describe('Way classification and filtering', () => {
  test('keeps footways/paths as footpath (leaving car-free promotion to buildGeoScenery) and excludes sidewalks', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 1,
          geometry: lineGeom([
            [-30, 0],
            [30, 0],
          ]),
          tags: { highway: 'footway', name: 'Calle Larga' },
        },
        {
          type: 'way',
          id: 2,
          geometry: lineGeom([
            [-30, 10],
            [30, 10],
          ]),
          tags: { highway: 'path', name: 'Old Wynd', width: '3.2 m' },
        },
        {
          type: 'way',
          id: 3,
          geometry: lineGeom([
            [-30, 20],
            [30, 20],
          ]),
          tags: { highway: 'footway' },
        },
        {
          type: 'way',
          id: 4,
          geometry: lineGeom([
            [-30, 30],
            [30, 30],
          ]),
          tags: { highway: 'cycleway', name: 'Radweg' },
        },
        {
          type: 'way',
          id: 5,
          geometry: lineGeom([
            [-30, 40],
            [30, 40],
          ]),
          tags: { highway: 'footway', footway: 'sidewalk', name: 'Calle Larga' },
        },
        {
          type: 'way',
          id: 6,
          geometry: lineGeom([
            [-30, 50],
            [30, 50],
          ]),
          tags: { highway: 'footway', name: 'Sotoportego', covered: 'yes' },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })
    expect(scene.ways.map((w) => [w.id, w.is, w.wide])).toEqual([
      ['way-1', 'footpath', 2],
      ['way-2', 'footpath', 3.2],
      ['way-3', 'footpath', 2],
      ['way-4', 'footpath', 2.5],
      ['way-6', 'footpath', 2],
    ])
  })

  test('excludes parking_aisle, driveway, drive-through and emergency_access service roads while keeping alleys', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 10,
          geometry: lineGeom([
            [-20, 0],
            [20, 0],
          ]),
          tags: { highway: 'service', service: 'parking_aisle' },
        },
        {
          type: 'way',
          id: 11,
          geometry: lineGeom([
            [-20, 10],
            [20, 10],
          ]),
          tags: { highway: 'service', service: 'driveway' },
        },
        {
          type: 'way',
          id: 12,
          geometry: lineGeom([
            [-20, 20],
            [20, 20],
          ]),
          tags: { highway: 'service', service: 'drive-through' },
        },
        {
          type: 'way',
          id: 13,
          geometry: lineGeom([
            [-20, 30],
            [20, 30],
          ]),
          tags: { highway: 'service', service: 'emergency_access' },
        },
        {
          type: 'way',
          id: 14,
          geometry: lineGeom([
            [-20, 40],
            [20, 40],
          ]),
          tags: { highway: 'service', service: 'alley', name: 'Back Alley' },
        },
        {
          type: 'way',
          id: 15,
          geometry: lineGeom([
            [-20, 50],
            [20, 50],
          ]),
          tags: { highway: 'service' },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })
    expect(scene.ways.map((w) => [w.id, w.is])).toEqual([
      ['way-14', 'alley'],
      ['way-15', 'alley'],
    ])
  })

  test('excludes covered canals and streams while keeping uncovered canals', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 20,
          geometry: lineGeom([
            [-40, 0],
            [40, 0],
          ]),
          tags: { waterway: 'canal', covered: 'yes', name: 'Culverted Canal' },
        },
        {
          type: 'way',
          id: 21,
          geometry: lineGeom([
            [-40, 10],
            [40, 10],
          ]),
          tags: { waterway: 'stream', covered: 'yes', name: 'Duessel' },
        },
        {
          type: 'way',
          id: 22,
          geometry: lineGeom([
            [-40, 20],
            [40, 20],
          ]),
          tags: { waterway: 'canal', name: 'Rio San Barnaba', width: '9 m' },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })
    expect(scene.canals).toHaveLength(1)
    expect(scene.canals![0]!.id).toBe('way-22')
    expect(scene.canals![0]!.wide).toBe(9)
  })
})
