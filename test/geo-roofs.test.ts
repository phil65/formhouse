import { describe, expect, test } from 'bun:test'
import {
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
})
