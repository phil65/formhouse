import { describe, expect, test } from 'bun:test'
import {
  analyzeRoofSurfaces,
  buildGeoScenery,
  type GeoBuilding,
  type GeoScene,
  guessRoofs,
  importSingleHouse,
  mergeGeoScenes,
  parseOverpass,
} from '../src/geo/index.js'

type Box = [x: number, y: number, width: number, depth: number]

const building = (id: string, more: Partial<GeoBuilding> = {}, [x, y, w, d]: Box = [0, 0, 10, 8]): GeoBuilding => ({
  id,
  footprint: [
    [x, y],
    [x + w, y],
    [x + w, y + d],
    [x, y + d],
  ],
  ...more,
})
const sceneOf = (...buildings: GeoBuilding[]): GeoScene => ({
  origin: { lon: 7, lat: 51, elevation: 0 },
  buildings,
  ways: [],
  open: [],
})
const typesOf = (scene: GeoScene) => scene.buildings.map((b) => b.roof?.type)
const named = (type: 'flat' | 'gable', n: number) =>
  Array.from({ length: n }, (_, i) => building(`${type}-${i}`, { roof: { type } }))

describe('roofs that no source names', () => {
  test('low buildings, garages and wide commercial ones get a flat roof, the others stay open', () => {
    const wide: Box = [0, 0, 30, 16]
    const scene = sceneOf(
      building('low', { height: 3 }),
      building('one-storey', { floors: 1 }),
      building('tall-storey', { floors: 1, height: 9 }),
      building('garage', { use: 'garages' }),
      building('hall', { use: 'industrial' }, wide),
      building('shop', { use: 'retail' }),
      building('house', { height: 9 }),
    )
    expect(typesOf(guessRoofs(scene))).toEqual(['flat', 'flat', undefined, 'flat', 'flat', undefined, undefined])
  })

  test('the named roofs say what is usual, when there are enough of them', () => {
    const open = building('open', { height: 9 })
    expect(typesOf(guessRoofs(sceneOf(open, ...named('flat', 5))))[0]).toBe('flat')
    expect(typesOf(guessRoofs(sceneOf(open, ...named('flat', 4))))[0]).toBeUndefined()
    const hall = building('hall', { use: 'warehouse' }, [0, 0, 30, 16])
    expect(typesOf(guessRoofs(sceneOf(hall, ...named('gable', 5))))[0]).toBeUndefined()
  })

  test('the host knows better, but not better than the source', () => {
    const scene = sceneOf(building('open'), ...named('gable', 1))
    expect(guessRoofs(scene, 'flat').buildings.map((b) => b.roof)).toEqual([
      { type: 'flat', guessed: true },
      { type: 'gable' },
    ])
  })

  test('a guessed flat roof is built, of gravel, in a place and by itself', () => {
    const scene = sceneOf(building('open', { height: 9 }, [-5, -4, 10, 8]))
    const { houses } = buildGeoScenery(scene, { usualRoof: 'flat' })
    for (const house of [houses[0]!.house, importSingleHouse(scene, 'open', { usualRoof: 'flat' })!.house]) {
      expect(house.roofs.map(({ type, surface }) => ({ type, surface }))).toEqual([{ type: 'flat', surface: 'gravel' }])
    }
    expect(buildGeoScenery(scene).houses[0]!.house.roofs[0]!.type).toBe('gable')
  })
})

describe('the height of a roof', () => {
  const built = (b: GeoBuilding, usualRoof?: 'flat') => importSingleHouse(sceneOf(b), b.id, { usualRoof })!.house.roofs
  const ring = (...points: [number, number, number][]) => points

  test('a bay that slopes makes no slope of a flat building', () => {
    const strip = ring([0, 0, 6], [14, 0, 6], [14, 2, 8], [0, 2, 8])
    const rest = ring([0, 2, 6], [14, 2, 6], [14, 12, 6], [0, 12, 6])
    expect(analyzeRoofSurfaces([strip, rest], 0)!.roof.type).toBe('flat')
    // Named a shed by the source it is one, but no higher than measured: 8 m.
    const { roof } = analyzeRoofSurfaces([strip, rest], 0, 'shed')!
    const [shed] = built(building('b', { height: 8, roof }, [0, 0, 14, 12]))
    expect(shed!.type).toBe('shed')
    const run = shed!.fall === 'south' || shed!.fall === 'north' ? 12 : 14
    expect(shed!.eaves + run * Math.tan((shed!.pitch * Math.PI) / 180)).toBeCloseTo(8, 1)
  })

  test('a vault is as high as measured', () => {
    const roof = { type: 'barrel', eaves: 6, top: 8, pitch: 26, ridgeAngle: 0 } as const
    const [vault] = built(building('b', { roof }, [0, 0, 20, 8]))
    // An arc over 8 m, 2 m high, rises with 2 · atan(2 / 4) at its eaves.
    expect(vault!.pitch).toBeCloseTo(53.13, 1)
  })

  test('a roof known to rise is not guessed flat', () => {
    expect(built(building('b', { height: 10, eaves: 7 }), 'flat')[0]!.type).toBe('gable')
    expect(built(building('b', { height: 10, eaves: 10 }), 'flat')[0]).toMatchObject({ type: 'flat', eaves: 10 })
  })

  test('a very wide building without a name for its roof is as high as it is', () => {
    expect(built(building('b', { height: 9 }, [0, 0, 22, 22]))[0]).toMatchObject({
      type: 'flat',
      eaves: 9,
      surface: 'gravel',
    })
  })
})

describe('a roof with a color and no shape', () => {
  const osm = (tags: Record<string, string>) =>
    parseOverpass({
      elements: [
        {
          type: 'way',
          id: 1,
          tags: { building: 'yes', ...tags },
          geometry: [
            { lon: 7, lat: 51 },
            { lon: 7.0002, lat: 51 },
            { lon: 7.0002, lat: 51.0001 },
            { lon: 7, lat: 51.0001 },
            { lon: 7, lat: 51 },
          ],
        },
      ],
    })

  test('is a guess, unless the source says that it slopes', () => {
    expect(osm({ 'roof:colour': 'grey' }).buildings[0]!.roof!.guessed).toBe(true)
    expect(osm({ 'roof:colour': 'grey', 'roof:height': '3' }).buildings[0]!.roof!.guessed).toBeUndefined()
    expect(osm({ 'roof:colour': 'grey', 'roof:shape': 'gabled' }).buildings[0]!.roof!.guessed).toBeUndefined()
  })

  test('gives way to what another source names, keeps its surface, and is no conflict', () => {
    const scene = osm({ 'roof:colour': 'grey' })
    const [b] = scene.buildings
    const measured = { ...scene, buildings: [{ ...b!, id: 'lod2', roof: { type: 'flat' as const, eaves: 9 } }] }
    for (const preferGeometry of ['overlay', 'base'] as const) {
      const merged = mergeGeoScenes(scene, measured, { preferGeometry })
      expect(merged.buildings).toHaveLength(1)
      expect(merged.buildings[0]!.roof).toEqual({ type: 'flat', eaves: 9, surface: b!.roof!.surface })
      expect(merged.warnings ?? []).toEqual([])
    }
  })

  test('takes the shape of another source and keeps its own height', () => {
    const scene = osm({ 'roof:colour': 'grey', height: '15' })
    const other = {
      ...scene,
      buildings: [{ ...scene.buildings[0]!, height: undefined, roof: { type: 'hip' as const } }],
    }
    expect(mergeGeoScenes(scene, other, { preferGeometry: 'base' }).buildings[0]!.roof).toMatchObject({
      type: 'hip',
      top: 15,
    })
  })

  test('on a part gives way to the named roof of the building', () => {
    const roof = { type: 'gable', guessed: true, surface: 'metal' } as const
    const whole = building('b', { parts: [{ footprint: building('p').footprint, roof }] })
    const named = building('b', { roof: { type: 'flat' } })
    const [merged] = mergeGeoScenes(sceneOf(whole), sceneOf(named), { preferGeometry: 'base' }).buildings
    expect(merged!.parts).toEqual([{ footprint: whole.footprint, roofSurface: 'metal' }])
  })
})
