import { describe, expect, test } from 'bun:test'
import { validateHouse } from '../src/index.js'
import { checkScenery, growScenery } from '../src/scenery/index.js'
import {
  bboxCenter,
  bboxFromCenter,
  buildGeoScenery,
  cropGeoScene,
  decodeTerrariumPixel,
  diffGeoScenes,
  importSingleHouse,
  localToWgs84,
  mergeGeoScenes,
  overpassQuery,
  overtureCliCommands,
  overtureDuckDbSql,
  parseOverpass,
  parseOverture,
  reprojectGeoScene,
  terrariumSampler,
  terrariumTilesFor,
  wgs84ToLocal,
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
  test('the tiles of a box go on beyond 180 degrees, however its edges are written', () => {
    const columns = (bbox: [number, number, number, number], zoom = 14) =>
      terrariumTilesFor(bbox, { zoom }).map(({ x }) => x)
    const center: [number, number] = [179.999, 0.01]
    const box = bboxFromCenter(center, 340)
    expect(box[2]).toBeGreaterThan(180)
    expect(columns(box)).toEqual([16383, 0])
    expect(columns(bboxFromCenter([-179.999, 0.01], 340))).toEqual([16383, 0])
    expect(columns([179.998, 0.008, -179.999, 0.012])).toEqual([16383, 0])
    expect(columns([-180, -80, 180, 80], 2).slice(0, 4)).toEqual([0, 1, 2, 3])
    expect(new Set(columns([-180, -80, 180, 80], 2)).size).toBe(4)

    // What was asked for is enough for every point of the box.
    const tiles = terrariumTilesFor(box).map(({ z, x, y }) => {
      return { z, x, y, width: 1, height: 1, data: new Uint8Array([128, 50, 0, 255]) }
    })
    const { absoluteAt } = terrariumSampler(tiles, { lon: center[0], lat: center[1] })
    for (const east of [-160, 0, 110, 160]) expect(absoluteAt(east, 0)).toBe(50)
  })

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

    // Antimeridian wrapping in terrariumSampler: samples wrap modulo 2^zoom in both directions.
    const fillTile = (z: number, x: number, y: number, elev: number): DecodedTerrariumTile => {
      const [tr, tg, tb] = encodeTerrarium(elev)
      const buf = new Uint8Array(4 * 4 * 4)
      for (let i = 0; i < 16; i++) {
        buf[i * 4] = tr
        buf[i * 4 + 1] = tg
        buf[i * 4 + 2] = tb
        buf[i * 4 + 3] = 255
      }
      return { z, x, y, width: 4, height: 4, data: buf }
    }
    const westTile = fillTile(14, 16383, 8192, 120)
    const eastTile = fillTile(14, 0, 8192, 240)
    const eastCross = terrariumSampler([westTile, eastTile], { lon: 179.995, lat: -0.005 })
    expect(eastCross.absoluteAt(0, 0)).toBeCloseTo(120, 1)
    expect(eastCross.absoluteAt(1000, 0)).toBeCloseTo(240, 1)
    const westCross = terrariumSampler([westTile, eastTile], { lon: -179.995, lat: -0.005 })
    expect(westCross.absoluteAt(0, 0)).toBeCloseTo(240, 1)
    expect(westCross.absoluteAt(-1000, 0)).toBeCloseTo(120, 1)
  })
})

describe('second-round review regressions', () => {
  test('common vertical offset preserves relative heights for negative road levels and 350 m LoD2 merges', () => {
    const flatOsm: GeoScene = {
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
        },
      ],
      buildings: [],
    }
    const valleyOsm: GeoScene = {
      ...flatOsm,
      origin: { lon: 10, lat: 50, elevation: 350 },
      ways: [{ ...flatOsm.ways[0]!, levels: [-8, -5, -3] }],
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

    // Flat OSM (elevation=0, no explicit vertical coordinates) adopts LoD2's 350 m datum.
    const flatMerged = mergeGeoScenes(flatOsm, lod2)
    expect(flatMerged.origin.elevation).toBe(350)
    expect(flatMerged.buildings.find((b) => b.id === 'low-bldg')?.ground).toBe(0)

    // Same-datum negative road levels + LoD2 ground heights shift together cleanly.
    const merged = mergeGeoScenes(valleyOsm, lod2)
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

  test('diffGeoScenes and mergeGeoScenes report footprint splits, area, roof and height conflicts and merge POIs/railways', () => {
    const osm: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      pois: [
        { id: 'osm-stop-1', kind: 'bus_stop', at: [5, -4], name: 'Hauptstraße', lines: ['153'] },
        { id: 'osm-fountain', kind: 'fountain', at: [0, 0], name: 'Brunnen' },
      ],
      railways: [
        {
          id: 'rail-1',
          kind: 'tram',
          name: 'Linie 1',
          line: [
            [-50, -10],
            [50, -10],
          ],
          gauge: 1435,
          electrified: true,
        },
      ],
      buildings: [
        // Two terrace parcels that ALKIS LoD2 merged into one wide block.
        {
          id: 'osm-12',
          name: 'Hauptstraße 12',
          floors: 3,
          roof: { type: 'gable' },
          footprint: [
            [0, 5],
            [10, 5],
            [10, 15],
            [0, 15],
          ],
        },
        {
          id: 'osm-14',
          name: 'Hauptstraße 14',
          floors: 3,
          roof: { type: 'gable' },
          footprint: [
            [10, 5],
            [20, 5],
            [20, 15],
            [10, 15],
          ],
        },
      ],
    }

    const lod2: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      pois: [{ id: 'ov-stop-1', kind: 'bus_stop', at: [7, -4], name: 'Hauptstraße', lines: ['159'], shelter: true }],
      buildings: [
        {
          id: 'DENW_BLOCK',
          height: 13.4,
          roof: { type: 'flat', pitch: 0, eaves: 13.4, top: 13.4 },
          footprint: [
            [0, 5],
            [20, 5],
            [20, 15],
            [0, 15],
          ],
        },
      ],
    }

    const conflicts = diffGeoScenes(osm, lod2)
    const kinds = new Set(conflicts.map((c) => c.kind))
    expect(kinds.has('footprint-split')).toBe(true)
    expect(kinds.has('footprint-area')).toBe(true)
    expect(kinds.has('roof-type')).toBe(true)
    expect(kinds.has('height')).toBe(true)

    const merged = mergeGeoScenes(osm, lod2)
    expect(merged.warnings?.length).toBeGreaterThanOrEqual(4)
    expect(merged.pois).toHaveLength(2) // deduplicated co-located bus_stop
    const stop = merged.pois!.find((p) => p.kind === 'bus_stop')!
    expect(stop.lines).toEqual(['153', '159'])
    expect(stop.shelter).toBe(true)
    expect(merged.railways).toHaveLength(1)

    const cropped = cropGeoScene(merged, { radius: 8 })
    expect(cropped.pois).toHaveLength(2)
  })

  test('mergeGeoScenes POI deduplication preserves distinct overlay benches, picks nearest base POI, and enriches rotation', () => {
    const emptyBase: GeoScene = { origin: ORIGIN, open: [], ways: [], buildings: [] }
    const overlayBenches: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [],
      pois: [
        { id: 'bench-a', kind: 'bench', at: [0, 0] },
        { id: 'bench-b', kind: 'bench', at: [7, 0] },
      ],
    }
    const preserved = mergeGeoScenes(emptyBase, overlayBenches)
    expect(preserved.pois).toHaveLength(2)
    expect(preserved.pois!.map((p) => p.id)).toEqual(['bench-a', 'bench-b'])

    // Nearest matching one-to-one against original base POIs with kind-specific tolerances + rotation enrichment.
    const baseWithPois: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [],
      pois: [
        { id: 'base-bench-far', kind: 'bench', at: [0, 0] },
        { id: 'base-bench-near', kind: 'bench', at: [2, 0] },
        { id: 'base-stop', kind: 'bus_stop', at: [0, 20], lines: ['10'] },
      ],
    }
    const ovWithPois: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [],
      pois: [
        { id: 'ov-bench-match', kind: 'bench', at: [1.8, 0], name: 'Park Bench', rotation: 90 },
        { id: 'ov-bench-too-far', kind: 'bench', at: [5.5, 0], rotation: 45 },
        { id: 'ov-stop', kind: 'bus_stop', at: [10, 20], operator: 'KVB', shelter: true, rotation: 180, lines: ['12'] },
      ],
    }

    const merged = mergeGeoScenes(baseWithPois, ovWithPois)
    expect(merged.pois).toHaveLength(4)
    const farBench = merged.pois!.find((p) => p.id === 'base-bench-far')!
    const nearBench = merged.pois!.find((p) => p.id === 'base-bench-near')!
    expect(farBench.rotation).toBeUndefined()
    expect(nearBench.rotation).toBe(90)
    expect(nearBench.name).toBe('Park Bench')
    expect(merged.pois!.some((p) => p.id === 'ov-bench-too-far')).toBe(true)

    const stop = merged.pois!.find((p) => p.id === 'base-stop')!
    expect(stop.rotation).toBe(180)
    expect(stop.operator).toBe('KVB')
    expect(stop.shelter).toBe(true)
    expect(stop.lines).toEqual(['10', '12'])
  })

  test('mergeGeoScenes keeps base elevation datum when base has explicit vertical coordinates', () => {
    const base: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 0 },
      open: [],
      ways: [],
      buildings: [],
      railways: [
        {
          id: 'base-rail',
          kind: 'rail',
          line: [
            [-40, 0],
            [40, 0],
          ],
          levels: [5, 5],
        },
      ],
    }
    const overlay: GeoScene = {
      origin: { lon: 10, lat: 50, elevation: 350 },
      open: [],
      ways: [],
      buildings: [
        {
          id: 'ov-bldg',
          ground: 0,
          floors: 2,
          footprint: [
            [10, 10],
            [20, 10],
            [20, 18],
            [10, 18],
          ],
        },
      ],
      railways: [
        {
          id: 'ov-rail',
          kind: 'tram',
          line: [
            [-20, 25],
            [20, 25],
          ],
          levels: [2, 2],
        },
      ],
    }

    const merged = mergeGeoScenes(base, overlay)
    expect(merged.origin.elevation).toBe(0)
    expect(merged.railways!.find((r) => r.id === 'base-rail')?.levels).toEqual([5, 5])
    expect(merged.railways!.find((r) => r.id === 'ov-rail')?.levels).toEqual([352, 352])
    expect(merged.buildings.find((b) => b.id === 'ov-bldg')?.ground).toBe(350)
  })

  test('diffGeoScenes compares comparable height measurements without conflating eaves and ridge heights', () => {
    const rect: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 8],
      [0, 8],
    ]
    const makeScene = (b: GeoScene['buildings'][number]): GeoScene => ({
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [b],
    })

    // eaves: 6 + roof.top: 10 vs height: 10 -> total heights both 10 m -> NO conflict.
    const noConflict = diffGeoScenes(
      makeScene({ id: 'b1', eaves: 6, roof: { type: 'gable', top: 10 }, footprint: rect }),
      makeScene({ id: 'o1', height: 10, footprint: rect }),
    )
    expect(noConflict.filter((c) => c.kind === 'height')).toEqual([])

    // height: 14 vs height: 10 -> 4 m measured difference -> height conflict.
    const measuredConflict = diffGeoScenes(
      makeScene({ id: 'b2', height: 14, footprint: rect }),
      makeScene({ id: 'o2', height: 10, footprint: rect }),
    )
    expect(measuredConflict.filter((c) => c.kind === 'height')).toHaveLength(1)

    // eaves-only vs total-height-only -> incomparable -> NO conflict.
    const incomparable = diffGeoScenes(
      makeScene({ id: 'b3', eaves: 6, footprint: rect }),
      makeScene({ id: 'o3', height: 10, footprint: rect }),
    )
    expect(incomparable.filter((c) => c.kind === 'height')).toEqual([])

    // eaves vs eaves -> comparable (> 2.5 m triggers conflict).
    const eavesConflict = diffGeoScenes(
      makeScene({ id: 'b4', eaves: 6, footprint: rect }),
      makeScene({ id: 'o4', eaves: 9.5, footprint: rect }),
    )
    expect(eavesConflict.filter((c) => c.kind === 'height')).toHaveLength(1)

    // estimated floor height vs measured total height uses 3.5 m threshold and marks (estimated).
    const estClose = diffGeoScenes(
      makeScene({ id: 'b5', floors: 3, footprint: rect }),
      makeScene({ id: 'o5', height: 12, footprint: rect }),
    )
    expect(estClose.filter((c) => c.kind === 'height')).toEqual([])

    const estFar = diffGeoScenes(
      makeScene({ id: 'b6', floors: 3, footprint: rect }),
      makeScene({ id: 'o6', height: 13.5, footprint: rect }),
    )
    const estHeightConflicts = estFar.filter((c) => c.kind === 'height')
    expect(estHeightConflicts).toHaveLength(1)
    expect(estHeightConflicts[0]!.message).toContain('(estimated)')
  })

  test('cropGeoScene uses real segment-rectangle intersection for railways, ways and canals', () => {
    const scene: GeoScene = {
      origin: ORIGIN,
      open: [],
      buildings: [],
      ways: [
        {
          name: 'Missed Diagonal Road',
          is: 'street',
          line: [
            [-30, 80],
            [80, -30],
          ],
        },
      ],
      canals: [
        {
          id: 'missed-canal',
          wide: 4,
          line: [
            [-30, 80],
            [80, -30],
          ],
        },
      ],
      railways: [
        {
          // Bounding box [-30, -30, 80, 80] encloses [-20, -20, 20, 20], but x + y = 50 never enters it.
          id: 'missed-diagonal-rail',
          kind: 'rail',
          line: [
            [-30, 80],
            [80, -30],
          ],
        },
        {
          // Endpoints outside [-20, -20, 20, 20], but x + y = 30 crosses from [10, 20] to [20, 10].
          id: 'crossing-diagonal-rail',
          kind: 'rail',
          line: [
            [-30, 60],
            [60, -30],
          ],
        },
      ],
    }

    const cropped = cropGeoScene(scene, { rect: [-20, -20, 20, 20] })
    expect(cropped.ways).toEqual([])
    expect(cropped.canals).toEqual([])
    expect(cropped.railways!.map((r) => r.id)).toEqual(['crossing-diagonal-rail'])
  })

  test('concave L-shaped building with uneven vertex density uses area-weighted centroid and filters tiny split noise', () => {
    // Thick L-shape [0,0]-[12,0]-[12,6]-[6,6]-[6,12]-[0,12]: area=108, area-weighted centroid=(5,5).
    // Add 20 extra vertices along the right edge [12,0]->[12,6], which pulls vertex mean to ~(10.7, 3.5).
    const denseEdge: [number, number][] = []
    for (let i = 1; i <= 20; i++) denseEdge.push([12, (6 * i) / 21])
    const denseL: [number, number][] = [[0, 0], [12, 0], ...denseEdge, [12, 6], [6, 6], [6, 12], [0, 12]]

    const base: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [{ id: 'base-l', name: 'Corner Hall', footprint: denseL }],
    }
    const overlay: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        // Equal-area squares inside the L: corner-sq center (3,3) is closer to (5,5) than tip-sq center (11,3).
        {
          id: 'corner-sq',
          footprint: [
            [1, 1],
            [5, 1],
            [5, 5],
            [1, 5],
          ],
        },
        {
          id: 'tip-sq',
          footprint: [
            [9, 1],
            [13, 1],
            [13, 5],
            [9, 5],
          ],
        },
      ],
    }

    const merged = mergeGeoScenes(base, overlay)
    expect(merged.buildings.find((b) => b.id === 'corner-sq')?.name).toBe('Corner Hall')
    expect(merged.buildings.find((b) => b.id === 'tip-sq')?.name).toBeUndefined()

    // Tiny <= 4 m² noise shed inside an overlay block alongside 1 real house must not trigger a footprint-split.
    const splitNoiseBase: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        {
          id: 'real-house',
          footprint: [
            [0, 0],
            [10, 0],
            [10, 10],
            [0, 10],
          ],
        },
        {
          id: 'tiny-shed',
          footprint: [
            [12, 2],
            [13.5, 2],
            [13.5, 3.5],
            [12, 3.5],
          ],
        },
      ],
    }
    const splitNoiseOv: GeoScene = {
      origin: ORIGIN,
      open: [],
      ways: [],
      buildings: [
        {
          id: 'big-block',
          footprint: [
            [0, 0],
            [16, 0],
            [16, 10],
            [0, 10],
          ],
        },
      ],
    }
    expect(diffGeoScenes(splitNoiseBase, splitNoiseOv).filter((c) => c.kind === 'footprint-split')).toEqual([])
  })
})

describe('across the date line', () => {
  const EAST = { lon: 179.9995, lat: -16.8 }
  const WEST = { lon: -179.9995, lat: -16.8 }
  const box = bboxFromCenter([EAST.lon, EAST.lat], 400)

  test('longitudes go the short way round', () => {
    const [step] = wgs84ToLocal([180, EAST.lat], EAST)
    expect(step).toBeGreaterThan(50)
    expect(wgs84ToLocal([WEST.lon, WEST.lat], EAST)[0]).toBeCloseTo(2 * step, 2)
    expect(wgs84ToLocal([EAST.lon, EAST.lat], WEST)[0]).toBeCloseTo(-2 * step, 2)
    expect(wgs84ToLocal(localToWgs84([300, 20], EAST), EAST)).toEqual([300, 20])
    expect(bboxCenter([179.998, -17, -179.999, -16])[0]).toBeCloseTo(179.9995, 9)
    expect(bboxCenter([179.999, -17, -179.998, -16])[0]).toBeCloseTo(-179.9995, 9)
    expect(bboxCenter([10, 49, 11, 50])).toEqual([10.5, 49.5])
  })

  test('a request asks for both halves, and any other box for itself', () => {
    const [, south, , north] = box.map((one) => String(Math.round(one * 1e7) / 1e7))
    const query = overpassQuery(box, { roads: true, buildings: false })
    const highways = query.split('\n').filter((line) => line.includes('way["highway"]('))
    expect(highways).toHaveLength(2)
    expect(highways[0]).toMatch(new RegExp(`\\(${south},179\\.99\\d+,${north},180\\);`))
    expect(highways[1]).toMatch(new RegExp(`\\(${south},-180,${north},-179\\.99\\d+\\);`))
    const sql = overtureDuckDbSql(box, { types: ['building'] })
    expect(sql).toMatch(
      /WHERE \(bbox\.xmin <= 180 AND bbox\.xmax >= 179\.99\d+ OR bbox\.xmin <= -179\.99\d+ AND bbox\.xmax >= -180\)\n/,
    )
    const commands = overtureCliCommands(box, { types: ['building', 'place'] })
    expect(Object.keys(commands)).toEqual(['building', 'building-2', 'place', 'place-2'])
    expect(commands['building-2']).toContain('--bbox=-180,')
    expect(commands['building-2']).toContain('-o building-2.geojson')

    // The same box with its edges written the other way, and one wholly beyond the line.
    const query2 = overpassQuery([box[0], box[1], box[2] - 360, box[3]], { roads: true, buildings: false })
    expect(query2).toBe(query)
    expect(overpassQuery([180.001, 1, 180.002, 2])).toBe(overpassQuery([-179.999, 1, -179.998, 2]))
    expect(Object.keys(overtureCliCommands([10, 49, 11, 50], { types: ['building'] }))).toEqual(['building'])
  })

  test('houses on both sides stand beside each other, wherever the origin comes from', () => {
    const ring = (lon: number) => {
      const [w, e] = [lon - 0.00005, lon + 0.00005]
      const [s, n] = [EAST.lat - 0.00005, EAST.lat + 0.00005]
      return [[w, s], [e, s], [e, n], [w, n], [w, s]] as [number, number][] // prettier-ignore
    }
    const sides = [EAST.lon, WEST.lon]
    const osm = {
      elements: sides.map((lon, i) => ({
        type: 'way' as const,
        id: i + 1,
        tags: { building: 'house' },
        geometry: ring(lon).map(([x, y]) => ({ lon: x, lat: y })),
      })),
    }
    const overture = sides.map((lon, i) => ({
      type: 'Feature' as const,
      id: `b${i}`,
      geometry: { type: 'Polygon' as const, coordinates: [ring(lon)] },
      properties: { theme: 'buildings', type: 'building', height: 6 },
    }))
    for (const options of [{}, { bbox: box }, { origin: EAST }, { origin: WEST }])
      for (const { buildings, origin } of [parseOverpass(osm, options), parseOverture(overture, options)]) {
        expect(Math.abs(origin.lon)).toBeGreaterThan(179.9)
        expect(Math.abs(origin.lon)).toBeLessThanOrEqual(180)
        const [a, b] = buildings.map(({ footprint }) => footprint.reduce((sum, [x]) => sum + x / footprint.length, 0))
        expect(b! - a!).toBeCloseTo(106.6, 0)
      }
  })
})
