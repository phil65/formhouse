import { expect, test } from 'bun:test'
import { localToWgs84, overpassQuery, parseOverpass } from '../src/geo/index.js'
import type { P2 } from '../src/house/schema.js'

const origin = { lon: 6.96, lat: 50.94, elevation: 0 }
const footprint: P2[] = [
  [0, 0],
  [16, 0],
  [16, 10],
  [0, 10],
]
const ring = [...footprint, footprint[0]!].map((point) => localToWgs84(point, origin))
const geometry = ring.map(([lon, lat]) => ({ lon, lat }))

test('lodgings are read on buildings and as ground-floor points without shifting the map', () => {
  const box = [6.9, 50.9, 7, 51] as const
  expect(overpassQuery([...box])).toContain('node["tourism"~"^(hotel|hostel|guest_house)$"]')
  expect(overpassQuery([...box], { buildings: false })).not.toContain('node["tourism"')
  for (const tourism of ['hotel', 'hostel', 'guest_house', 'museum']) {
    const way = { type: 'way' as const, id: 1, geometry, tags: { building: 'yes', tourism } }
    const [lon, lat] = localToWgs84([3, 2], origin)
    const point = { type: 'node' as const, id: 2, lon, lat, tags: { tourism, name: 'South' } }
    const upper = { ...point, id: 3, tags: { tourism, level: '1' } }
    const scene = parseOverpass({ elements: [way, point, upper] }, { origin })
    const house = scene.buildings[0]!
    if (tourism === 'museum') {
      expect(house.use).toBeUndefined()
      expect(house.tenants).toBeUndefined()
    } else {
      expect(house.use).toBe(tourism)
      expect(house.tenants).toEqual([{ kind: tourism, name: 'South', at: [3, 2] }])
      expect(parseOverpass({ elements: [way, point] }).origin).toEqual(parseOverpass({ elements: [way] }).origin)
    }
  }
})
