import { describe, expect, test } from 'bun:test'
import { roofHeight, validateHouse } from '../src/index.js'
import { checkScenery, growScenery } from '../src/scenery/index.js'
import {
  buildGeoHouse,
  buildGeoScenery,
  importLod2,
  parseOverpass,
  type GeoScene,
  type OverpassResponse,
} from '../src/geo/index.js'

const ORIGIN = { lon: 10.0, lat: 50.0, elevation: 0 }

describe('geo core regression tests', () => {
  test('stairs without elevation sampler still emit valid levels for checkScenery and growScenery', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Main Road',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [170, 0],
          ],
        },
        {
          name: 'Hill Steps',
          is: 'stairs',
          wide: 2,
          line: [
            [0, 0],
            [0, 20],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene)
    expect(checkScenery(res.scenery)).toEqual([])
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.ways.some((w) => w.is === 'stairs' && w.levels?.length)).toBe(true)
  })

  test('simplifying a collinear main road keeps T-junction side streets connected', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'High Street',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [30, 0],
            [60, 0],
            [170, 0],
          ],
        },
        {
          name: 'Side Lane',
          is: 'lane',
          wide: 4,
          line: [
            [30, 0],
            [30, 40],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene)
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.importedWays).toBe(2)
  })

  test('buildings overlapping a canal are kept out of scenery plots so checkScenery stays clean', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Canal Road',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [170, 0],
          ],
        },
      ],
      canals: [
        {
          id: 'mill-canal',
          wide: 6,
          line: [
            [15, 10],
            [70, 10],
          ],
        },
      ],
      buildings: [
        {
          id: 'wet-house',
          footprint: [
            [26, 6],
            [34, 6],
            [34, 14],
            [26, 14],
          ],
          floors: 2,
        },
        {
          id: 'dry-house',
          footprint: [
            [26, -14],
            [34, -14],
            [34, -6],
            [26, -6],
          ],
          floors: 2,
        },
      ],
    }

    const res = buildGeoScenery(scene)
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.houses).toHaveLength(2)
    expect(res.stats.placedInScenery).toBe(1)
    expect(res.houses.find((h) => h.sourceId === 'wet-house')?.plot).toBeUndefined()
    expect(res.houses.find((h) => h.sourceId === 'dry-house')?.plot).toBeDefined()
  })

  test('unanchored road passing through origin falls back to a valid anchored street', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Floating Way',
          is: 'lane',
          wide: 4,
          line: [
            [-30, 20],
            [0, 0],
            [30, 20],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene)
    expect(checkScenery(res.scenery)).toEqual([])
  })

  test('shed and short-axis gable roofs infer exact pitch from eaves and top height', () => {
    // 10 x 10 m shed roof with eaves 6 m, top 9 m -> horizontal run is full 10 m, pitch = atan2(3, 10) ~= 16.7 deg.
    const shed = buildGeoHouse(
      {
        id: 'shed-box',
        footprint: [
          [-5, -5],
          [5, -5],
          [5, 5],
          [-5, 5],
        ],
        eaves: 6,
        roof: { type: 'shed', eaves: 6, top: 9, fallAngle: 0 },
      },
      { index: 0, allFootprints: [], ways: [], options: {} },
    )!
    expect(validateHouse(shed.house)).toEqual([])
    const shedRoof = shed.house.roofs[0]!
    expect(shedRoof.pitch).toBeCloseTo(16.7, 1)
    // Highest edge of a south-falling shed roof at y = +5 should equal ~9 m.
    expect(roofHeight(shedRoof, 0, 5)).toBeCloseTo(9, 1)

    // 16 x 8 m building with gable ridge along the SHORTER axis (y) -> half-span is 16/2 = 8 m, not 8/2 = 4 m!
    const shortGable = buildGeoHouse(
      {
        id: 'short-gable',
        footprint: [
          [-8, -4],
          [8, -4],
          [8, 4],
          [-8, 4],
        ],
        eaves: 6,
        frontAngle: 0,
        roof: { type: 'gable', eaves: 6, top: 10, ridgeAngle: 90 },
      },
      { index: 1, allFootprints: [], ways: [], options: {} },
    )!
    expect(validateHouse(shortGable.house)).toEqual([])
    const gRoof = shortGable.house.roofs[0]!
    expect(gRoof.ridge).toBe('y')
    expect(gRoof.pitch).toBeCloseTo(Math.atan2(4, 8) * (180 / Math.PI), 1)
    expect(roofHeight(gRoof, 0, 0)).toBeCloseTo(10, 1)
  })

  test('placed house without a front yard preserves exact world coordinates after growScenery', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Elm Street',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [170, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'exact-house',
          // Front wall at y = 6, back wall at y = 14 -> center at [20, 10], 3 m from street edge (y = 3).
          footprint: [
            [15, 6],
            [25, 6],
            [25, 14],
            [15, 14],
          ],
          floors: 2,
        },
      ],
    }

    const res = buildGeoScenery(scene)
    expect(checkScenery(res.scenery)).toEqual([])
    const { grown } = await growScenery(res.scenery)
    expect(grown?.houses).toHaveLength(1)
    expect(grown!.houses[0]!.at[0]).toBeCloseTo(20, 2)
    expect(grown!.houses[0]!.at[1]).toBeCloseTo(10, 2)
  })

  test('LoD2 EPSG:4326 geographic CityGML preserves 10 x 10 m footprint without stripping vertices', () => {
    // 10 x 10 m footprint in WGS84 degrees around (10.0, 50.0) (~0.00014 deg lon x ~0.00009 deg lat).
    const gml = `<?xml version="1.0" encoding="UTF-8"?>
<core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0"
  xmlns:bldg="http://www.opengis.net/citygml/building/2.0"
  xmlns:gml="http://www.opengis.net/gml">
  <gml:boundedBy>
    <gml:Envelope srsName="EPSG:4326" srsDimension="3">
      <gml:lowerCorner>10.0 50.0 100</gml:lowerCorner>
      <gml:upperCorner>10.001 50.001 120</gml:upperCorner>
    </gml:Envelope>
  </gml:boundedBy>
  <core:cityObjectMember>
    <bldg:Building gml:id="DE_WGS84_1">
      <bldg:roofType>1000</bldg:roofType>
      <bldg:measuredHeight>7.5</bldg:measuredHeight>
      <bldg:boundedBy>
        <bldg:GroundSurface>
          <bldg:lod2MultiSurface>
            <gml:MultiSurface>
              <gml:surfaceMember>
                <gml:Polygon>
                  <gml:exterior>
                    <gml:LinearRing>
                      <gml:posList>10.00000 50.00000 100 10.00014 50.00000 100 10.00014 50.00009 100 10.00000 50.00009 100 10.00000 50.00000 100</gml:posList>
                    </gml:LinearRing>
                  </gml:exterior>
                </gml:Polygon>
              </gml:surfaceMember>
            </gml:MultiSurface>
          </bldg:lod2MultiSurface>
        </bldg:GroundSurface>
      </bldg:boundedBy>
    </bldg:Building>
  </core:cityObjectMember>
</core:CityModel>`

    const res = importLod2(gml)
    expect(res.houses).toHaveLength(1)
    expect(validateHouse(res.houses[0]!.house)).toEqual([])
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.houses[0]!.half[0]).toBeGreaterThan(4)
    expect(res.houses[0]!.half[1]).toBeGreaterThan(4)
  })

  test('drops procedural water that does not fit dense streets, prioritizes roads over 80+ footpaths, and skips OSM sidewalks/fountains', async () => {
    // 1. Prioritize real streets over 85 peripheral footpaths, and drop procedural lake when tight streets leave no room.
    const denseWithLake: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      water: { lake: 'Tiny Fountain' },
      ways: [
        // 85 peripheral footpaths + a tight central street grid: streets must win over footpaths.
        ...Array.from({ length: 85 }, (_, i) => ({
          name: `Footpath ${i + 1}`,
          is: 'footpath' as const,
          wide: 2,
          line: [
            [-95 + (i % 10) * 10, 90 - Math.floor(i / 10) * 5],
            [-85 + (i % 10) * 10, 90 - Math.floor(i / 10) * 5],
          ] as [number, number][],
        })),
        ...[-30, 0, 30].map((y, i) => ({
          name: `Main Avenue ${i + 1}`,
          is: 'street' as const,
          wide: 6,
          line: [
            [-60, y],
            [60, y],
          ] as [number, number][],
        })),
        ...[-30, 0, 30].map((x, i) => ({
          name: `Cross Street ${i + 1}`,
          is: 'street' as const,
          wide: 6,
          line: [
            [x, -60],
            [x, 60],
          ] as [number, number][],
        })),
      ],
    }

    const res = buildGeoScenery(denseWithLake, { size: 100 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.scenery.water).toBeUndefined()
    expect(res.stats.importedWays).toBeGreaterThanOrEqual(6)
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown).toBeDefined()

    // 2. Overpass skips footway=sidewalk / crossing and tiny fountains tagged natural=water.
    const osm: OverpassResponse = {
      elements: [
        {
          type: 'way',
          id: 1,
          tags: { highway: 'footway', footway: 'sidewalk', name: 'Sidewalk' },
          geometry: [
            { lat: 50.0, lon: 10.0 },
            { lat: 50.0005, lon: 10.0 },
          ],
        },
        {
          type: 'way',
          id: 2,
          tags: { natural: 'water', water: 'fountain', name: 'Herrnbrunnen' },
          geometry: [
            { lat: 50.0, lon: 10.0 },
            { lat: 50.0, lon: 10.00005 },
            { lat: 50.00005, lon: 10.00005 },
            { lat: 50.00005, lon: 10.0 },
            { lat: 50.0, lon: 10.0 },
          ],
        },
      ],
    }
    const parsed = parseOverpass(osm, { origin: ORIGIN })
    expect(parsed.ways).toHaveLength(0)
    expect(parsed.water).toBeUndefined()
  })
})
