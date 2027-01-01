import { describe, expect, test } from 'bun:test'
import { rect } from '../src/house/clipping.js'
import { computeMetrics } from '../demo/geo-eval-core.js'
import { Walk } from '../demo/walk.js'
import { Builder } from '../src/build/geometry.js'
import { MaterialLibrary } from '../src/build/materials.js'
import { buildScenery, SceneryBuilder } from '../src/build/scenery/index.js'
import { terraces } from '../src/build/scenery/terraces.js'
import { pointInPolygon } from '../src/house/plan.js'
import { roofHeight, validateHouse } from '../src/index.js'
import { frontAt } from '../src/scenery/grades.js'
import { landAt } from '../src/scenery/ground.js'
import { checkScenery, growScenery, heightAt, standAt } from '../src/scenery/index.js'
import { WAY } from '../src/scenery/stand.js'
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

  test('buildings overlapping a canal stand with a warning for the canal centre line', () => {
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
    expect(checkScenery(res.scenery)).toMatchObject([
      { severity: 'warning', code: 'free-crossing', id: 'bldg-wet-house', other: 'mill-canal' },
    ])
    expect(res.houses).toHaveLength(2)
    expect(res.stats.placedInScenery).toBe(2)
    expect(res.houses.find((h) => h.sourceId === 'wet-house')?.plot?.free).toBe(true)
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
    expect(res.scenery.water).toBe('none')
    expect(res.warnings.some((w) => w.includes('Dropped procedural water'))).toBe(true)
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

  test('buildings beside stairs do not attach to stairs so checkScenery and growScenery stay clean', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Market Street',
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
          wide: 2.5,
          line: [
            [40, 0],
            [40, 50],
          ],
        },
      ],
      buildings: [
        {
          id: 'stairs-house',
          // Beside Hill Steps only, too far from Market Street (> 20 m away).
          footprint: [
            [44, 24],
            [52, 24],
            [52, 32],
            [44, 32],
          ],
          floors: 2,
        },
        {
          id: 'street-house',
          footprint: [
            [16, 6],
            [24, 6],
            [24, 14],
            [16, 14],
          ],
          floors: 2,
        },
      ],
    }

    const res = buildGeoScenery(scene)
    expect(checkScenery(res.scenery)).toEqual([])
    for (const id of ['stairs-house', 'street-house']) {
      const plot = res.houses.find((h) => h.sourceId === id)?.plot
      expect(plot?.free).toBe(true)
      expect(plot?.way).toBeUndefined()
    }
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.houses).toHaveLength(2)
  })

  test('chains split same-name road segments before the 80-way cap and promotes car-free alleys', () => {
    // 90 consecutive 3 m segments of the same street (alternating direction) + 20 cross segments = 110 raw ways (> 80).
    const splitWays: GeoScene['ways'] = []
    for (let i = 0; i < 90; i++) {
      const x0 = -135 + i * 3
      const x1 = x0 + 3
      splitWays.push({
        name: 'Rue de Rivoli',
        is: 'street',
        wide: 6,
        line:
          i % 2 === 0
            ? [
                [x0, 0],
                [x1, 0],
              ]
            : [
                [x1, 0],
                [x0, 0],
              ],
      })
    }
    for (let i = 0; i < 20; i++) {
      const y0 = i * 3
      const y1 = y0 + 3
      splitWays.push({
        name: 'Rue Cross',
        is: 'lane',
        wide: 4,
        line: [
          [0, y0],
          [0, y1],
        ],
      })
    }

    const res = buildGeoScenery({ origin: ORIGIN, open: [], buildings: [], ways: splitWays }, { size: 260 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.importedWays).toBe(2)

    // Place the synthetic square on the largest connected component (not a closer isolated stub).
    const offCenter: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Isolated Stub',
          is: 'lane',
          wide: 4,
          line: [
            [10, 0],
            [18, 0],
          ],
        },
        {
          name: 'Main Spine',
          is: 'street',
          wide: 6,
          line: [
            [-24, -10],
            [-24, 10],
          ],
        },
        {
          name: 'Side A',
          is: 'lane',
          wide: 4,
          line: [
            [-24, 10],
            [-70, 10],
          ],
        },
        {
          name: 'Side B',
          is: 'lane',
          wide: 4,
          line: [
            [-24, -10],
            [-70, -10],
          ],
        },
      ],
    }
    const offRes = buildGeoScenery(offCenter, { size: 220 })
    expect(checkScenery(offRes.scenery)).toEqual([])
    expect(offRes.stats.importedWays).toBe(3)
    expect((offRes.scenery.layout as { ways: { name: string }[] }).ways.map((w) => w.name).sort()).toEqual([
      'Main Spine',
      'Side A',
      'Side B',
    ])

    // Car-free pedestrian city (0 drivable ways, 6 named footpaths) promotes footpaths to alleys so houses attach.
    const venice: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Calle Larga',
          is: 'footpath',
          wide: 2.6,
          line: [
            [-110, 0],
            [0, 0],
            [110, 0],
          ],
        },
        ...[-40, -20, 20, 40, 60].map((x, i) => ({
          name: `Calle ${i + 1}`,
          is: 'footpath' as const,
          wide: 2.4,
          line: [
            [x, 0],
            [x, 40],
          ] as [number, number][],
        })),
      ],
      buildings: [
        {
          id: 'palazzo',
          footprint: [
            [24, 4],
            [32, 4],
            [32, 12],
            [24, 12],
          ],
          floors: 3,
        },
      ],
    }

    const vRes = buildGeoScenery(venice, { size: 200 })
    expect(checkScenery(vRes.scenery)).toEqual([])
    expect(vRes.stats.placedInScenery).toBe(1)
  })

  test('surgically drops only canals with invalid bridge crossings while keeping clean canals', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Canal Boulevard',
          is: 'street',
          wide: 6,
          line: [
            [-140, 0],
            [0, 0],
            [140, 0],
          ],
        },
        {
          // Ends inside bad-canal so formhouse flags a bad crossing on this way only.
          name: 'Dead End Pier',
          is: 'lane',
          wide: 4,
          line: [
            [-40, 0],
            [-40, 25],
          ],
        },
      ],
      canals: [
        {
          id: 'good-canal',
          wide: 8,
          line: [
            [45, -60],
            [45, 60],
          ],
        },
        {
          id: 'bad-canal',
          wide: 8,
          line: [
            [-60, 25],
            [-20, 25],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 260 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.canals).toBe(1)
    const layout = res.scenery.layout as { canals?: { id: string }[] }
    expect(layout.canals?.map((c) => c.id)).toEqual(['good-canal'])
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.water?.waters.some((w) => w.id === 'good-canal')).toBe(true)
  })

  test('touching wall-to-wall row houses both get placed on plots with exact world coordinates', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Row Street',
          is: 'street',
          wide: 6,
          line: [
            [-140, 0],
            [0, 0],
            [140, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'row-west',
          // Center [15, 10], front wall at y = 6 (3 m from street edge).
          footprint: [
            [10, 6],
            [20, 6],
            [20, 14],
            [10, 14],
          ],
          floors: 3,
        },
        {
          id: 'row-east',
          // Barely kisses/overlaps row-west by 8 cm (common in OSM/LoD2 row blocks), center [24.92, 10].
          footprint: [
            [19.92, 6],
            [29.92, 6],
            [29.92, 14],
            [19.92, 14],
          ],
          floors: 3,
        },
        {
          id: 'yard-west',
          // Set back 7 m from street edge (needs front yard extension), center [-25, 14].
          footprint: [
            [-30, 10],
            [-20, 10],
            [-20, 18],
            [-30, 18],
          ],
          floors: 2,
        },
        {
          id: 'yard-east',
          // Barely kisses yard-west by 8 cm AND needs front yard extension, center [-15.08, 14].
          footprint: [
            [-20.08, 10],
            [-10.08, 10],
            [-10.08, 18],
            [-20.08, 18],
          ],
          floors: 2,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 260 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.placedInScenery).toBe(4)

    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.houses).toHaveLength(4)

    const expected: Record<string, [number, number]> = {
      'row-west': [15, 10],
      'row-east': [24.92, 10],
      'yard-west': [-25, 14],
      'yard-east': [-15.08, 14],
    }
    for (const [sourceId, [ex, ey]] of Object.entries(expected)) {
      const imp = res.houses.find((h) => h.sourceId === sourceId)!
      const placed = grown!.houses.find((h) => h.id === imp.plot!.id)!
      expect(placed.at[0]).toBeCloseTo(ex, 2)
      expect(placed.at[1]).toBeCloseTo(ey, 2)
    }
  })

  test('chainWays does not merge across the square or discard explicit levels', () => {
    // Two same-name segments meeting at [0, 0] inside the square must stay anchored instead of merging into an unanchored floating segment.
    const acrossSquare: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Market Lane',
          is: 'lane',
          wide: 4,
          line: [
            [-30, 0],
            [0, 0],
          ],
          levels: [0, 0],
        },
        {
          name: 'Market Lane',
          is: 'lane',
          wide: 4,
          line: [
            [0, 0],
            [30, 0],
          ],
        },
      ],
    }

    const res = buildGeoScenery(acrossSquare, { size: 200 })
    expect(checkScenery(res.scenery)).toEqual([])
    const layout = res.scenery.layout as { ways: { name: string; levels?: number[] }[] }
    expect(layout.ways.length).toBe(2)
    expect(layout.ways.every((w) => w.name.startsWith('Market Lane'))).toBe(true)
    expect(layout.ways.every((w) => Boolean(w.levels?.length))).toBe(true)
  })

  test('places transit stops, fountains, mailboxes and station landmarks from GeoPoi into 3D scenery', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [
        {
          id: 'plaza',
          name: 'Bahnhofsplatz',
          is: 'square',
          outline: [
            [-12, -12],
            [12, -12],
            [12, 12],
            [-12, 12],
          ],
        },
      ],
      ways: [
        {
          name: 'Bahnhofstrasse',
          is: 'street',
          wide: 6,
          line: [
            [-140, 0],
            [0, 0],
            [140, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'corner-shop',
          footprint: [
            [-40, 6],
            [-30, 6],
            [-30, 14],
            [-40, 14],
          ],
          floors: 3,
        },
      ],
      pois: [
        {
          id: 'stop-north',
          kind: 'bus_stop',
          at: [25, 2],
          name: 'Bahnhof Nord',
          lines: ['153'],
        },
        {
          id: 'tram-south',
          kind: 'tram_stop',
          at: [45, -2],
          name: 'Bahnhof Sued',
          shelter: false,
        },
        {
          id: 'plaza-fountain',
          kind: 'fountain',
          at: [5, 5],
          name: 'Marktbrunnen',
        },
        {
          id: 'post-box',
          kind: 'mailbox',
          at: [-20, -2],
        },
        {
          id: 'main-station',
          kind: 'train_station',
          at: [75, 20],
          name: 'Hauptbahnhof',
        },
      ],
      railways: [
        {
          id: 'rail-1',
          kind: 'rail',
          name: 'Main Line',
          line: [
            [-120, 35],
            [120, 35],
          ],
          gauge: 1435,
          electrified: true,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 260 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.pois).toBe(5)
    expect(res.stats.placedThings).toBe(4)
    expect(res.stats.railways).toBe(1)
    expect(res.scenery.landmark).toBe('station')

    const layout = res.scenery.layout as {
      things?: { id: string; from: string; at: [number, number]; rotation: number; options?: Record<string, unknown> }[]
      sites?: { id: string; is: string }[]
    }
    expect(layout.sites).toHaveLength(1)
    expect(layout.sites![0]!.id).toBe('station')

    const bus = layout.things?.find((t) => t.id === 'stop-north')
    expect(bus).toBeDefined()
    expect(bus!.from).toBe('busstop')
    // Road is at y = 0 (wide 6 -> half 3), busstop setback 1.15 -> y = +4.15, facing south (0 deg) toward the road.
    expect(bus!.at[0]).toBeCloseTo(25, 2)
    expect(bus!.at[1]).toBeCloseTo(4.15, 2)
    expect(bus!.rotation).toBeCloseTo(0, 1)

    const tram = layout.things?.find((t) => t.id === 'tram-south')
    expect(tram).toBeDefined()
    expect(tram!.from).toBe('busstop')
    // Unsheltered tram stop south of y = 0 -> y = -3.75, facing north (180 deg) toward the road.
    expect(tram!.at[1]).toBeCloseTo(-3.75, 2)
    expect(tram!.rotation).toBeCloseTo(180, 1)
    expect(tram!.options).toEqual({ accent: '#2f6f8f', mode: 'tram', shelter: 'none' })

    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown).toBeDefined()

    const grownBus = grown!.outside?.things.find((t) => t.id === 'stop-north')
    const grownTram = grown!.outside?.things.find((t) => t.id === 'tram-south')
    const grownFountain = grown!.outside?.things.find((t) => t.id === 'plaza-fountain')
    const grownMailbox = grown!.outside?.things.find((t) => t.id === 'post-box')
    expect(grownBus).toBeDefined()
    expect(grownBus!.rotation).toBeCloseTo(0, 1)
    expect(grownTram).toBeDefined()
    expect(grownTram!.rotation).toBeCloseTo(180, 1)
    // Unsheltered tram stop has pole + sign + word (with stop name) and no roof part.
    const tramParts = grown!.outside!.pieces[grownTram!.piece]!.parts
    expect(tramParts.some((p) => p.name === 'roof')).toBe(false)
    expect(tramParts.find((p) => p.name === 'word')?.text).toBe('Bahnhof Sued')
    // Sheltered bus stop has roof and custom stop name on its sign.
    const busParts = grown!.outside!.pieces[grownBus!.piece]!.parts
    expect(busParts.some((p) => p.name === 'roof')).toBe(true)
    expect(busParts.find((p) => p.name === 'word')?.text).toBe('Bahnhof Nord')
    expect(grownFountain).toBeDefined()
    expect(grownMailbox).toBeDefined()
    expect(grown!.houses.some((h) => h.id === 'station')).toBe(true)
  })

  test('validates explicit layout.things bounds, water, reserved IDs, plot ID collisions, piece collisions, and options', async () => {
    const baseLayout = () => ({
      square: [
        [-10, -10],
        [10, -10],
        [10, 10],
        [-10, 10],
      ] as [number, number][],
      ways: [
        {
          name: 'Main',
          line: [
            [-100, 0],
            [100, 0],
          ] as [number, number][],
          wide: 6,
          through: true as const,
        },
      ],
    })

    // H2: out-of-bounds bench and underwater bench fail checkScenery.
    const outOfBounds = {
      version: 0 as const,
      style: 'fachwerk',
      ground: { size: 200 },
      layout: {
        ...baseLayout(),
        houses: 0,
        things: [{ id: 'far-bench', from: 'bench', at: [150, 0] as [number, number], rotation: 0 }],
      },
    }
    expect(checkScenery(outOfBounds).some((p) => p.severity === 'error' && p.message.includes('"far-bench"'))).toBe(
      true,
    )

    const underwater = {
      version: 0 as const,
      style: 'fachwerk',
      ground: { size: 200 },
      water: { sea: 'north' as const },
      layout: {
        ...baseLayout(),
        houses: 0,
        things: [{ id: 'wet-bench', from: 'bench', at: [0, 95] as [number, number], rotation: 0 }],
      },
    }
    expect(checkScenery(underwater).some((p) => p.severity === 'error' && p.message.includes('"wet-bench"'))).toBe(true)

    // H3: reserved procedural outside ID (`stall-1`) and generated plot ID (`main-r1`) are rejected.
    const reservedId = {
      version: 0 as const,
      style: 'fachwerk',
      ground: { size: 200 },
      layout: {
        ...baseLayout(),
        houses: 0,
        things: [{ id: 'stall-1', from: 'bench', at: [25, 15] as [number, number], rotation: 0 }],
      },
    }
    expect(checkScenery(reservedId).some((p) => p.severity === 'error' && p.message.includes('"stall-1"'))).toBe(true)

    const plotCollision = {
      version: 0 as const,
      style: 'fachwerk',
      ground: { size: 200 },
      layout: {
        ...baseLayout(),
        houses: 4,
        things: [{ id: 'main-r1', from: 'bench', at: [40, 40] as [number, number], rotation: 0 }],
      },
    }
    expect(checkScenery(plotCollision).some((p) => p.severity === 'error' && p.message.includes('"main-r1"'))).toBe(
      true,
    )

    // H4: explicit thing whose id matches another piece name (`bench`) must not overwrite `pieces.bench`.
    const pieceCollision = {
      version: 0 as const,
      style: 'fachwerk',
      ground: { size: 200 },
      layout: {
        ...baseLayout(),
        houses: 0,
        things: [
          { id: 'park-seat', from: 'bench', at: [20, 18] as [number, number], rotation: 0 },
          {
            id: 'bench',
            from: 'busstop',
            at: [35, 18] as [number, number],
            rotation: 0,
            options: { accent: '#2f6f8f', mode: 'tram' },
          },
        ],
      },
    }
    expect(checkScenery(pieceCollision)).toEqual([])
    const grownCollision = await growScenery(pieceCollision)
    expect(grownCollision.problems).toEqual([])
    const seatThing = grownCollision.grown!.outside!.things.find((t) => t.id === 'park-seat')!
    const stopThing = grownCollision.grown!.outside!.things.find((t) => t.id === 'bench')!
    expect(seatThing.piece).not.toBe(stopThing.piece)
    expect(grownCollision.grown!.outside!.pieces[seatThing.piece]!.name).toBe('Bench')
    expect(grownCollision.grown!.outside!.pieces[stopThing.piece]!.name).toBe('Bus stop')
    expect(grownCollision.grown!.outside!.pieces[stopThing.piece]!.parts.find((p) => p.name === 'word')?.text).toBe(
      'TRAM',
    )

    // M2: invalid options and unknown piece names report warnings against `layout.things[i].options` / `.from`.
    const badOptions = {
      version: 0 as const,
      style: 'fachwerk',
      ground: { size: 200 },
      layout: {
        ...baseLayout(),
        houses: 0,
        things: [
          {
            id: 'bad-stop',
            from: 'busstop',
            at: [25, 18] as [number, number],
            rotation: 0,
            options: { shelterWidth: 50, typo: true },
          },
          { id: 'ghost-thing', from: 'no_such_piece', at: [40, 18] as [number, number], rotation: 0 },
        ],
      },
    }
    const badGrown = await growScenery(badOptions)
    expect(badGrown.problems.some((p) => p.path.join('.').startsWith('layout.things.0.options'))).toBe(true)
    expect(badGrown.problems.some((p) => p.path.join('.') === 'layout.things.1.from')).toBe(true)
  })

  test('prevents newsstand overlap, preserves water over optional station, drops underwater POIs, and clears trees (H2/H5/M1/M3)', async () => {
    // H5: two newsstands 1.5 m apart must not overlap, and the kept one must clear the road carriageway.
    const newsstandScene: GeoScene = {
      origin: { lon: 7.0, lat: 50.93, elevation: 0 },
      buildings: [],
      open: [],
      ways: [
        {
          id: 'w1',
          name: 'Kiosk Road',
          is: 'street',
          wide: 6,
          line: [
            [-100, 0],
            [100, 0],
          ],
        },
      ],
      pois: [
        { id: 'kiosk-1', kind: 'newsstand', at: [20, 2] },
        { id: 'kiosk-2', kind: 'newsstand', at: [21.5, 2] },
        // H3: reserved source ID gets prefixed safely.
        { id: 'stall-1', kind: 'bench', at: [40, 18] },
      ],
    }
    const newsRes = buildGeoScenery(newsstandScene, { size: 200 })
    expect(checkScenery(newsRes.scenery)).toEqual([])
    const newsLayout = newsRes.scenery.layout as { things?: { id: string; from: string; at: [number, number] }[] }
    const kiosks = (newsLayout.things ?? []).filter((t) => t.from === 'newsstand')
    expect(kiosks).toHaveLength(1)
    expect(kiosks[0]!.at[1]).toBeCloseTo(4.45, 2)
    expect((newsLayout.things ?? []).some((t) => t.id === 'poi-stall-1')).toBe(true)

    // M1 + H2: northern sea survives when an optional train station at [0, 89] or bench at [0, 95] conflicts with sea.
    const coastalScene: GeoScene = {
      origin: { lon: 7.0, lat: 50.93, elevation: 0 },
      buildings: [],
      open: [],
      ways: [
        {
          id: 'w1',
          name: 'Harbor Street',
          is: 'street',
          wide: 6,
          line: [
            [-100, 0],
            [100, 0],
          ],
        },
      ],
      water: { sea: 'north' },
      trees: 120,
      pois: [
        { id: 'sea-station', kind: 'train_station', at: [0, 89] },
        { id: 'sea-bench', kind: 'bench', at: [0, 95] },
        { id: 'dry-stop', kind: 'bus_stop', at: [20, -2] },
      ],
    }
    const coastalRes = buildGeoScenery(coastalScene, { size: 200 })
    expect(checkScenery(coastalRes.scenery)).toEqual([])
    expect(coastalRes.scenery.water).toEqual({ sea: 'north' })
    expect(coastalRes.scenery.landmark).toBeUndefined()
    const coastalLayout = coastalRes.scenery.layout as { things?: { id: string }[] }
    expect(coastalLayout.things?.some((t) => t.id === 'sea-bench')).toBe(false)
    expect(coastalLayout.things?.some((t) => t.id === 'dry-stop')).toBe(true)
    expect(coastalRes.stats.placedThings).toBe(coastalLayout.things?.length ?? 0)

    // M3: grown explicit bus shelter has no tree trunk inside its footprint.
    const grownCoast = await growScenery(coastalRes.scenery)
    expect(grownCoast.problems).toEqual([])
    const stop = grownCoast.grown!.outside!.things.find((t) => t.id === 'dry-stop')!
    expect(stop).toBeDefined()
    for (const tree of grownCoast.grown!.trees) {
      const dx = tree.at[0] - stop.at[0]
      const dy = tree.at[1] - stop.at[1]
      expect(Math.sqrt(dx * dx + dy * dy)).toBeGreaterThan(0.8)
    }
  })

  test('places a cathedral centered directly over [0, 0] by moving the synthetic square onto free land', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Cathedral Boulevard',
          is: 'street',
          wide: 6,
          line: [
            [-140, 36],
            [140, 36],
          ],
        },
        {
          name: 'South Ring',
          is: 'street',
          wide: 6,
          line: [
            [-140, -50],
            [140, -50],
          ],
        },
      ],
      buildings: [
        {
          id: 'central-cathedral',
          name: 'Central Cathedral',
          use: 'cathedral',
          // 40 x 60 m cathedral directly covering [0, 0] (x in [-20, 20], y in [-30, 30]).
          footprint: [
            [-20, -30],
            [20, -30],
            [20, 30],
            [-20, 30],
          ],
          height: 28,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 260 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.placedInScenery).toBe(1)
    expect(res.stats.importedWays).toBe(2)
    const cathedral = res.houses.find((h) => h.sourceId === 'central-cathedral')
    expect(cathedral?.plot).toBeDefined()
    const layout = res.scenery.layout as { open: { id: string; outline: [number, number][] }[] }
    // Synthetic square must be placed away from [0, 0] (outside the cathedral footprint).
    const [sqX0, sqY0] = layout.open[0]!.outline[0]!
    expect(Math.max(Math.abs(sqX0), Math.abs(sqY0))).toBeGreaterThan(20)

    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.houses).toHaveLength(1)
    expect(grown!.houses[0]!.at[0]).toBeCloseTo(0, 1)
    expect(grown!.houses[0]!.at[1]).toBeCloseTo(0, 1)
  })

  test('multi-part building with grey-roofed parts and no top-level roofSurface inherits grey base roof', () => {
    const built = buildGeoHouse(
      {
        id: 'grey-cathedral',
        name: 'Grey Cathedral',
        use: 'cathedral',
        footprint: [
          [-20, -10],
          [20, -10],
          [20, 10],
          [-20, 10],
        ],
        height: 18,
        parts: [
          {
            footprint: [
              [-18, -8],
              [-10, -8],
              [-10, 8],
              [-18, 8],
            ],
            height: 36,
            roof: { type: 'hip', surface: 'metal:#eaedf4' },
          },
          {
            footprint: [
              [10, -8],
              [18, -8],
              [18, 8],
              [10, 8],
            ],
            height: 36,
            roof: { type: 'hip', surface: 'metal:#eaedf4' },
          },
          {
            footprint: [
              [-6, -6],
              [6, -6],
              [6, 6],
              [-6, 6],
            ],
            height: 24,
            roof: { type: 'gable', surface: 'stone:grey' },
          },
        ],
      },
      { index: 0, allFootprints: [], ways: [], options: {} },
    )!

    expect(validateHouse(built.house)).toEqual([])
    expect(built.house.roofs.some((r) => r.surface === 'rooftiles')).toBe(false)
    expect(built.house.roofs[0]!.surface).toBe('metal:#eaedf4')
  })

  test('H6: procedural sea truncating an edge-anchored through road recovers to checkScenery === []', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      water: { sea: 'east' },
      ways: [
        {
          name: 'Coast Road',
          is: 'street',
          wide: 6,
          line: [
            [55, 28],
            [10, 28],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 100 })
    expect(checkScenery(res.scenery)).toEqual([])
    const { problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
  })

  test('H7: 5 cm pinned segment with 5 mm rise passes checkScenery without 20% slope error', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Main Hill',
          is: 'street',
          wide: 6,
          line: [
            [-60, 0],
            [0, 0],
            [0.05, 0],
            [60, 0],
          ],
          levels: [0, 0, 0.005, 2],
        },
        {
          name: 'North Spur',
          is: 'lane',
          wide: 4,
          line: [
            [0, 0],
            [0, 25],
          ],
          levels: [0, 0],
        },
        {
          name: 'East Spur',
          is: 'lane',
          wide: 4,
          line: [
            [0.05, 0],
            [0.05, -25],
          ],
          levels: [0.005, 0],
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 100 })
    expect(checkScenery(res.scenery)).toEqual([])
  })

  test('M1: 2 connected interior roads plus an unrelated 3 m edge stub still keeps the main interior roads', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Edge Stub',
          is: 'footpath',
          wide: 2,
          line: [
            [47, 40],
            [52, 40],
          ],
        },
        {
          name: 'Central Avenue',
          is: 'street',
          wide: 6,
          line: [
            [12, -20],
            [12, 20],
          ],
        },
        {
          name: 'Cross Street',
          is: 'street',
          wide: 6,
          line: [
            [12, 0],
            [38, 0],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 100 })
    expect(checkScenery(res.scenery)).toEqual([])
    const layout = res.scenery.layout as { ways: { name: string }[] }
    const names = layout.ways.map((w) => w.name)
    expect(names).toContain('Central Avenue')
    expect(names).toContain('Cross Street')
  })

  test('M2 & M3: 100 m ground with [-35,-35]..[35,35] building places synthetic square on free corner land and avoids canals', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'North Ring',
          is: 'street',
          wide: 6,
          line: [
            [-54, 42],
            [54, 42],
          ],
        },
      ],
      canals: [
        {
          id: 'east-canal',
          wide: 8,
          line: [
            [42, -46],
            [42, 46],
          ],
        },
      ],
      buildings: [
        {
          id: 'mega-block',
          footprint: [
            [-35, -35],
            [35, -35],
            [35, 35],
            [-35, 35],
          ],
          height: 15,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 100 })
    expect(checkScenery(res.scenery)).toEqual([])
    const layout = res.scenery.layout as {
      open: { outline: [number, number][] }[]
      canals?: { id: string }[]
    }
    const sq = layout.open[0]!.outline
    // Must NOT overlap the [-35,-35]..[35,35] building!
    expect(sq.every(([x, y]) => Math.abs(x) >= 35 || Math.abs(y) >= 35)).toBe(true)
    // Must NOT sit on top of the x=42 east canal (should pick free west/south/north land instead)!
    expect(sq.every(([x]) => x < 37 || x > 47)).toBe(true)
    expect(layout.canals?.some((c) => c.id === 'east-canal')).toBe(true)
  })

  test('M6 & M7: slightly offset 1 cm T-junction branch and rotated closed loop stay connected', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Trunk Road',
          is: 'street',
          wide: 6,
          line: [
            [-60, 0],
            [0, 0],
            [60, 0],
          ],
        },
        {
          // Offset 1 cm from [0, 0] (within 5 cm canonical snap tolerance).
          name: 'Offset Branch',
          is: 'lane',
          wide: 4,
          line: [
            [0.01, 0],
            [0.01, 25],
          ],
        },
        {
          // Closed loop starting/ending at unanchored [20, 20], touching Trunk Road at interior vertex [20, 0].
          name: 'Ring Loop',
          is: 'lane',
          wide: 4,
          line: [
            [20, 20],
            [35, 20],
            [35, 0],
            [20, 0],
            [20, 20],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 100 })
    expect(checkScenery(res.scenery)).toEqual([])
    const layout = res.scenery.layout as { ways: { name: string }[] }
    const names = layout.ways.map((w) => w.name)
    expect(names).toContain('Trunk Road')
    expect(names).toContain('Offset Branch')
    expect(names).toContain('Ring Loop')
  })

  test('M12: road hillcrest [0, 5, 0] is preserved during polyline simplification', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Crest Road',
          is: 'street',
          wide: 6,
          // Straight XY line, but with a 5 m hillcrest at the midpoint!
          line: [
            [-80, 0],
            [0, 0],
            [80, 0],
          ],
          levels: [0, 5, 0],
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 140 })
    expect(checkScenery(res.scenery)).toEqual([])
    const layout = res.scenery.layout as { ways: { name: string; levels?: number[] }[] }
    const road = layout.ways.find((w) => w.name === 'Crest Road')!
    expect(road.levels).toBeDefined()
    expect(Math.max(...road.levels!)).toBeGreaterThanOrEqual(4.5)
  })

  test('L1: rejected empty/degenerate part does not override parent roof surface, and valid parts weight by area', () => {
    const withRejectedPart = buildGeoHouse(
      {
        id: 'rejected-part-house',
        footprint: [
          [-10, -8],
          [10, -8],
          [10, 8],
          [-10, 8],
        ],
        height: 10,
        parts: [
          {
            // Degenerate/empty footprint -> rejected by resolveParts; must NOT override parent roof!
            footprint: [],
            height: 12,
            roof: { type: 'hip', surface: 'slate' },
          },
          {
            // Tiny < 1.5 m² sliver -> also rejected!
            footprint: [
              [0, 0],
              [0.5, 0],
              [0.5, 0.5],
              [0, 0.5],
            ],
            height: 12,
            roofSurface: 'metal',
          },
        ],
      },
      { index: 0, allFootprints: [], ways: [], options: {} },
    )!
    expect(withRejectedPart.house.roofs[0]!.surface).toBe('rooftiles')

    // Area-weighted: 1 huge 160 m² copper part beats 2 small 16 m² slate parts!
    const areaWeighted = buildGeoHouse(
      {
        id: 'area-weighted-house',
        footprint: [
          [-12, -10],
          [12, -10],
          [12, 10],
          [-12, 10],
        ],
        height: 12,
        parts: [
          {
            footprint: [
              [-10, -8],
              [6, -8],
              [6, 2],
              [-10, 2],
            ],
            height: 18,
            roofSurface: 'metal:#6f9e8c',
          },
          {
            footprint: [
              [6, -8],
              [10, -8],
              [10, -4],
              [6, -4],
            ],
            height: 22,
            roofSurface: 'slate',
          },
          {
            footprint: [
              [6, -2],
              [10, -2],
              [10, 2],
              [6, 2],
            ],
            height: 22,
            roofSurface: 'slate',
          },
        ],
      },
      { index: 0, allFootprints: [], ways: [], options: {} },
    )!
    expect(areaWeighted.house.roofs[0]!.surface).toBe('metal:#6f9e8c')
  })

  test('urban geo sceneries disable procedural farm fields by default', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'City Street',
          is: 'street',
          wide: 6,
          line: [
            [-90, 0],
            [90, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'townhouse',
          footprint: [
            [15, 5],
            [27, 5],
            [27, 15],
            [15, 15],
          ],
          height: 10,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 160 })
    expect(res.scenery.outside).toEqual({ fields: false })
    expect(checkScenery(res.scenery)).toEqual([])
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.outside?.fields ?? []).toEqual([])
  })

  test('orients buildings beside a wide street toward the street curb instead of a diagonal plaza corner', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [
        {
          id: 'market',
          name: 'Market Square',
          is: 'square',
          outline: [
            [-8, -8],
            [8, -8],
            [8, 8],
            [-8, 8],
          ],
        },
      ],
      ways: [
        {
          name: 'High Street',
          is: 'street',
          wide: 9,
          line: [
            [-120, 0],
            [0, 0],
            [120, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'south-row',
          footprint: [
            [-24, -19],
            [-12, -19],
            [-12, -9],
            [-24, -9],
          ],
          height: 11,
        },
        {
          id: 'north-row',
          footprint: [
            [-24, 9],
            [-12, 9],
            [-12, 19],
            [-24, 19],
          ],
          height: 11,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 220 })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.placedInScenery).toBe(2)
    for (const h of res.houses) {
      expect(h.plot?.free).toBe(true)
      expect(h.plot?.way).toBeUndefined()
      expect(Math.abs(h.plot!.rotation)).toBe(h.sourceId === 'south-row' ? 180 : 0)
    }
  })

  test('building without ground on a slope stands at its street height, while explicit ground is kept', async () => {
    const slope = (e: number, n: number) => 0.05 * e + 0.02 * n - 4
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Slope Road',
          is: 'street',
          wide: 6,
          line: [
            [-90, 0],
            [0, 0],
            [90, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'osm-house',
          name: 'Hillside Cottage',
          footprint: [
            [35, 6],
            [47, 6],
            [47, 16],
            [35, 16],
          ],
          height: 8,
        },
        {
          id: 'lod2-house',
          name: 'Measured Villa',
          ground: 12,
          footprint: [
            [-47, 6],
            [-35, 6],
            [-35, 16],
            [-47, 16],
          ],
          height: 8,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 180, elevationAt: slope })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.placedInScenery).toBe(2)

    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])

    const osmHouse = res.houses.find((h) => h.sourceId === 'osm-house')!
    const lod2House = res.houses.find((h) => h.sourceId === 'lod2-house')!
    const streetAtOsm = heightAt(grown!, [41, 0])
    expect(Math.abs(osmHouse.plot!.height - streetAtOsm)).toBeLessThan(0.5)

    // Explicit LoD2 ground (12) is preserved in the same shifted vertical frame as the slope.
    const rawOsm = slope(41, 11)
    expect(lod2House.plot!.height - osmHouse.plot!.height).toBeCloseTo(12 - rawOsm, 1)
  })

  test('vertical offset includes building elevations below road range and flattened streets keep houses at 0', () => {
    // 1. Building sits at -5 m while roads stay in [0, 2]: both shift together into valid range.
    const basinAt = (e: number, n: number) => (n > 5 ? -5 : 0.01 * e + 1)
    const basinScene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Rim Street',
          is: 'street',
          wide: 6,
          line: [
            [-80, 0],
            [0, 0],
            [80, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'low-house',
          name: 'Basin House',
          footprint: [
            [15, 6],
            [25, 6],
            [25, 14],
            [15, 14],
          ],
          height: 8,
        },
      ],
    }
    const basinRes = buildGeoScenery(basinScene, { size: 160, elevationAt: basinAt })
    expect(checkScenery(basinRes.scenery)).toEqual([])
    const lowPlot = basinRes.houses[0]!.plot!
    expect(lowPlot.height).toBeGreaterThanOrEqual(0)
    const roadLevels = (basinRes.scenery.layout as { ways: { levels?: number[] }[] }).ways[0]!.levels!
    expect(Math.min(...roadLevels)).toBeGreaterThan(lowPlot.height + 4)

    // 2. When steep conflicting junction grades flatten street elevations, houses stay at 0 rather than floating.
    // Long Hill climbs gently (10%) from [0, 0] (0 m) to [10, 10] (10 m); Steep Shortcut connects those two
    // junctions in 14 m (70% slope), so junction harmonization cannot satisfy both and flattens the streets.
    const steepScene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Long Hill',
          is: 'street',
          wide: 6,
          line: [
            [-80, 0],
            [0, 0],
            [0, 50],
            [10, 50],
            [10, 10],
            [80, 10],
          ],
          levels: [0, 0, 5, 6, 10, 10],
        },
        {
          name: 'Steep Shortcut',
          is: 'lane',
          wide: 4,
          line: [
            [0, 0],
            [10, 10],
          ],
          levels: [0, 10],
        },
      ],
      buildings: [
        {
          id: 'hill-house',
          name: 'Cliff House',
          footprint: [
            [40, 16],
            [50, 16],
            [50, 24],
            [40, 24],
          ],
          height: 8,
        },
      ],
    }
    const flatRes = buildGeoScenery(steepScene, { size: 160, elevationAt: () => 12 })
    expect(checkScenery(flatRes.scenery)).toEqual([])
    expect(flatRes.warnings.some((w) => w.includes('Flattened street elevations'))).toBe(true)
    expect(flatRes.houses[0]!.plot!.height).toBe(0)
  })

  test('cross-shaped building with a street through a corner of its rectangle is placed on a slope without covering or digging the street', async () => {
    // Plus/cross centered at [30, 30], spanning x in [10, 50], y in [10, 50]; arms are 12 m wide.
    // The SW corner [10..24, 10..24] is empty, and a sloped side road cuts right through [15, 15].
    const cross: [number, number][] = [
      [24, 10],
      [36, 10],
      [36, 24],
      [50, 24],
      [50, 36],
      [36, 36],
      [36, 50],
      [24, 50],
      [24, 36],
      [10, 36],
      [10, 24],
      [24, 24],
    ]
    // Slope rises smoothly toward the north-east (6% in x, 4% in y): street at SW corner is ~2 m lower than the cross.
    const slope = (e: number, n: number) => 0.06 * (e + 80) + 0.04 * (n + 80)
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [
        {
          id: 'plaza',
          is: 'square',
          outline: [
            [-12, -12],
            [0, -12],
            [0, 0],
            [-12, 0],
          ],
        },
      ],
      ways: [
        {
          name: 'South Avenue',
          is: 'street',
          wide: 6,
          line: [
            [-90, 4],
            [90, 4],
          ],
        },
        {
          name: 'Corner Lane',
          is: 'lane',
          wide: 4,
          line: [
            [15, 4],
            [15, 15],
            [-15, 15],
            [-90, 15],
          ],
        },
      ],
      buildings: [
        {
          id: 'cathedral',
          name: 'Cross Cathedral',
          footprint: cross,
          height: 18,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 180, elevationAt: slope })
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.stats.placedInScenery).toBe(1)

    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    const plot = grown!.plots[0]!
    expect(grown!.regions?.find((r) => r.id === plot.id)?.pieces.length).toBeGreaterThan(0)

    // Inside the cross footprint and out to the outer face of its exterior walls (y = 9.85):
    // the building owns the ground up to its wall. There is no ramp to a street.
    expect(heightAt(grown!, [30, 30])).toBeCloseTo(plot.height, 2)
    expect(heightAt(grown!, [30, 9.85])).toBeCloseTo(plot.height, 2)
    expect(grown!.fronts ?? []).toEqual([])
    expect(standAt(grown!, [30, 9.85])).toBeCloseTo(plot.height, 2)
    expect(standAt(grown!, [30, 9.85]) - standAt(grown!, [30, 9.8])).toBeGreaterThan(0.15)

    // Demo walker can enter the empty SW corner on Corner Lane without hitting an invisible bounding-box wall.
    const walker = new Walk(grown!)
    walker.goTo([15, 15])
    for (let i = 0; i < 400; i++) walker.step(0.05, { ahead: 0, aside: 0, turn: 0 })
    expect(Math.hypot(walker.eyes[0] - 15, walker.eyes[1] - 15)).toBeLessThan(0.5)

    // On Corner Lane inside the empty SW corner of the cross's bounding rectangle:
    // street elevation is preserved (neither raised to plot.height nor dug away).
    const cornerPt: [number, number] = [15, 15]
    const expectedStreetZ = slope(15, 15)
    expect(plot.height - expectedStreetZ).toBeGreaterThan(1.0)
    expect(heightAt(grown!, cornerPt)).toBeCloseTo(expectedStreetZ, 1)
    expect(standAt(grown!, cornerPt)).toBeCloseTo(expectedStreetZ + WAY, 1)
    expect(landAt(grown!, cornerPt)).toBeCloseTo(expectedStreetZ - 0.05, 1)

    // In 3D terraces, no terrace top-cap triangle covers the street at [15, 15].
    const b = new Builder()
    terraces(b, grown!, new MaterialLibrary())
    for (const mesh of b.meshes()) {
      const pos = mesh.geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i += 3) {
        const y0 = pos.getY(i)
        const y1 = pos.getY(i + 1)
        const y2 = pos.getY(i + 2)
        // Check horizontal terrace triangles near plot.height (in three.js, plan [x, y, z] -> [x, z, -y]).
        if (Math.abs(y0 - plot.height) > 0.2 || Math.abs(y1 - plot.height) > 0.2 || Math.abs(y2 - plot.height) > 0.2)
          continue
        const tri: [number, number][] = [
          [pos.getX(i), -pos.getZ(i)],
          [pos.getX(i + 1), -pos.getZ(i + 1)],
          [pos.getX(i + 2), -pos.getZ(i + 2)],
        ]
        expect(pointInPolygon(cornerPt, tri)).toBe(false)
      }
    }
  })

  test('street crossings warn by id and both named and unnamed houses stand', async () => {
    const slope = (e: number) => 0.03 * (e + 80)
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Main Street',
          is: 'street',
          wide: 6,
          line: [
            [-90, 0],
            [0, 0],
            [90, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'good-house',
          name: 'Good House',
          footprint: [
            [15, 6],
            [25, 6],
            [25, 14],
            [15, 14],
          ],
          height: 8,
        },
        {
          id: 'bad-named',
          name: 'Market Gatehouse',
          // Footprint crosses right over Main Street (y in [-3, 3]).
          footprint: [
            [35, -2],
            [47, -2],
            [47, 8],
            [35, 8],
          ],
          height: 10,
        },
        {
          id: 'bad-unnamed',
          // Also sits on Main Street, but has no name -> must only be counted, not named "Building 3".
          footprint: [
            [-45, -2],
            [-35, -2],
            [-35, 8],
            [-45, 8],
          ],
          height: 8,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 180, elevationAt: slope })
    const crossings = checkScenery(res.scenery)
    expect(crossings.map((p) => p.id).sort()).toEqual(['bldg-bad-named', 'bldg-bad-unnamed'])
    for (const problem of crossings)
      expect(problem).toMatchObject({ severity: 'warning', code: 'free-crossing', other: 'main-street' })
    expect(res.stats.placedInScenery).toBe(3)

    expect(res.buildings.map((b) => [b.sourceId, b.status, b.touches])).toEqual([
      ['good-house', 'placed', true],
      ['bad-named', 'placed', true],
      ['bad-unnamed', 'placed', true],
    ])
    expect(res.buildings[0]!.id).toBe(res.houses[0]!.plot!.id)
    expect(res.warnings.some((w) => w.startsWith('Did not place'))).toBe(false)
    expect(res.scenery.changes?.['bldg-bad-named']).toMatchObject({ name: 'Market Gatehouse' })
    const { grown } = await growScenery(res.scenery)
    expect(grown?.houses).toHaveLength(3)
  })

  test('a free house leaves the graded kerb smooth and owns its doorstep', async () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Road',
          is: 'street',
          wide: 6,
          line: [
            [-82, 0],
            [0, 0],
            [82, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'villa',
          name: 'Villa',
          footprint: [
            [15, 6],
            [25, 6],
            [25, 14],
            [15, 14],
          ],
          height: 8,
        },
      ],
    }

    const res = buildGeoScenery(scene, { size: 160, elevationAt: (_, y) => 0.1 * y })
    expect(checkScenery(res.scenery)).toEqual([])
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    // Kerb transition at y = 2.4 -> 2.5 stays smooth near street height (0.06), never jumping to doorstep height (1.07).
    expect(Math.abs(standAt(grown!, [20, 2.5]) - standAt(grown!, [20, 2.4]))).toBeLessThan(0.1)
    expect(standAt(grown!, [20, 6])).toBeCloseTo(1, 2)

    // Where door === (left + right) / 2, frontAt matches the original formula identically.
    const levelFront = {
      at: [0, 0] as [number, number],
      rotation: 0,
      half: [4, 2] as [number, number],
      levels: [2, 6, 4] as [number, number, number],
    }
    expect(frontAt(levelFront, [0, -2])).toBeCloseTo(4, 6)
    expect(frontAt(levelFront, [-4, -2])).toBeCloseTo(2, 6)
    expect(frontAt(levelFront, [4, -2])).toBeCloseTo(6, 6)
  })

  test('rail viaduct check is relative to the land under a vertical shift and ground rails flatten with flattened ways', async () => {
    // 1. A basin at -6 m shifts road/rail/villa up by +6 m so rail.levels becomes [6, 6] (> 4),
    // but relative to the land (z = 6) it is still on the ground -> the villa stands with a crossing warning.
    const shiftedRailScene: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 100 },
      open: [],
      ways: [
        {
          name: 'Road',
          is: 'street',
          wide: 6,
          line: [
            [-82, 0],
            [0, 0],
            [82, 0],
          ],
        },
      ],
      railways: [
        {
          id: 'train',
          kind: 'rail',
          line: [
            [-50, 10],
            [50, 10],
          ],
          levels: [0, 0],
        },
      ],
      buildings: [
        {
          id: 'villa',
          name: 'Trackside Villa',
          footprint: [
            [15, 6],
            [25, 6],
            [25, 14],
            [15, 14],
          ],
          height: 8,
        },
        {
          id: 'basin',
          name: 'Basin House',
          footprint: [
            [-25, -14],
            [-15, -14],
            [-15, -6],
            [-25, -6],
          ],
          height: 8,
        },
      ],
    }
    const shiftedRes = buildGeoScenery(shiftedRailScene, {
      size: 160,
      elevationAt: (_, y) => (y < -5 ? -6 : 0),
    })
    expect(checkScenery(shiftedRes.scenery)).toMatchObject([
      { severity: 'warning', code: 'free-crossing', id: 'bldg-villa', other: 'train' },
    ])
    expect(shiftedRes.stats.placedInScenery).toBe(2)
    expect(shiftedRes.houses.find((h) => h.sourceId === 'villa')?.plot?.free).toBe(true)

    // 2. When ways are flattened due to conflicting junction grades, ground-level tram rails lose their levels too.
    const flatTramScene: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 100 },
      open: [],
      ways: [
        {
          name: 'Long Hill',
          is: 'street',
          wide: 6,
          line: [
            [-80, 0],
            [0, 0],
            [0, 50],
            [10, 50],
            [10, 10],
            [80, 10],
          ],
          levels: [-5, -5, 0, 1, 5, 5],
        },
        {
          name: 'Steep Shortcut',
          is: 'lane',
          wide: 4,
          line: [
            [0, 0],
            [10, 10],
          ],
          levels: [-5, 5],
        },
      ],
      railways: [
        {
          id: 'tram',
          kind: 'tram',
          line: [
            [20, 10],
            [70, 10],
          ],
          levels: [5, 5],
        },
      ],
      buildings: [
        {
          id: 'hill-house',
          name: 'Cliff House',
          ground: 5,
          footprint: [
            [40, 16],
            [50, 16],
            [50, 24],
            [40, 24],
          ],
          height: 8,
        },
      ],
    }
    const flatRes = buildGeoScenery(flatTramScene, { size: 160, elevationAt: () => 5 })
    expect(checkScenery(flatRes.scenery)).toEqual([])
    expect(flatRes.origin.elevation).toBe(100)
    expect(flatRes.houses[0]!.plot!.height).toBe(5)
    expect(flatRes.warnings.some((w) => w.includes('Kept surveyed building elevations'))).toBe(true)
    const rails = (flatRes.scenery.layout as { rails?: { levels?: number[] }[] }).rails ?? []
    expect(rails[0]?.levels).toBeUndefined()
  })

  test('verticalOffsetFor includes fallback street samples, picks an unclamped offset when one exists, and ungraded LoD2 stands on levelled land', async () => {
    // 1. Optimal offset: ways at -1, rail at 59, building at -3 -> offset -1 keeps roads/rail in [0, 60] and building at -2.
    const tightScene: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 100 },
      open: [],
      ways: [
        {
          name: 'Road',
          is: 'street',
          wide: 6,
          line: [
            [-82, 0],
            [0, 0],
            [82, 0],
          ],
          levels: [-1, -1, -1],
        },
      ],
      railways: [
        {
          id: 'train',
          kind: 'rail',
          line: [
            [-50, 50],
            [50, 50],
          ],
          levels: [59, 59],
        },
      ],
      buildings: [
        {
          id: 'villa',
          name: 'Villa',
          ground: -3,
          footprint: [
            [15, 6],
            [25, 6],
            [25, 14],
            [15, 14],
          ],
          height: 8,
        },
      ],
    }
    const tightRes = buildGeoScenery(tightScene, { size: 160 })
    expect(checkScenery(tightRes.scenery)).toEqual([])
    expect(tightRes.warnings).toEqual([])
    expect(tightRes.origin.elevation).toBe(99)
    expect(tightRes.houses[0]!.plot!.height).toBe(-2)

    // 2. Fallback street (ways: []) with sloping elevationAt includes its own samples in verticalOffsetFor.
    const fallbackScene: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 100 },
      open: [],
      ways: [],
      buildings: [
        {
          id: 'west-villa',
          name: 'West Villa',
          footprint: [
            [-55, 6],
            [-45, 6],
            [-45, 14],
            [-55, 14],
          ],
          height: 8,
        },
      ],
    }
    const fbRes = buildGeoScenery(fallbackScene, { size: 160, elevationAt: (x) => 0.1 * x })
    expect(checkScenery(fbRes.scenery)).toEqual([])
    const { grown: fbGrown } = await growScenery(fbRes.scenery)
    expect(Math.abs(fbRes.houses[0]!.plot!.height - heightAt(fbGrown!, [-50, 0]))).toBeLessThan(0.1)

    // 3. Ungraded LoD2 building with ground: 5 stands on levelled land when clear, and warns "could not be built" / ignores buildings outside square.
    const lod2Scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Flat Street',
          is: 'street',
          wide: 6,
          line: [
            [-82, 0],
            [0, 0],
            [82, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'raised',
          name: 'Raised Villa',
          ground: 5,
          footprint: [
            [15, 6],
            [25, 6],
            [25, 14],
            [15, 14],
          ],
          height: 8,
        },
        {
          id: 'narrow',
          name: 'Narrow Shed',
          footprint: [
            [36, 6],
            [37, 6],
            [37, 14],
            [36, 14],
          ],
          height: 5,
        },
        {
          id: 'outside',
          name: 'Beyond Edge',
          footprint: [
            [90, 6],
            [94, 6],
            [94, 14],
            [90, 14],
          ],
          height: 8,
        },
      ],
    }
    const lod2Res = buildGeoScenery(lod2Scene, { size: 160 })
    expect(checkScenery(lod2Res.scenery)).toEqual([])
    const { grown: lod2Grown } = await growScenery(lod2Res.scenery)
    expect(lod2Grown!.footprints).toBeUndefined()
    expect(heightAt(lod2Grown!, [20, 10])).toBeCloseTo(5, 1)
    expect(lod2Res.warnings).toEqual(['Did not place 1 building: Narrow Shed (could not be built)'])
  })

  test('SceneryBuilder invalidates cached land meshes when grown.footprints changes under a rail', async () => {
    const baseHouse = (startY: number) => ({
      version: 1 as const,
      name: 'Box',
      scene: {
        time: 'day' as const,
        season: 'summer' as const,
        snowfall: false,
        ground: 'grass' as const,
        plot: [-1, startY - 1, 11, 21] as [number, number, number, number],
        zones: [],
      },
      materials: {},
      floors: [
        {
          id: 'ground',
          name: 'Ground',
          height: 3,
          walls: [
            [0, startY],
            [10, startY],
            [10, 20],
            [0, 20],
          ].map((from, i, ring) => ({
            id: `w${i + 1}`,
            from: from as [number, number],
            to: ring[(i + 1) % 4]! as [number, number],
            thickness: 0.3,
            exterior: true,
            surface: 'plaster' as const,
            openings: [],
          })),
          rooms: [
            {
              id: 'r1',
              name: 'Room',
              outline: [
                [0, startY],
                [10, startY],
                [10, 20],
                [0, 20],
              ] as [number, number][],
              floor: 'wood' as const,
              walls: 'plaster' as const,
            },
          ],
        },
      ],
      roofs: [
        {
          id: 'roof-1',
          type: 'flat' as const,
          rect: [0, startY, 10, 20] as [number, number, number, number],
          eaves: 3.2,
          pitch: 0,
          overhang: 0.1,
          surface: 'rooftiles' as const,
          items: [],
        },
      ],
      objects: [],
    })

    const makeScenery = (startY: number) => ({
      style: 'fachwerk',
      ground: { size: 160 },
      trees: 0,
      outside: 'none' as const,
      layout: {
        square: [
          [-10, -8],
          [10, -8],
          [10, 8],
          [-10, 8],
        ] as [number, number][],
        ways: [
          {
            name: 'High Street',
            is: 'street' as const,
            wide: 4,
            line: [
              [-82, 0],
              [15, 0],
              [82, 0],
            ] as [number, number][],
            levels: [0, 0, 0],
          },
          {
            name: 'Side Road',
            is: 'lane' as const,
            wide: 4,
            line: [
              [15, 0],
              [15, 8],
              [45, 8],
            ] as [number, number][],
            levels: [0, 0, 0],
          },
        ],
        rails: [
          {
            id: 'tram',
            kind: 'tram' as const,
            line: [
              [18, 15],
              [42, 15],
            ] as [number, number][],
          },
        ],
        plots: [
          {
            id: 'b1',
            way: 'high-street',
            at: [30, 14] as [number, number],
            rotation: 0,
            half: [5, 10] as [number, number],
            height: 5,
          },
        ],
      },
      changes: { b1: { house: baseHouse(startY), inPlot: true as const } },
    })

    const lib = new MaterialLibrary()
    const builder = new SceneryBuilder(lib)
    const maxRailY = (group: { children: unknown[] }) => {
      let max = -Infinity
      for (const child of group.children as {
        isMesh?: boolean
        geometry?: {
          attributes: {
            position: {
              count: number
              getX: (i: number) => number
              getY: (i: number) => number
              getZ: (i: number) => number
            }
          }
        }
      }[]) {
        if (!child.isMesh || !child.geometry) continue
        const p = child.geometry.attributes.position
        for (let i = 0; i < p.count; i++) {
          if (Math.abs(p.getX(i) - 30) < 0.1 && Math.abs(Math.abs(-p.getZ(i) - 15) - 0.7175) < 0.05) {
            max = Math.max(max, p.getY(i))
          }
        }
      }
      return max
    }

    const { grown: g1 } = await growScenery(makeScenery(10))
    const { grown: g2 } = await growScenery(makeScenery(14))
    const b1 = await builder.build(g1!)
    const b2 = await builder.build(g2!)
    const fresh2 = buildScenery(g2!, lib)
    expect(maxRailY(b2.group)).toBeCloseTo(maxRailY(fresh2.group), 3)
    expect(maxRailY(b2.group)).toBeLessThan(0.5)
    b1.dispose()
    b2.dispose()
    fresh2.dispose()
  })
})

test('building outcomes include crossings without a corner inside and reserve skipped ids', () => {
  const scene: GeoScene = {
    origin: ORIGIN,
    ways: [],
    open: [],
    buildings: [
      {
        id: 'North/East',
        footprint: [
          [45, 65],
          [65, 45],
          [70, 50],
          [50, 70],
        ],
      },
      {
        id: 'North East',
        footprint: [
          [-60, 20],
          [60, 20],
          [60, 25],
          [-60, 25],
        ],
      },
      {
        id: 'far',
        footprint: [
          [200, 200],
          [220, 200],
          [220, 220],
          [200, 220],
        ],
      },
    ],
  }
  const { buildings } = buildGeoScenery(scene, { size: 100 })
  expect(buildings.map((b) => b.touches)).toEqual([false, true, false])
  expect(buildings.map((b) => b.id)).toEqual(['bldg-north-east', 'bldg-north-east-2', 'bldg-far'])
  expect(buildings[2]).toMatchObject({ status: 'unplaced', reason: 'beyond the edge', converted: false })
})

test('surveyed paving and the nearest free house survive a cap, with all source outcomes in the evaluation', async () => {
  const box = (west: number, east: number): [number, number][] => [
    [west, 6],
    [east, 6],
    [east, 12],
    [west, 12],
  ]
  const scene: GeoScene = {
    origin: ORIGIN,
    ways: [
      {
        name: 'Towpath',
        is: 'footpath',
        wide: 2,
        line: [
          [-52, -20],
          [52, -20],
        ],
      },
    ],
    open: [{ id: 'arcade', is: 'square', outline: box(-12, 12) }],
    buildings: [
      { id: 'far', footprint: box(20, 30) },
      { id: 'near', footprint: box(-4, 4) },
      { id: 'thin', footprint: box(-20, -19) },
      { id: 'edge', footprint: box(45, 55) },
    ],
  }
  const result = buildGeoScenery(scene, { size: 100, maxHouses: 1 })
  const { grown, problems } = await growScenery(result.scenery)
  expect(problems).toEqual([])
  expect(grown!.houses.map((h) => h.id)).toEqual(['bldg-near'])
  expect(grown!.ways.map((w) => w.wide)).toEqual([2])
  expect(result.stats.openSpaces).toBe(2)
  const metrics = computeMetrics(
    { id: 'town', name: 'Town', tag: '', size: 100, coords: [10, 50] },
    scene,
    result,
    grown,
    [],
    0,
    0,
  )
  expect(metrics).toMatchObject({ sourceBuildingsInBounds: 4, eligibleBuildings: 2, placedBuildings: 1 })
  expect(metrics.missingBuildings).toMatchObject([
    { sourceId: 'far', reason: 'house limit' },
    { sourceId: 'thin', reason: expect.stringContaining('2–190 m') },
    { sourceId: 'edge', reason: 'beyond the edge' },
  ])
})

test('a grade away from a canal leaves the bridge, a high deck rules it out', () => {
  const crossing = (z: number) =>
    buildGeoScenery(
      {
        origin: ORIGIN,
        open: [],
        buildings: [],
        ways: [
          {
            name: 'Hill',
            is: 'street',
            wide: 6,
            line: [
              [-90, 0],
              [-10, 0],
              [90, 0],
            ],
            levels: [6, z, z],
          },
        ],
        canals: [
          {
            id: 'cut',
            wide: 6,
            line: [
              [35, -45],
              [35, 45],
            ],
          },
        ],
      },
      { size: 160 },
    )
  const low = crossing(0)
  expect(checkScenery(low.scenery)).toEqual([])
  expect(low.stats.canals).toBe(1)
  const high = crossing(2)
  expect(checkScenery(high.scenery)).toEqual([])
  expect(high.stats.canals).toBe(0)
  expect(high.warnings.some((w) => w.includes('"cut"') && w.includes('"hill"'))).toBe(true)
})

test('a side path ending in a canal gives way when the rest of the streets stay connected', () => {
  const result = buildGeoScenery(
    {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Bank',
          is: 'street',
          wide: 6,
          line: [
            [-90, 0],
            [90, 0],
          ],
        },
        {
          name: 'Pier',
          is: 'footpath',
          wide: 2,
          line: [
            [30, 0],
            [30, 20],
          ],
        },
      ],
      canals: [
        {
          id: 'cut',
          wide: 6,
          line: [
            [-60, 20],
            [60, 20],
          ],
        },
      ],
    },
    { size: 160 },
  )
  expect(checkScenery(result.scenery)).toEqual([])
  expect(result.stats.canals).toBe(1)
  expect(result.stats.importedWays).toBe(1)
  expect(result.warnings.some((w) => w.includes('"cut"') && w.includes('pier'))).toBe(true)
})

test('building ids stay distinct from street furniture even after numbering duplicates', () => {
  const { scenery, buildings } = buildGeoScenery(
    {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Bldg',
          wide: 6,
          is: 'street',
          line: [
            [-55, 0],
            [55, 0],
          ],
        },
      ],
      buildings: ['lamp-1', 'bridge', 'car', 'Car'].map((id, i) => ({
        id,
        footprint: rect(i * 12 - 24, 10, i * 12 - 16, 18),
      })),
    },
    { size: 100 },
  )
  expect(checkScenery(scenery)).toEqual([])
  expect(new Set(buildings.map((b) => b.id)).size).toBe(4)
  expect(buildings.every((b) => b.status === 'placed')).toBe(true)
})

test('the implied beach sea gives way before a road anchored on the northern edge', () => {
  const { scenery, warnings } = buildGeoScenery(
    {
      origin: ORIGIN,
      buildings: [],
      open: [],
      ways: [
        {
          name: 'Coast',
          wide: 6,
          is: 'street',
          line: [
            [28, 55],
            [28, 10],
          ],
        },
        {
          name: 'Main',
          wide: 6,
          is: 'street',
          line: [
            [-55, 0],
            [55, 0],
          ],
        },
      ],
    },
    { size: 100, ground: 'beach' },
  )
  expect(scenery.water).toBe('none')
  expect(warnings).toContainEqual(expect.stringContaining('Dropped procedural water'))
  expect(scenery.layout).toMatchObject({ ways: [{ name: 'Coast' }, { name: 'Main' }] })
  expect(checkScenery(scenery)).toEqual([])
})

test('a building beyond a corner cannot shift the datum of one inside', () => {
  const { origin, houses, buildings } = buildGeoScenery(
    {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        { id: 'near', footprint: rect(6, 9, 14, 17), ground: 2 },
        {
          id: 'far',
          footprint: [
            [45, 65],
            [65, 45],
            [70, 50],
            [50, 70],
          ],
          ground: -80,
        },
      ],
    },
    { size: 100 },
  )
  expect(buildings.map((b) => b.touches)).toEqual([true, false])
  expect(origin.elevation).toBe(0)
  expect(houses.find((h) => h.sourceId === 'near')?.plot?.height).toBe(2)
})

test('the house limit warning names only the omitted buildings with names', () => {
  const { warnings } = buildGeoScenery(
    {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        { id: 'kept', name: 'Hall', footprint: rect(-4, 6, 4, 14) },
        { id: 'named', name: 'Mill', footprint: rect(-24, 6, -16, 14) },
        { id: 'other', footprint: rect(16, 6, 24, 14) },
      ],
    },
    { maxHouses: 1 },
  )
  expect(warnings).toContain('Did not place 2 buildings (house limit), including Mill (house limit)')
})

test('after flattening streets only rails more than four metres above the land keep their clearance', () => {
  const { scenery, warnings } = buildGeoScenery(
    {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Hill',
          is: 'street',
          wide: 6,
          line: [
            [-82, 0],
            [0, 0],
            [0, 50],
            [10, 50],
            [10, 10],
            [82, 10],
          ],
          levels: [-5, -5, 0, 1, 5, 5],
        },
        {
          name: 'Shortcut',
          is: 'lane',
          wide: 4,
          line: [
            [0, 0],
            [10, 10],
          ],
          levels: [-5, 5],
        },
      ],
      railways: [
        {
          id: 'low',
          kind: 'rail',
          line: [
            [-50, -20],
            [50, -20],
          ],
          levels: [9, 9],
        },
        {
          id: 'high',
          kind: 'rail',
          line: [
            [-50, -40],
            [50, -40],
          ],
          levels: [10, 10],
        },
      ],
    },
    { size: 160, elevationAt: () => 5 },
  )
  expect(warnings).toContainEqual(expect.stringContaining('Flattened street'))
  const { rails } = scenery.layout as { rails: { id: string; levels?: number[] }[] }
  expect(rails.map((r) => [r.id, r.levels])).toEqual([
    ['low', undefined],
    ['high', [5, 5]],
  ])
})
