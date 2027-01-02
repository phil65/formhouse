import { describe, expect, test } from 'bun:test'
import { importSingleHouse, mergeGeoScenes } from '../src/geo/compose.js'
import * as fronts from '../src/geo/fronts/index.js'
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
import { guessRoofs } from '../src/geo/roofs.js'
import type { GeoBbox, GeoOrigin, GeoScene } from '../src/geo/types.js'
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

describe('Public transport, surface railways and urban POIs', () => {
  const bbox: GeoBbox = [10.175, 49.375, 10.183, 49.379]

  test('overpassQuery includes transit and POI selectors by default and respects toggles', () => {
    const qDefault = overpassQuery(bbox)
    expect(qDefault).toContain('nwr["highway"="bus_stop"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain(
      'nwr["public_transport"~"^(platform|stop_position|station)$"](49.375,10.175,49.379,10.183);',
    )
    expect(qDefault).toContain(
      'nwr["railway"~"^(station|halt|tram_stop|subway_entrance)$"](49.375,10.175,49.379,10.183);',
    )
    expect(qDefault).toContain('nwr["amenity"="bus_station"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain('nwr["amenity"="ferry_terminal"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain(
      'way["railway"~"^(rail|tram|light_rail|subway|monorail|funicular)$"](49.375,10.175,49.379,10.183);',
    )
    expect(qDefault).toContain('nwr["amenity"="fountain"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain('node["amenity"="bench"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain('node["amenity"="post_box"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain('node["emergency"="fire_hydrant"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain('nwr["shop"~"^(newsagent|kiosk)$"](49.375,10.175,49.379,10.183);')
    expect(qDefault).toContain('node["highway"="traffic_signals"](49.375,10.175,49.379,10.183);')

    const qNoTransit = overpassQuery(bbox, { transit: false })
    expect(qNoTransit).not.toContain('highway"="bus_stop')
    expect(qNoTransit).not.toContain('public_transport')
    expect(qNoTransit).not.toContain('railway')
    expect(qNoTransit).not.toContain('amenity"="bus_station')
    expect(qNoTransit).not.toContain('amenity"="ferry_terminal')
    expect(qNoTransit).toContain('nwr["amenity"="fountain"]')
    expect(qNoTransit).toContain('node["amenity"="bench"]')
    expect(qNoTransit).toContain('node["amenity"="post_box"]')
    expect(qNoTransit).toContain('node["emergency"="fire_hydrant"]')
    expect(qNoTransit).toContain('nwr["shop"~"^(newsagent|kiosk)$"]')
    expect(qNoTransit).toContain('node["highway"="traffic_signals"]')

    const qNoPois = overpassQuery(bbox, { pois: false })
    expect(qNoPois).toContain('highway"="bus_stop')
    expect(qNoPois).toContain('nwr["amenity"="bus_station"]')
    expect(qNoPois).toContain('nwr["amenity"="ferry_terminal"]')
    expect(qNoPois).not.toContain('amenity"="fountain')
    expect(qNoPois).not.toContain('amenity"="bench')
    expect(qNoPois).not.toContain('amenity"="post_box')
    expect(qNoPois).not.toContain('emergency"="fire_hydrant')
    expect(qNoPois).not.toContain('newsagent|kiosk')
    expect(qNoPois).not.toContain('highway"="traffic_signals')
  })

  test('deduplicates co-located stop_position and platform/bus_stop pairs, preferring platform coords and merging metadata', () => {
    const data: OverpassResponse = {
      elements: [
        // Stop position appears BEFORE the platform node (6 m away) -> platform must still win position.
        {
          type: 'node',
          id: 1001,
          ...pt(10, 0),
          tags: {
            public_transport: 'stop_position',
            bus: 'yes',
            name: 'Neumarkt',
            route_ref: '136;146',
            network: 'VRS',
          },
        },
        {
          type: 'node',
          id: 1002,
          ...pt(10, 6),
          tags: {
            highway: 'bus_stop',
            public_transport: 'platform',
            name: 'Neumarkt',
            route_ref: '146, 153',
            operator: 'KVB',
            shelter: 'yes',
          },
        },
        // Unnamed platform way paired with a named stop_position 8 m away -> keeps platform centroid and inherits name/lines.
        {
          type: 'way',
          id: 1003,
          geometry: lineGeom([
            [50, 8],
            [62, 8],
          ]),
          tags: {
            public_transport: 'platform',
            tram: 'yes',
            shelter: 'no',
          },
        },
        {
          type: 'node',
          id: 1004,
          ...pt(56, 0),
          tags: {
            railway: 'tram_stop',
            public_transport: 'stop_position',
            name: 'Heumarkt',
            lines: '1; 7; 9; 1',
            operator: 'KVB',
          },
        },
        // Farther bus stop with same name (> 14 m away) -> must NOT merge.
        {
          type: 'node',
          id: 1005,
          ...pt(10, 26),
          tags: {
            highway: 'bus_stop',
            name: 'Neumarkt',
            ref: 'DE:05315:99999', // long stop pole code -> ignored
          },
        },
        // Nearby bus stop with a DIFFERENT name (8 m away) -> must NOT merge.
        {
          type: 'node',
          id: 1006,
          ...pt(18, 6),
          tags: {
            highway: 'bus_stop',
            name: 'Appellhofplatz',
            ref: '132',
          },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })
    expect(scene.pois).toHaveLength(4)

    const neumarkt = scene.pois!.find((p) => p.id === 'node-1002')!
    expect(neumarkt).toBeDefined()
    expect(neumarkt.kind).toBe('bus_stop')
    expect(neumarkt.at[0]).toBeCloseTo(10, 1)
    expect(neumarkt.at[1]).toBeCloseTo(6, 1)
    expect(neumarkt.name).toBe('Neumarkt')
    expect(neumarkt.operator).toBe('KVB')
    expect(neumarkt.shelter).toBe(true)
    expect(neumarkt.lines).toEqual(['146', '153', '136'])

    const heumarkt = scene.pois!.find((p) => p.id === 'way-1003')!
    expect(heumarkt).toBeDefined()
    expect(heumarkt.kind).toBe('tram_stop')
    expect(heumarkt.at[0]).toBeCloseTo(56, 1)
    expect(heumarkt.at[1]).toBeCloseTo(8, 1)
    expect(heumarkt.name).toBe('Heumarkt')
    expect(heumarkt.operator).toBe('KVB')
    expect(heumarkt.shelter).toBe(false)
    expect(heumarkt.lines).toEqual(['1', '7', '9'])

    const farNeumarkt = scene.pois!.find((p) => p.id === 'node-1005')!
    expect(farNeumarkt.lines).toBeUndefined()

    const appellhof = scene.pois!.find((p) => p.id === 'node-1006')!
    expect(appellhof.lines).toEqual(['132'])
  })

  test('parses stations, subway entrances, non-building stop polygons and urban POIs', () => {
    const data: OverpassResponse = {
      elements: [
        // Station building with railway=station -> MUST produce BOTH a building AND a train_station POI.
        {
          type: 'way',
          id: 2001,
          geometry: rectGeom(-20, 10, 20, 30),
          tags: {
            building: 'train_station',
            railway: 'station',
            name: 'Hauptbahnhof',
            operator: 'DB Station&Service',
            height: '15 m',
          },
        },
        // Bus stop polygon tagged with building=roof -> must NEVER become a building, only a bus_stop POI.
        {
          type: 'way',
          id: 2002,
          geometry: rectGeom(30, 10, 36, 13),
          tags: {
            building: 'roof',
            highway: 'bus_stop',
            name: 'Breslauer Platz',
            shelter: 'yes',
          },
        },
        // Tram stop polygon tagged with building=yes -> must NEVER become a building, only a tram_stop POI.
        {
          type: 'way',
          id: 2003,
          geometry: rectGeom(45, 10, 51, 13),
          tags: {
            building: 'yes',
            railway: 'tram_stop',
            name: 'Dom/Hbf',
          },
        },
        // Bus station without railway -> bus_stop.
        {
          type: 'node',
          id: 2004,
          ...pt(-40, 0),
          tags: { amenity: 'bus_station', public_transport: 'station', name: 'ZOB' },
        },
        // Subway entrance & ferry terminal.
        {
          type: 'node',
          id: 2005,
          ...pt(5, 5),
          tags: { railway: 'subway_entrance', name: 'Ausgang Dom', direction: 'N' },
        },
        {
          type: 'node',
          id: 2006,
          ...pt(-50, -30),
          tags: { amenity: 'ferry_terminal', name: 'Rheinfähre' },
        },
        // Urban POIs: fountain (as closed way), bench, mailbox, hydrant, newsstand, traffic light.
        {
          type: 'way',
          id: 2007,
          geometry: rectGeom(-4, -14, 4, -6),
          tags: { amenity: 'fountain', name: 'Heinzelmännchenbrunnen' },
        },
        {
          type: 'node',
          id: 2008,
          ...pt(12, -10),
          tags: { amenity: 'bench' },
        },
        {
          type: 'node',
          id: 2009,
          ...pt(16, -10),
          tags: { amenity: 'post_box', operator: 'Deutsche Post', ref: '50667' },
        },
        {
          type: 'node',
          id: 2010,
          ...pt(20, -10),
          tags: { emergency: 'fire_hydrant', ref: '42' },
        },
        {
          type: 'node',
          id: 2011,
          ...pt(24, -10),
          tags: { shop: 'newsagent', name: 'Kiosk am Dom' },
        },
        {
          type: 'node',
          id: 2012,
          ...pt(28, -10),
          tags: { highway: 'traffic_signals' },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })

    // Only the train_station building should be a GeoBuilding (bus_stop & tram_stop polygons excluded).
    expect(scene.buildings).toHaveLength(1)
    expect(scene.buildings[0]!.id).toBe('way-2001')
    expect(scene.buildings[0]!.use).toBe('train_station')

    const byId = new Map(scene.pois!.map((p) => [p.id, p]))
    expect(byId.size).toBe(12)

    expect(byId.get('way-2001')?.kind).toBe('train_station')
    expect(byId.get('way-2001')?.at).toEqual([0, 20])
    expect(byId.get('way-2001')?.operator).toBe('DB Station&Service')

    expect(byId.get('way-2002')?.kind).toBe('bus_stop')
    expect(byId.get('way-2002')?.shelter).toBe(true)
    expect(byId.get('way-2003')?.kind).toBe('tram_stop')
    expect(byId.get('node-2004')?.kind).toBe('bus_stop')
    expect(byId.get('node-2005')?.kind).toBe('subway_entrance')
    expect(byId.get('node-2005')?.rotation).toBe(180)
    expect(byId.get('node-2006')?.kind).toBe('ferry_terminal')

    expect(byId.get('way-2007')?.kind).toBe('fountain')
    expect(byId.get('way-2007')?.at).toEqual([0, -10])
    expect(byId.get('node-2008')?.kind).toBe('bench')
    expect(byId.get('node-2009')?.kind).toBe('mailbox')
    expect(byId.get('node-2009')?.lines).toBeUndefined()
    expect(byId.get('node-2010')?.kind).toBe('hydrant')
    expect(byId.get('node-2010')?.lines).toBeUndefined()
    expect(byId.get('node-2011')?.kind).toBe('newsstand')
    expect(byId.get('node-2012')?.kind).toBe('traffic_light')
  })

  test('parses surface tram and rail tracks with gauge and electrified while excluding underground tunnels', () => {
    const data: OverpassResponse = {
      elements: [
        // Surface tram track with gauge & overhead contact_line.
        {
          type: 'way',
          id: 3001,
          geometry: lineGeom([
            [-80, 0],
            [0, 0],
            [80, 0],
          ]),
          tags: {
            railway: 'tram',
            name: 'Linie 1',
            gauge: '1435',
            electrified: 'contact_line',
          },
        },
        // Surface non-electrified narrow-gauge rail with ref fallback name.
        {
          type: 'way',
          id: 3002,
          geometry: lineGeom([
            [-60, 20],
            [60, 20],
          ]),
          tags: {
            railway: 'rail',
            ref: 'RB 25',
            gauge: '1000',
            electrified: 'no',
          },
        },
        // Surface light_rail.
        {
          type: 'way',
          id: 3003,
          geometry: lineGeom([
            [-50, -20],
            [50, -20],
          ]),
          tags: {
            railway: 'light_rail',
            name: 'Stadtbahn',
            electrified: 'yes',
          },
        },
        // Underground subway tunnel (tunnel=yes) -> excluded.
        {
          type: 'way',
          id: 3004,
          geometry: lineGeom([
            [-80, -40],
            [80, -40],
          ]),
          tags: {
            railway: 'subway',
            name: 'U-Bahn Tunnel',
            tunnel: 'yes',
            layer: '-1',
          },
        },
        // Underground track (location=underground) -> excluded.
        {
          type: 'way',
          id: 3005,
          geometry: lineGeom([
            [-80, -50],
            [80, -50],
          ]),
          tags: {
            railway: 'tram',
            location: 'underground',
          },
        },
        // Negative layer rail without tunnel tag -> excluded.
        {
          type: 'way',
          id: 3006,
          geometry: lineGeom([
            [-80, -60],
            [80, -60],
          ]),
          tags: {
            railway: 'rail',
            layer: '-2',
          },
        },
        // Covered rail track -> excluded.
        {
          type: 'way',
          id: 3007,
          geometry: lineGeom([
            [-80, -70],
            [80, -70],
          ]),
          tags: {
            railway: 'rail',
            covered: 'yes',
          },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })
    expect(scene.railways).toHaveLength(3)

    const tram = scene.railways!.find((r) => r.id === 'rail-3001')!
    expect(tram.kind).toBe('tram')
    expect(tram.name).toBe('Linie 1')
    expect(tram.gauge).toBe(1435)
    expect(tram.electrified).toBe(true)
    expect(tram.line).toHaveLength(3)

    const rail = scene.railways!.find((r) => r.id === 'rail-3002')!
    expect(rail.kind).toBe('rail')
    expect(rail.name).toBe('RB 25')
    expect(rail.gauge).toBe(1000)
    expect(rail.electrified).toBe(false)

    const lightRail = scene.railways!.find((r) => r.id === 'rail-3003')!
    expect(lightRail.kind).toBe('light_rail')
    expect(lightRail.name).toBe('Stadtbahn')
    expect(lightRail.gauge).toBeUndefined()
    expect(lightRail.electrified).toBe(true)
  })

  test('keeps opposite-direction platforms separate while merging co-located stop_positions, exact duplicates and station building/node pairs', () => {
    const data: OverpassResponse = {
      elements: [
        // Two opposite-direction bus platforms 8.85 m apart across a street -> MUST remain 2 distinct stops.
        {
          type: 'node',
          id: 4001,
          ...pt(0, 0),
          tags: {
            highway: 'bus_stop',
            public_transport: 'platform',
            name: 'Rudolfplatz',
            shelter: 'yes',
          },
        },
        {
          type: 'node',
          id: 4002,
          ...pt(0, 8.85),
          tags: {
            highway: 'bus_stop',
            public_transport: 'platform',
            name: 'Rudolfplatz',
            shelter: 'no',
          },
        },
        // Stop position 6 m south of platform 4001 -> merges into nearest platform (4001), NOT 4002.
        {
          type: 'node',
          id: 4003,
          ...pt(0, -6),
          tags: {
            public_transport: 'stop_position',
            bus: 'yes',
            name: 'Rudolfplatz',
            route_ref: '136;146',
            operator: 'KVB',
          },
        },
        // Duplicate node + way for the exact same physical tram platform (2.0 m apart <= 3 m) -> merges into 1.
        {
          type: 'node',
          id: 4004,
          ...pt(40, 0),
          tags: {
            railway: 'tram_stop',
            public_transport: 'platform',
            name: 'Zülpicher Platz',
          },
        },
        {
          type: 'way',
          id: 4005,
          geometry: lineGeom([
            [38, 2],
            [46, 2],
          ]),
          tags: {
            public_transport: 'platform',
            tram: 'yes',
            name: 'Zülpicher Platz',
            lines: '9;12',
          },
        },
        // Opposite-direction tram platform 8.85 m north of 4004 -> MUST remain separate.
        {
          type: 'node',
          id: 4006,
          ...pt(40, 8.85),
          tags: {
            railway: 'tram_stop',
            name: 'Zülpicher Platz',
          },
        },
        // Station building way + station node 22 m apart with compatible name -> deduplicate within 30 m.
        {
          type: 'way',
          id: 4007,
          geometry: rectGeom(-60, -20, -30, 0),
          tags: {
            building: 'train_station',
            name: 'Köln Süd',
            height: '12 m',
          },
        },
        {
          type: 'node',
          id: 4008,
          ...pt(-45, 12),
          tags: {
            railway: 'station',
            name: 'Köln Süd',
            operator: 'DB Station&Service',
          },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })

    const rudolfplatz = scene.pois!.filter((p) => p.name === 'Rudolfplatz')
    expect(rudolfplatz).toHaveLength(2)
    const p1 = rudolfplatz.find((p) => p.id === 'node-4001')!
    const p2 = rudolfplatz.find((p) => p.id === 'node-4002')!
    expect(p1.lines).toEqual(['136', '146'])
    expect(p1.operator).toBe('KVB')
    expect(p1.shelter).toBe(true)
    expect(p2.lines).toBeUndefined()
    expect(p2.shelter).toBe(false)

    // 4004 and 4005 (2 m apart) merged; 4006 (8.85 m away) stayed separate.
    const zuelpicher = scene.pois!.filter((p) => p.name === 'Zülpicher Platz')
    expect(zuelpicher).toHaveLength(2)
    const z1 = zuelpicher.find((p) => p.id === 'node-4004')!
    expect(z1.lines).toEqual(['9', '12'])
    expect(zuelpicher.find((p) => p.id === 'node-4006')).toBeDefined()

    // Station building + station node 22 m apart merged into 1 train_station POI, while keeping the building.
    expect(scene.buildings).toHaveLength(1)
    expect(scene.buildings[0]!.id).toBe('way-4007')
    const koelnSued = scene.pois!.filter((p) => p.name === 'Köln Süd')
    expect(koelnSued).toHaveLength(1)
    expect(koelnSued[0]!.kind).toBe('train_station')
    expect(koelnSued[0]!.operator).toBe('DB Station&Service')
  })

  test('classifies specific transit modes before generic station, filters underground transit, and emits building=train_station POIs', () => {
    const data: OverpassResponse = {
      elements: [
        // Ferry terminal also tagged public_transport=station -> MUST be ferry_terminal, not train_station.
        {
          type: 'node',
          id: 5001,
          ...pt(0, 0),
          tags: {
            amenity: 'ferry_terminal',
            public_transport: 'station',
            name: 'Anleger Altstadt',
          },
        },
        // Generic public_transport=station with tram=yes (no train=yes) -> tram_stop.
        {
          type: 'node',
          id: 5002,
          ...pt(20, 0),
          tags: {
            public_transport: 'station',
            tram: 'yes',
            name: 'Ebertplatz Tram',
          },
        },
        // Generic public_transport=station with ferry=yes (no train=yes) -> ferry_terminal.
        {
          type: 'node',
          id: 5003,
          ...pt(40, 0),
          tags: {
            public_transport: 'station',
            ferry: 'yes',
            name: 'Fähranleger Süd',
          },
        },
        // Underground metro station (station=subway) -> MUST NOT emit a surface train_station POI.
        {
          type: 'node',
          id: 5004,
          ...pt(-20, 0),
          tags: {
            railway: 'station',
            station: 'subway',
            name: 'U-Bf Dom/Hbf',
          },
        },
        // Underground station via negative layer -> MUST NOT emit a surface train_station POI.
        {
          type: 'node',
          id: 5005,
          ...pt(-40, 0),
          tags: {
            railway: 'station',
            layer: '-1',
            name: 'Tiefbahnhof',
          },
        },
        // Underground station via subway=yes (no train/light_rail/tram) -> MUST NOT emit.
        {
          type: 'node',
          id: 5006,
          ...pt(-60, 0),
          tags: {
            public_transport: 'station',
            subway: 'yes',
            name: 'U-Bf Poststraße',
          },
        },
        // Underground platform (location=underground) and tunnel tram_stop -> MUST NOT emit.
        {
          type: 'node',
          id: 5007,
          ...pt(-20, -20),
          tags: {
            public_transport: 'platform',
            bus: 'yes',
            location: 'underground',
            name: 'Tiefbussteig',
          },
        },
        {
          type: 'node',
          id: 5008,
          ...pt(-40, -20),
          tags: {
            railway: 'tram_stop',
            tunnel: 'yes',
            name: 'U-Tram',
          },
        },
        // Subway entrance tagged subway=yes -> MUST STILL emit subway_entrance.
        {
          type: 'node',
          id: 5009,
          ...pt(-20, 20),
          tags: {
            railway: 'subway_entrance',
            subway: 'yes',
            name: 'Eingang Nord',
          },
        },
        // Mixed surface train + subway station -> MUST STILL emit train_station.
        {
          type: 'node',
          id: 5010,
          ...pt(60, 0),
          tags: {
            railway: 'station',
            subway: 'yes',
            train: 'yes',
            name: 'Bahnhof Deutz',
          },
        },
        // Station building way WITHOUT railway=station -> MUST emit BOTH a building AND a train_station POI.
        {
          type: 'way',
          id: 5011,
          geometry: rectGeom(10, 20, 30, 36),
          tags: {
            building: 'train_station',
            name: 'Alter Bahnhof',
            height: '11 m',
          },
        },
        // Multipolygon building=train_station relation WITHOUT railway=station -> BOTH building AND train_station POI.
        {
          type: 'way',
          id: 5012,
          geometry: rectGeom(-30, 30, -10, 44),
        },
        {
          type: 'relation',
          id: 5013,
          tags: {
            type: 'multipolygon',
            building: 'train_station',
            name: 'Westbahnhof',
            height: '14 m',
          },
          members: [{ type: 'way', ref: 5012, role: 'outer' }],
        },
        // Bus station with underground railway=station -> stays bus_stop, not train_station.
        {
          type: 'node',
          id: 5014,
          ...pt(80, 0),
          tags: {
            amenity: 'bus_station',
            railway: 'station',
            station: 'subway',
            name: 'ZOB Nord',
          },
        },
      ],
    }

    const scene = parseOverpass(data, { origin: ORIGIN })

    expect(scene.buildings.map((b) => b.id).sort()).toEqual(['relation-5013', 'way-5011'])

    const byId = new Map(scene.pois!.map((p) => [p.id, p]))
    expect(byId.get('node-5001')?.kind).toBe('ferry_terminal')
    expect(byId.get('node-5002')?.kind).toBe('tram_stop')
    expect(byId.get('node-5003')?.kind).toBe('ferry_terminal')
    expect(byId.has('node-5004')).toBe(false)
    expect(byId.has('node-5005')).toBe(false)
    expect(byId.has('node-5006')).toBe(false)
    expect(byId.has('node-5007')).toBe(false)
    expect(byId.has('node-5008')).toBe(false)
    expect(byId.get('node-5009')?.kind).toBe('subway_entrance')
    expect(byId.get('node-5010')?.kind).toBe('train_station')
    expect(byId.get('way-5011')?.kind).toBe('train_station')
    expect(byId.get('way-5011')?.at).toEqual([20, 28])
    expect(byId.get('relation-5013')?.kind).toBe('train_station')
    expect(byId.get('relation-5013')?.at).toEqual([-20, 37])
    expect(byId.get('node-5014')?.kind).toBe('bus_stop')
    expect(byId.size).toBe(8)
  })

  test('review #7: roof:shape=cone keeps regular roof type gable as on main while setting shape="cone" for shells', () => {
    const data: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 9001,
          geometry: rectGeom(0, 0, 10, 8),
          tags: { building: 'yes', height: '12', 'roof:shape': 'cone', 'roof:height': '4' },
        },
      ],
    }
    const scene = parseOverpass(data, { origin: ORIGIN })
    const b = scene.buildings[0]!
    expect(b.roof?.type).toBe('gable')
    expect(b.roof?.shape).toBe('cone')
    expect(b.roof?.eaves).toBe(8)
    expect(b.roof?.top).toBe(12)
  })
})

test('building queries include tenants, and only the smallest enclosing building gets each one', () => {
  const box: GeoBbox = [10.175, 49.375, 10.183, 49.379]
  expect(overpassQuery(box)).toContain('node["shop"]')
  expect(overpassQuery(box)).toContain('cafe|restaurant|bar|pub|fast_food|pharmacy|bank')
  expect(overpassQuery(box, { buildings: false })).not.toContain('node["shop"]')
  const buildings: OverpassElement[] = [
    { type: 'node', id: 13, ...pt(15, 15), tags: { amenity: 'school' } },
    { type: 'way', id: 1, tags: { building: 'apartments' }, geometry: rectGeom(1, 1, 6, 6) },
    {
      type: 'relation',
      id: 2,
      tags: { type: 'multipolygon', building: 'yes' },
      members: [
        { type: 'way', ref: 3, role: 'outer', geometry: rectGeom(0, 0, 20, 20) },
        { type: 'way', ref: 4, role: 'inner', geometry: rectGeom(8, 8, 12, 12) },
      ],
    },
  ]
  const elements: OverpassElement[] = [
    { type: 'node', id: 10, ...pt(2, 2), tags: { shop: 'bakery', name: ' Bread ' } },
    { type: 'node', id: 11, ...pt(10, 10), tags: { shop: 'supermarket' } },
    { type: 'node', id: 12, ...pt(15, 15), tags: { amenity: 'cafe' } },
    { type: 'node', id: 14, ...pt(3, 3), tags: { shop: 'no' } },
    { type: 'node', id: 15, ...pt(50, 50), tags: { shop: 'fishmonger' } },
    ...buildings,
  ]
  const scene = parseOverpass({ elements }, { origin: ORIGIN })
  expect(scene.buildings.find((b) => b.use === 'apartments')?.tenants).toEqual([
    { at: [2, 2], kind: 'bakery', name: 'Bread' },
  ])
  expect(scene.buildings.find((b) => !b.use)?.tenants).toEqual([{ at: [15, 15], kind: 'cafe' }])
  expect(parseOverpass({ elements }).origin).toEqual(parseOverpass({ elements: buildings }).origin)
})

test('a supermarket on the building keeps its OSM kind and the same roof guess as retail', () => {
  const elements: OverpassElement[] = [
    { type: 'way', id: 1, tags: { building: 'yes', shop: 'supermarket' }, geometry: rectGeom(0, 0, 15, 20) },
    { type: 'way', id: 2, tags: { building: 'retail' }, geometry: rectGeom(30, 0, 45, 20) },
  ]
  const scene = parseOverpass({ elements }, { origin: ORIGIN })
  expect(scene.buildings.map((b) => b.use)).toEqual(['supermarket', 'retail'])
  expect(guessRoofs(scene).buildings.map((b) => b.roof?.type)).toEqual(['flat', 'flat'])
  expect(guessRoofs(scene, 'gable').buildings.map((b) => b.roof?.type)).toEqual([undefined, undefined])
})

test('the address still identifies a school but only a real name goes on its sign', () => {
  const school = (name?: string) =>
    parseOverpass(
      {
        elements: [
          {
            type: 'way',
            id: 1,
            geometry: rectGeom(0, 0, 20, 14),
            tags: {
              building: 'school',
              'addr:street': 'Bonner Strasse',
              'addr:housenumber': '12',
              ...(name ? { name } : {}),
            },
          },
        ],
      },
      { origin: ORIGIN },
    )
  const signs = (scene: GeoScene) =>
    importSingleHouse(scene, 0)!.house.objects.flatMap((o) => o.parts?.flatMap((p) => (p.text ? [p.text] : [])) ?? [])
  const address = school()
  const named = school('South School')
  expect(address.buildings[0]!.name).toBe('Bonner Strasse 12')
  expect(signs(address)).toEqual([])
  expect(signs(named)).toEqual(['South School'])
  const merged = mergeGeoScenes(named, address)
  expect(merged.buildings[0]!.name).toBe('Bonner Strasse 12')
  expect(signs(merged)).toEqual(['South School'])
})

test('only points with no level or with the ground floor in their list or range become tenants', () => {
  const levels = [undefined, '0', '0;1', '-1;0', '0-2', '-2 - 1', '1', '-1', '10', '-2--1', '1-2', '0.5']
  const elements: OverpassElement[] = [
    { type: 'way', id: 1, tags: { building: 'apartments' }, geometry: rectGeom(0, 0, 20, 14) },
    ...levels.map((level, i): OverpassElement => ({
      type: 'node',
      id: i + 2,
      ...pt(2 + i, 3),
      tags: {
        name: level ?? 'unknown',
        ...(i % 2 ? { shop: 'shoes' } : { amenity: 'cafe' }),
        ...(level ? { level } : {}),
      },
    })),
  ]
  const scene = parseOverpass({ elements }, { origin: ORIGIN })
  expect(scene.buildings[0]!.tenants?.map((t) => t.name)).toEqual(['unknown', '0', '0;1', '-1;0', '0-2', '-2 - 1'])
})

test('every shop kind keeps its tag and gets the same roof guess as retail', () => {
  const shops = new Set([
    'bakery',
    'florist',
    ...Object.values(fronts)
      .filter((f) => f.shop)
      .flatMap((f) => f.is),
  ])
  for (const shop of shops) {
    const scene = parseOverpass(
      { elements: [{ type: 'way', id: 1, tags: { building: 'yes', shop }, geometry: rectGeom(0, 0, 20, 14) }] },
      { origin: ORIGIN },
    )
    const building = scene.buildings[0]!
    expect(building.shop).toBe(shop)
    expect(guessRoofs(scene).buildings[0]!.roof?.type).toBe('flat')
    expect(guessRoofs(scene, 'gable').buildings[0]!.roof).toBeUndefined()
  }
})
