import { expect, test } from 'bun:test'
import { checkHouse } from '../src/index.js'
import { partBoxes } from '../src/house/catalog.js'
import { shopFront } from '../src/geo/facade.js'
import {
  buildGeoHouse,
  localToWgs84,
  overpassQuery,
  parseOverpass,
  parseOverture,
  type GeoBuilding,
} from '../src/geo/index.js'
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

test('Overture reads lodging classes and place categories, keeping only street kiosks outside', () => {
  const scene = parseOverture(
    {
      buildings: [
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { class: 'hotel' } },
      ],
      places: ['hotel', 'hostel', 'guest house', 'kiosk', 'kiosk'].map((primary, i) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: localToWgs84([1 + i * 4, 2], origin) },
        properties: { taxonomy: { primary } },
      })),
    },
    { origin },
  )
  expect(scene.buildings[0]!.use).toBe('hotel')
  expect(scene.buildings[0]!.tenants!.map((t) => t.kind)).toEqual(['hotel', 'hostel', 'guest_house', 'kiosk'])
  expect(scene.pois).toMatchObject([{ kind: 'newsstand', at: [17, 2] }])
})

function build(building: Partial<GeoBuilding>) {
  const house = { id: 'house', footprint, ...building }
  const result = buildGeoHouse(house, {
    index: 0,
    options: {},
    ways: [
      {
        name: 'South',
        line: [
          [-5, -4],
          [20, -4],
        ],
      },
      {
        name: 'East',
        line: [
          [20, -4],
          [20, 15],
        ],
      },
    ],
    allFootprints: [house.footprint],
  })!.house
  expect(checkHouse(result)).toEqual([])
  return result
}

test('a kiosk point is either at a counter or a newsstand in the street', () => {
  const points = [3, 20].map((x, id) => {
    const [lon, lat] = localToWgs84([x, 3], origin)
    return { type: 'node' as const, id, lon, lat, tags: { shop: 'kiosk', name: 'Daily' } }
  })
  const scene = parseOverpass(
    {
      elements: [...points, { type: 'way', id: 2, geometry, tags: { building: 'yes' } }],
    },
    { origin },
  )
  expect(scene.pois?.map((p) => p.id)).toEqual(['node-1'])
  const tenant = scene.buildings[0]!.tenants![0]!
  const hut: P2[] = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ]
  for (const shop of [{ tenants: [tenant] }, { shop: 'kiosk', name: 'Daily' }]) {
    const house = build({ footprint: hut, ...shop })
    expect(house.floors).toHaveLength(1)
    expect(house.roofs[0]!.type).toBe('flat')
    expect(house.objects).toHaveLength(1)
    expect(house.objects[0]!.parts!.some((p) => p.text === 'Daily' && p.glow)).toBe(true)
    expect(house.floors[0]!.walls[0]!.openings.some((o) => o.id.endsWith('-hatch'))).toBe(true)
  }
  expect(build({ footprint: hut, shop: 'kiosk', floors: 2 }).floors).toHaveLength(2)
})

test('hotel windows line up above the entrance and a guest house has a smaller canopy', () => {
  const hotel = build({ use: 'hotel', floors: 3, name: 'Crown' })
  const guest = build({ use: 'guest_house', floors: 3, name: 'Linden' })
  const windows = hotel.floors.slice(1).map((floor) => floor.walls[0]!.openings.map((o) => [o.at, o.width, o.sill]))
  expect(windows[0]).toEqual(windows[1])
  expect(windows[0]!.length).toBeGreaterThan(3)
  expect(hotel.objects.flatMap((o) => o.parts!).filter((p) => p.text === 'Crown' && p.rotate)).toHaveLength(2)
  expect(hotel.objects[0]!.parts![0]!.size![1]).toBeGreaterThan(1)
  expect(guest.objects[0]!.parts![0]!.size![1]).toBeLessThan(1)
  expect(guest.objects).toHaveLength(1)
})

test('a bank on a corner has just one cash machine and windows along both streets', () => {
  const house = build({ use: 'bank', name: 'Union' })
  expect(house.objects.flatMap((o) => o.parts!).filter((p) => p.text === 'Union')).toHaveLength(1)
  expect(house.objects.filter((o) => o.parts!.some((p) => p.glow && p.at![2] < 1.4))).toHaveLength(1)
  for (const wall of house.floors[0]!.walls.slice(0, 2)) {
    expect(wall.openings.some((o) => o.type === 'window' && o.width > 2)).toBe(true)
  }
})

test('tenants on a low floor leave the house door and the upstairs flats in place', () => {
  const flats = { use: 'apartments', floors: 2, eaves: 4.8 }
  const base = build(flats)
  const shared = build({
    ...flats,
    tenants: [
      { kind: 'kiosk', name: 'Daily', at: [2, 1] },
      { kind: 'bank', name: 'Union', at: [6, 1] },
      { kind: 'hostel', name: 'Oak', at: [14, 1] },
    ],
  })
  expect(shared.floors[1]).toEqual(base.floors[1])
  const door = base.floors[0]!.walls[0]!.openings.find((o) => o.type === 'door')!
  expect(shared.floors[0]!.walls[0]!.openings).toContainEqual(door)
  expect(shared.objects.map((o) => o.parts!.find((p) => p.text)?.text)).toEqual(['Daily', 'Union', 'Oak'])
  expect(shared.objects[0]!.parts![0]!.size![0]).toBeLessThan(4)
})

for (const kind of ['hotel', 'hostel', 'guest_house', 'kiosk', 'bank']) {
  test(`${kind} stays inside its stretch and clear of the door`, () => {
    const front = shopFront(kind)!
    for (const length of [2.4, 2.401, 3.8, 4, 6.255, 7.5, 20]) {
      for (const seed of [0.2, 0.7]) {
        for (const height of [2.2, 3]) {
          const at = {
            id: 'front',
            seed,
            length,
            height,
            storey: 0,
            isStreet: true,
            isFront: true,
            name: 'The Green Door',
          }
          const result = front.make(at)
          expect(front.make(at)).toEqual(result)
          const { openings, parts } = result
          const door = openings.find((o) => o.type === 'glassdoor')!
          expect(door).toBeDefined()
          let end = 0
          for (const opening of openings.toSorted((a, b) => a.at - b.at)) {
            expect(opening.at - opening.width / 2).toBeGreaterThan(end)
            end = opening.at + opening.width / 2
          }
          expect(end).toBeLessThan(length)
          const center = door.at - length / 2
          const boxes = parts!.flatMap(partBoxes)
          expect(boxes.every(({ min, max }) => min[0] >= -length / 2 && max[0] <= length / 2 && max[2] <= height)).toBe(
            true,
          )
          expect(
            boxes.every(({ min }) => min[1] >= -1 || (min[2] >= door.height && ['hostel', 'hotel'].includes(kind))),
          ).toBe(true)
          expect(
            boxes.every(
              ({ min, max }) =>
                max[2] <= 0 ||
                min[2] >= door.height ||
                max[0] <= center - door.width / 2 ||
                min[0] >= center + door.width / 2,
            ),
          ).toBe(true)
        }
      }
    }
  })
}

test('a newsagent in a building mapped as a kiosk keeps the hatch', () => {
  const way = { type: 'way' as const, id: 8, geometry, tags: { building: 'kiosk', shop: 'newsagent' } }
  const building = parseOverpass({ elements: [way] }, { origin }).buildings[0]!
  expect(building.shop).toBe('newsagent')
  expect(build(building).floors[0]!.walls[0]!.openings.some((o) => o.id.endsWith('-hatch'))).toBe(true)
})
