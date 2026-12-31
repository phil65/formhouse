import { describe, expect, test } from 'bun:test'
import { validateHouse } from '../src/index.js'
import { checkScenery, growScenery } from '../src/scenery/index.js'
import {
  bboxFromCenter,
  buildGeoScenery,
  cropGeoScene,
  decodeTerrariumPixel,
  importSingleHouse,
  mergeGeoScenes,
  reprojectGeoScene,
  terrariumSampler,
  terrariumTilesFor,
  type DecodedTerrariumTile,
  type GeoScene,
} from '../src/geo/index.js'

const ORIGIN = { lon: 10.1788, lat: 49.3768, elevation: 350 }

function encodeTerrarium(metres: number): [number, number, number] {
  const v = metres + 32768
  const r = Math.floor(v / 256)
  const g = Math.floor(v - r * 256)
  const b = Math.round((v - r * 256 - g) * 256)
  return [r, g, b]
}

describe('wizard helpers: mergeGeoScenes, cropGeoScene, importSingleHouse', () => {
  test('mergeGeoScenes fuses OSM streets/metadata with LoD2 geometry across different origins', async () => {
    const osmScene: GeoScene = {
      origin: ORIGIN,
      open: [
        {
          id: 'market',
          is: 'square',
          outline: [
            [-10, -10],
            [10, -10],
            [10, 10],
            [-10, 10],
          ],
        },
      ],
      ways: [
        {
          name: 'Marktgasse',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [170, 0],
          ],
        },
      ],
      trees: 25,
      buildings: [
        {
          id: 'osm-b1',
          name: 'Rathaus',
          wallSurface: 'stone:#d4c8b4',
          roofSurface: 'slate',
          use: 'civic',
          floors: 3,
          footprint: [
            [18, 5],
            [30, 5],
            [30, 15],
            [18, 15],
          ],
        },
        {
          id: 'osm-only',
          name: 'Garden Shed',
          footprint: [
            [-30, 5],
            [-22, 5],
            [-22, 11],
            [-30, 11],
          ],
          floors: 1,
        },
      ],
    }

    // LoD2 scene with slightly shifted origin (+0.0005 deg lon, elevation 348 m) and measured 3D roof geometry.
    const lod2Origin = { lon: ORIGIN.lon + 0.0005, lat: ORIGIN.lat, elevation: 348 }
    // Reproject the OSM building coords into lod2Origin so they overlap in real world space.
    const dummyInOsm: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        {
          id: 'DE_BY_1001',
          ground: 0,
          height: 14.2,
          eaves: 9.6,
          roof: { type: 'hip', pitch: 38, eaves: 9.6, top: 14.2 },
          footprint: [
            [18.1, 5.1],
            [30.1, 5.1],
            [30.1, 15.1],
            [18.1, 15.1],
          ],
        },
      ],
    }
    const lod2Scene = reprojectGeoScene(dummyInOsm, lod2Origin)

    const merged = mergeGeoScenes(osmScene, lod2Scene)
    expect(merged.origin).toEqual(ORIGIN)
    expect(merged.ways).toHaveLength(1)
    expect(merged.trees).toBe(25)
    expect(merged.buildings).toHaveLength(2)

    const rathaus = merged.buildings.find((b) => b.id === 'DE_BY_1001')!
    expect(rathaus.name).toBe('Rathaus')
    expect(rathaus.wallSurface).toBe('stone:#d4c8b4')
    expect(rathaus.roofSurface).toBe('slate')
    expect(rathaus.roof?.type).toBe('hip')
    expect(rathaus.roof?.pitch).toBe(38)
    expect(rathaus.eaves).toBe(9.6)
    expect(rathaus.floors).toBe(3)

    const result = buildGeoScenery(merged)
    expect(checkScenery(result.scenery)).toEqual([])
    expect(result.stats.placedInScenery).toBe(2)
    for (const h of result.houses) expect(validateHouse(h.house)).toEqual([])
    const { grown, problems } = await growScenery(result.scenery)
    expect(problems).toEqual([])
    expect(grown?.houses).toHaveLength(2)
  })

  test('cropGeoScene and buildGeoScenery skip distant buildings on 1x1 km tiles by default', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Center Ave',
          is: 'street',
          wide: 6,
          line: [
            [-400, 0],
            [0, 0],
            [400, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'near-home',
          footprint: [
            [15, 5],
            [25, 5],
            [25, 13],
            [15, 13],
          ],
          floors: 2,
        },
        {
          id: 'far-home',
          footprint: [
            [350, 350],
            [360, 350],
            [360, 358],
            [350, 358],
          ],
          floors: 2,
        },
      ],
    }

    const cropped = cropGeoScene(scene, { radius: 170 })
    expect(cropped.buildings.map((b) => b.id)).toEqual(['near-home'])

    const fast = buildGeoScenery(scene, { size: 300 })
    expect(fast.houses.map((h) => h.sourceId)).toEqual(['near-home'])
    expect(fast.stats.skippedBuildings).toBe(1)

    const full = buildGeoScenery(scene, { size: 300, includeOutsideHouses: true })
    expect(full.houses.map((h) => h.sourceId)).toEqual(['near-home', 'far-home'])
  })

  test('importSingleHouse detects neighboring party walls and orients toward the street', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [
        {
          name: 'Row Street',
          is: 'street',
          wide: 6,
          line: [
            [-60, 0],
            [60, 0],
          ],
        },
      ],
      buildings: [
        {
          id: 'row-west',
          footprint: [
            [0, 5],
            [8, 5],
            [8, 13],
            [0, 13],
          ],
          floors: 2,
        },
        {
          id: 'row-middle',
          name: 'My Townhouse',
          footprint: [
            [8, 5],
            [16, 5],
            [16, 13],
            [8, 13],
          ],
          floors: 2,
        },
        {
          id: 'row-east',
          footprint: [
            [16, 5],
            [24, 5],
            [24, 13],
            [16, 13],
          ],
          floors: 2,
        },
      ],
    }

    const picked = importSingleHouse(scene, 'row-middle')!
    expect(picked).toBeDefined()
    expect(picked.name).toBe('My Townhouse')
    expect(validateHouse(picked.house)).toEqual([])

    const groundWalls = picked.house.floors[0]!.walls
    // East and west walls are party walls (0 openings); south front wall has a door, north back wall has windows.
    const wallsWithOpenings = groundWalls.filter((w) => w.openings.length > 0)
    expect(wallsWithOpenings).toHaveLength(2)
    expect(groundWalls.some((w) => w.openings.some((o) => o.type === 'door'))).toBe(true)
    expect(importSingleHouse(scene, 'nonexistent')).toBeUndefined()
  })
})

describe('Terrarium DEM tile math and bilinear sampler', () => {
  test('decodes Terrarium RGB pixels and computes tiles for a bounding box', () => {
    const [r, g, b] = encodeTerrarium(412.25)
    expect(decodeTerrariumPixel(r, g, b)).toBeCloseTo(412.25, 2)

    const bbox = bboxFromCenter([ORIGIN.lon, ORIGIN.lat], 340)
    const specs = terrariumTilesFor(bbox, { zoom: 14 })
    expect(specs.length).toBeGreaterThanOrEqual(1)
    expect(specs.length).toBeLessThanOrEqual(4)
    expect(specs[0]!.request.method).toBe('GET')
    expect(specs[0]!.request.url).toMatch(
      /^https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\/terrarium\/14\/\d+\/\d+\.png$/,
    )
  })

  test('terrariumSampler bilinearly interpolates elevation and feeds buildGeoScenery levels', async () => {
    const bbox = bboxFromCenter([ORIGIN.lon, ORIGIN.lat], 340)
    const specs = terrariumTilesFor(bbox, { zoom: 14 })

    // Create synthetic sloped Terrarium tiles: elevation rises gently from 100 m at north (y=0) to 110 m at south (y=15).
    const size = 16
    const decoded: DecodedTerrariumTile[] = specs.map((spec) => {
      const data = new Uint8Array(size * size * 4)
      for (let py = 0; py < size; py++) {
        const elev = 100 + (py / (size - 1)) * 10
        const [r, g, b] = encodeTerrarium(elev)
        for (let px = 0; px < size; px++) {
          const idx = (py * size + px) * 4
          data[idx] = r
          data[idx + 1] = g
          data[idx + 2] = b
          data[idx + 3] = 255
        }
      }
      return { z: spec.z, x: spec.x, y: spec.y, width: size, height: size, data }
    })

    const { absoluteAt, elevationAt, baseElevation } = terrariumSampler(decoded, { lon: ORIGIN.lon, lat: ORIGIN.lat })
    expect(baseElevation).toBeGreaterThan(100)
    expect(baseElevation).toBeLessThan(110)
    expect(elevationAt(0, 0)).toBe(0)
    // Moving south (-y) increases elevation on our synthetic slope.
    expect(absoluteAt(0, -100)!).toBeGreaterThan(absoluteAt(0, 100)!)

    // Wire directly into buildGeoScenery elevationAt to verify end-to-end terrain + street levels.
    const scene: GeoScene = {
      origin: { lon: ORIGIN.lon, lat: ORIGIN.lat, elevation: baseElevation },
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Slope Road',
          is: 'street',
          wide: 6,
          line: [
            [0, -170],
            [0, 0],
            [0, 170],
          ],
        },
      ],
    }

    const res = buildGeoScenery(scene, { elevationAt })
    expect(checkScenery(res.scenery)).toEqual([])
    const { grown, problems } = await growScenery(res.scenery)
    expect(problems).toEqual([])
    expect(grown?.ways[0]!.levels?.length).toBeGreaterThanOrEqual(2)
  })

  test('handles origin.elevation=0, out-of-tile origin min fallback, and antimeridian bboxes', () => {
    // Antimeridian crossing: [179.999, 0.001, -179.999, 0.002] at zoom 14 -> columns 16383 and 0 (2 tiles total).
    const crossTiles = terrariumTilesFor([179.999, 0.001, -179.999, 0.002], { zoom: 14 })
    expect(crossTiles.map((t) => t.x).sort((a, b) => a - b)).toEqual([0, 16383])

    // origin.elevation === 0 still uses DEM height at origin (not 0), avoiding 60 m saturation.
    const bbox = bboxFromCenter([ORIGIN.lon, ORIGIN.lat], 200)
    const spec = terrariumTilesFor(bbox, { zoom: 14 })[0]!
    const [r, g, b] = encodeTerrarium(350)
    const data = new Uint8Array(16 * 16 * 4)
    for (let i = 0; i < 16 * 16; i++) {
      data[i * 4] = r
      data[i * 4 + 1] = g
      data[i * 4 + 2] = b
      data[i * 4 + 3] = 255
    }
    const tile: DecodedTerrariumTile = { z: spec.z, x: spec.x, y: spec.y, width: 16, height: 16, data }

    const s1 = terrariumSampler([tile], { lon: ORIGIN.lon, lat: ORIGIN.lat, elevation: 0 })
    expect(s1.baseElevation).toBeCloseTo(350, 1)
    expect(s1.elevationAt(0, 0)).toBe(0)

    // When origin is outside loaded tiles, falls back to minimum elevation of loaded tiles.
    const s2 = terrariumSampler([tile], { lon: ORIGIN.lon + 1, lat: ORIGIN.lat, elevation: 0 })
    expect(s2.baseElevation).toBeCloseTo(350, 1)
  })
})

describe('second-round review regressions', () => {
  test('common vertical offset preserves relative heights for negative road levels and 350 m LoD2 merges', () => {
    const osm: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 0 },
      open: [],
      ways: [
        {
          name: 'Valley Road',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [170, 0],
          ],
          levels: [-8, -5, -3],
        },
      ],
      buildings: [],
    }
    const lod2: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 350 },
      open: [],
      ways: [],
      buildings: [
        {
          id: 'low-bldg',
          ground: 0,
          floors: 2,
          footprint: [
            [10, 6],
            [20, 6],
            [20, 14],
            [10, 14],
          ],
        },
        {
          id: 'high-bldg',
          ground: 5,
          floors: 2,
          footprint: [
            [25, 6],
            [35, 6],
            [35, 14],
            [25, 14],
          ],
        },
      ],
    }

    const merged = mergeGeoScenes(osm, lod2)
    expect(merged.origin.elevation).toBe(350)
    const res = buildGeoScenery(merged)
    expect(checkScenery(res.scenery)).toEqual([])
    expect(res.houses[0]!.height).toBeCloseTo(8, 1)
    expect(res.houses[1]!.height).toBeCloseTo(13, 1)
  })

  test('mergeGeoScenes global matching does not let an adjacent building steal an exact match', () => {
    const base: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        {
          id: 'base-house',
          name: 'Exact Match House',
          footprint: [
            [0, 0],
            [4, 0],
            [4, 8],
            [0, 8],
          ],
        },
      ],
    }
    const overlay: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        {
          id: 'adjacent-neighbor',
          footprint: [
            [4, 0],
            [8, 0],
            [8, 8],
            [4, 8],
          ],
        },
        {
          id: 'exact-copy',
          footprint: [
            [0, 0],
            [4, 0],
            [4, 8],
            [0, 8],
          ],
        },
      ],
    }

    const merged = mergeGeoScenes(base, overlay)
    expect(merged.buildings.find((b) => b.id === 'exact-copy')?.name).toBe('Exact Match House')
    expect(merged.buildings.find((b) => b.id === 'adjacent-neighbor')?.name).toBeUndefined()
  })

  test('pruning unanchored roads re-checks square connectivity, stair landings, elevated canal crossings, and point budget', () => {
    // 1. Pruning horizontal road must also prune now-disconnected vertical through-road.
    const disconnectedAfterPrune: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Floating Bar',
          is: 'lane',
          wide: 4,
          line: [
            [-30, 0],
            [30, 0],
          ],
        },
        {
          name: 'Side Through',
          is: 'street',
          wide: 6,
          line: [
            [20, -170],
            [20, 10],
          ],
        },
      ],
    }
    expect(checkScenery(buildGeoScenery(disconnectedAfterPrune).scenery)).toEqual([])

    // 2. 10 m stairway rising 5 m must be clamped accounting for flight() landings (<= 3.9 m).
    const steepStairs: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Base Road',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [170, 0],
          ],
          levels: [0, 0, 0],
        },
        {
          name: 'Steep Steps',
          is: 'stairs',
          wide: 2,
          line: [
            [0, 0],
            [0, 10],
          ],
          levels: [0, 5],
        },
      ],
    }
    expect(checkScenery(buildGeoScenery(steepStairs).scenery)).toEqual([])

    // 3. Canal crossed by an elevated road at z=5 m is safely dropped so checkScenery passes.
    const elevatedCanal: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'High Bridge',
          is: 'street',
          wide: 6,
          line: [
            [-170, 0],
            [0, 0],
            [170, 0],
          ],
          levels: [5, 5, 5],
        },
      ],
      canals: [
        {
          id: 'low-canal',
          wide: 6,
          line: [
            [30, -40],
            [30, 40],
          ],
        },
      ],
    }
    expect(checkScenery(buildGeoScenery(elevatedCanal).scenery)).toEqual([])

    // 4. Dense 25x25 crossing grid (625 crossings -> 1250+ points) is pruned cleanly within the 1200-point limit.
    const gridWays: GeoScene['ways'] = []
    for (let i = -12; i <= 12; i++) {
      const c = i * 4
      gridWays.push({
        name: `H Road ${i + 13}`,
        is: 'lane',
        wide: 3,
        line: [
          [-55, c],
          [55, c],
        ],
      })
      gridWays.push({
        name: `V Road ${i + 13}`,
        is: 'lane',
        wide: 3,
        line: [
          [c, -55],
          [c, 55],
        ],
      })
    }
    const denseRes = buildGeoScenery({ origin: ORIGIN, open: [], buildings: [], ways: gridWays }, { size: 100 })
    expect(checkScenery(denseRes.scenery)).toEqual([])
  })
})
