import { expect, test } from 'bun:test'
import { buildGeoHouse, type GeoBuilding, type GeoScene, guessRoofs, mergeGeoScenes } from '../src/geo/index.js'
import { fuelStations } from '../src/geo/fuel.js'
import type { P2 } from '../src/house/schema.js'

const box = (x: number, y: number, w: number, d: number): P2[] => [
  [x, y],
  [x + w, y],
  [x + w, y + d],
  [x, y + d],
]
const scene = (...buildings: GeoBuilding[]): GeoScene => ({
  origin: { lon: 6.9, lat: 50.9, elevation: 0 },
  buildings,
  ways: [],
  open: [],
})
const build = (building: GeoBuilding) =>
  buildGeoHouse(building, { index: 0, allFootprints: [building.footprint], ways: [], options: {} })!.house
const site = { outline: box(-5, -5, 60, 40), name: 'Aral' }

test('the shop beside the pumps keeps its use and the roof that goes with it', () => {
  const roof: GeoBuilding = { id: 'roof', use: 'roof', footprint: box(0, 0, 20, 10) }
  const shop: GeoBuilding = { id: 'shop', use: 'retail', name: 'Aral Shop', footprint: box(25, 0, 20, 14) }
  const alone = guessRoofs(scene(structuredClone(shop))).buildings[0]!.roof
  fuelStations([roof, shop], [site])
  expect(roof.use).toBe('fuel')
  expect(shop).toMatchObject({ use: 'retail', shop: 'fuel_shop' })
  expect(guessRoofs(scene(shop)).buildings[0]!.roof).toEqual(alone!)
  expect(build(shop).floors).toHaveLength(1)
  const market: GeoBuilding = { ...shop, use: 'supermarket', shop: 'supermarket' }
  fuelStations([roof, market], [site])
  expect(market.shop).toBe('supermarket')
})

test('a roof mapped in parts is built from them', () => {
  const footprint = box(0, 0, 40, 30)
  const parts = [
    { footprint: box(0, 0, 20, 30), height: 20 },
    { footprint: box(20, 0, 20, 30), height: 12 },
  ]
  const house = build({ id: 'hall', use: 'roof', height: 20, footprint, parts })
  expect(house.objects.some((one) => one.id === 'canopy')).toBe(false)
})

test('a roof on posts stays one when another source knows it as a building', () => {
  const footprint = box(0, 0, 20, 10)
  const open = scene({ id: 'osm', use: 'roof', footprint })
  const measured = scene({ id: 'lod2', use: 'industrial', height: 5, footprint })
  for (const merged of [mergeGeoScenes(open, measured), mergeGeoScenes(measured, open)]) {
    expect(merged.buildings).toHaveLength(1)
    expect(merged.buildings[0]!.use).toBe('roof')
    expect(build(merged.buildings[0]!).floors[0]!.walls).toEqual([])
  }
})
