import { describe, expect, test } from 'bun:test'
import type { P2 } from '../src/house/schema.js'
import {
  buildGeoScenery,
  diffGeoScenes,
  type GeoBuilding,
  type GeoScene,
  guessRoofs,
  guessStoreys,
  importSingleHouse,
  mergeGeoScenes,
} from '../src/geo/index.js'

function house(x: number, more: Partial<GeoBuilding> = {}, y = 5, width = 10): GeoBuilding {
  return {
    id: `house-${x}-${y}`,
    footprint: [
      [x, y],
      [x + width, y],
      [x + width, y + 8],
      [x, y + 8],
    ],
    ...more,
  }
}

function sceneOf(...buildings: GeoBuilding[]): GeoScene {
  return {
    origin: { lon: 7, lat: 51, elevation: 0 },
    buildings,
    ways: [
      {
        name: 'Main',
        line: [
          [-100, 0],
          [100, 0],
        ],
      },
    ],
    open: [],
  }
}

const row = [2, 2, 2, 2, 20].map((floors, i) => house(-50 + i * 10, { floors }))

describe('what the street houses say', () => {
  test('one tower leaves the row low and each guess is marked', () => {
    const scene = sceneOf(...row, house(0), house(10), house(20, {}, -14))
    const original = structuredClone(scene)
    const result = guessStoreys(scene)
    expect(scene).toEqual(original)
    expect(result.buildings.slice(0, 5)).toEqual(row)
    for (const b of result.buildings.slice(5)) expect(b).toMatchObject({ floors: 2, floorsGuessed: true })
    expect(guessStoreys(result)).toEqual(result)
    const chosen = guessStoreys(scene, 4)
    expect(chosen.buildings.map((b) => b.floors)).toEqual([2, 2, 2, 2, 20, 4, 4, 4])
    expect(guessStoreys(chosen)).toEqual(chosen)
    expect(importSingleHouse(chosen, 5)!.house.floors).toHaveLength(4)
  })

  test('four, a guess and a house behind them are too little to go on', () => {
    const scene = sceneOf(
      ...row.slice(0, 4),
      house(0, { floors: 6, floorsGuessed: true }),
      house(-50, { floors: 4 }, 14),
      house(10),
    )
    expect(guessStoreys(scene)).toEqual(scene)
    expect(importSingleHouse(scene, 6)!.house.floors).toHaveLength(2)
  })

  test('count eaves, total heights and roof measurements, even on a map without roads', () => {
    const measured = [
      house(-50, { eaves: 12 }),
      house(-40, { height: 16 }),
      house(-30, { roof: { type: 'gable', eaves: 12 } }),
      house(-20, { roof: { type: 'gable', top: 16 } }),
      house(-10, { height: 12, roof: { type: 'flat' } }),
    ]
    const scene = { ...sceneOf(...measured, house(0)), ways: [] }
    expect(guessStoreys(scene).buildings.at(-1)).toMatchObject({ floors: 4, floorsGuessed: true })
    expect(guessStoreys(scene, 1).buildings.slice(0, 5)).toEqual(measured)
  })

  test('buildings of their own kind neither lend nor borrow a count', () => {
    const kinds: Partial<GeoBuilding>[] = [
      ...[
        'supermarket',
        'fire_station',
        'fuel_shop',
        'cathedral',
        'place_of_worship',
        'garage',
        'shed',
        'roof',
        'carport',
        'fuel',
        'toilets',
        'houseboat',
        'greenhouse',
        'train_station',
        'warehouse',
      ].map((use) => ({ use })),
      { shop: 'supermarket' },
      { parts: [{ footprint: house(0).footprint, height: 75 }] },
    ]
    const plain = sceneOf(...kinds.map((kind, i) => house(10 * i - 80, kind)))
    expect(guessStoreys(plain, 5)).toEqual(plain)
    const withCounts = sceneOf(...plain.buildings.map((b) => ({ ...b, floors: 1 })), house(50))
    expect(guessStoreys(withCounts)).toEqual(withCounts)
  })
})

describe('street and courtyard', () => {
  test('a kiosk at the street stays low, a pub and a mixed house follow the row', () => {
    const kiosk = {
      ...house(60, { use: 'retail', shop: 'kiosk' }),
      footprint: [
        [60, 5],
        [64, 5],
        [64, 8],
        [60, 8],
      ] as P2[],
    }
    const others = [house(70, { use: 'pub' }), house(80, { use: 'retail;apartments' })]
    const scene = sceneOf(...[0, 1, 2, 3, 4].map((i) => house(i * 10, { floors: 5 })), kiosk, ...others)
    expect(
      guessStoreys(scene)
        .buildings.slice(5)
        .map((b) => b.floors),
    ).toEqual([1, 5, 5])
  })

  test('a narrow gateway in the row is as high as the row', () => {
    const scene = sceneOf(...[0, 1, 2, 3, 4].map((i) => house(i * 10, { floors: 5 })), house(50, {}, 5, 2), house(52))
    expect(guessStoreys(scene).buildings.slice(5)).toMatchObject([{ floors: 5 }, { floors: 5 }])
  })

  test('a wall hides a yard building even within 20 m, an address suggests a house across a square', () => {
    const scene = sceneOf(
      house(0),
      house(10),
      house(0, {}, 14, 5),
      house(10, {}, 14),
      house(20, {}, 30),
      house(30, { name: 'Main 3', signName: false }, 30),
    )
    scene.ways.push({
      name: 'Path',
      is: 'footpath',
      line: [
        [0, 25],
        [50, 25],
      ],
    })
    expect(guessStoreys(scene, 5).buildings.map((b) => b.floors)).toEqual([5, 5, 1, 2, 2, 5])
    expect(guessStoreys(scene, 1).buildings.every((b) => b.floors === 1)).toBe(true)
  })

  test('a guessed single storey gets a flat roof in both imports', () => {
    const scene = sceneOf(house(0), house(0, {}, 14, 5))
    const options = { usualStoreys: 4 }
    const { houses } = buildGeoScenery(scene, options)
    for (const pair of [houses, scene.buildings.map((b) => importSingleHouse(scene, b.id, options)!)]) {
      expect(pair.map((h) => h.house.floors.length)).toEqual([4, 1])
      expect(pair.map((h) => h.house.roofs[0]!.type)).toEqual(['gable', 'flat'])
    }
  })

  test('guessed flat roofs cannot make flat usual or replace a named gable', () => {
    const yards = Array.from({ length: 8 }, (_, i) => house(5 * i, {}, 30, 5))
    const scene = sceneOf(house(0), ...yards, house(40, { roof: { type: 'gable' } }, 30, 5))
    const result = guessRoofs(guessStoreys(scene, 4))
    expect(result.buildings[1]!.roof).toEqual({ type: 'flat', guessed: true })
    expect(result.buildings.at(-1)!.roof).toEqual({ type: 'gable' })
    expect(guessRoofs(result).buildings[0]!.roof).toBeUndefined()
  })
})

describe('a second source', () => {
  const guess = guessStoreys(sceneOf(house(0)), 6)

  test('even a preferred guess yields to source data without a height conflict', () => {
    for (const info of [
      { floors: 1 },
      { height: 4 },
      { eaves: 3 },
      { roof: { type: 'flat', top: 3 } },
      { parts: [{ footprint: house(0).footprint, floors: 1 }] },
    ] satisfies Partial<GeoBuilding>[]) {
      const known = sceneOf(house(0, info))
      expect(diffGeoScenes(guess, known)).toEqual([])
      for (const preferGeometry of ['base', 'overlay'] as const) {
        const [merged] = mergeGeoScenes(guess, known, { preferGeometry }).buildings
        expect(merged!.floors).toBe(known.buildings[0]!.floors)
        expect(merged!.floorsGuessed).toBeUndefined()
        expect(merged).toMatchObject(info)
      }
    }
  })

  test('a named roof does not bring its guessed storeys over measured eaves', () => {
    const named = guessStoreys(sceneOf(house(0, { roof: { type: 'gable' } })), 5)
    const measured = sceneOf(house(0, { roof: { type: 'flat', guessed: true, eaves: 6 } }))
    const [merged] = mergeGeoScenes(named, measured).buildings
    expect(merged!.roof).toMatchObject({ type: 'gable', eaves: 6 })
    expect(merged!.floors).toBeUndefined()
    expect(merged!.floorsGuessed).toBeUndefined()
  })

  test('a guess stays marked across a merge and yields to a special front', () => {
    const blank = sceneOf(house(0))
    expect(mergeGeoScenes(guess, blank).buildings[0]).toMatchObject({ floors: 6, floorsGuessed: true })
    expect(mergeGeoScenes(guess, sceneOf(house(0, { use: 'supermarket' }))).buildings[0]!.floors).toBeUndefined()
  })
})
