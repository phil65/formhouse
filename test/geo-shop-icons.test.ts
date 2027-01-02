import { expect, test } from 'bun:test'
import type { Stretch } from '../src/geo/fronts/front.js'
import { shopIcons } from '../src/geo/fronts/shop-icons.js'
import { shop } from '../src/geo/fronts/shop.js'
import { sign } from '../src/geo/fronts/sign.js'
import { buildGeoHouse, type GeoBuilding } from '../src/geo/index.js'
import { partBoxes } from '../src/house/catalog.js'
import { PLINTH } from '../src/house/schema.js'
import { checkHouse } from '../src/index.js'

const stretch: Stretch = { id: 'one', length: 5, height: 3, seed: 0.3, storey: 0, isFront: true, isStreet: true }
const paint = '#23534e'

function build(fields: Partial<GeoBuilding>) {
  const building: GeoBuilding = {
    id: 'corner',
    footprint: [
      [0, 0],
      [24, 0],
      [24, 12],
      [0, 12],
    ],
    frontAngle: 0,
    floors: 2,
    ...fields,
  }
  const { house } = buildGeoHouse(building, {
    index: 0,
    options: {},
    allFootprints: [building.footprint],
    ways: [
      {
        name: 'South',
        is: 'street',
        line: [
          [-10, -6],
          [35, -6],
        ],
      },
      {
        name: 'East',
        is: 'street',
        line: [
          [30, -5],
          [30, 20],
        ],
      },
    ],
  })!
  expect(checkHouse(house)).toEqual([])
  return house
}

test('two shops beside the house door and another around the corner keep separate signs', () => {
  const house = build({
    use: 'apartments',
    tenants: [
      { kind: 'bakery', at: [2, 1] },
      { kind: 'hairdresser', at: [7, 1] },
      { kind: 'optician', at: [23, 6] },
    ],
  })
  const signs = house.objects.map((object) => object.parts!.filter((p) => p.shape === 'outline'))
  expect(signs.map((s) => s.length)).toEqual([5, 1, 1])
  expect(signs[1]![0]!.holes).toHaveLength(3)
  expect(signs[2]![0]!.holes).toHaveLength(2)
  expect(house.objects.map((o) => o.rotation)).toEqual([0, 0, 90])
  const [first, second] = house.objects.map((object, i) => object.position[0] + signs[i]![0]!.at![0])
  expect(second! - first!).toBeGreaterThan(2)
  const doors = house.floors[0]!.walls.flatMap((w) => w.openings).filter((o) => o.type !== 'window')
  expect(doors.filter((o) => o.type === 'door')).toHaveLength(1)
  expect(doors.filter((o) => o.type === 'glassdoor')).toHaveLength(3)
})

test('the shop can occupy the whole building, including when a point repeats its name', () => {
  const books = { use: 'retail', shop: 'books', name: 'Pages' }
  const house = build(books)
  expect(house.objects).toHaveLength(1)
  expect(house.objects[0]!.parts!.filter((p) => p.shape === 'outline')).toHaveLength(3)
  const tenants = [{ kind: 'books', name: 'Pages', at: [3, 2] as [number, number] }]
  expect(build({ ...books, tenants })).toEqual(house)
  expect(build({ use: 'retail', name: 'Pages', tenants })).toEqual(house)
})

test('the music notes also identify a musical instrument shop', () => {
  const music = sign({ ...stretch, kind: 'music' }, paint)
  expect(music.some((p) => p.shape === 'outline')).toBe(true)
  expect(sign({ ...stretch, kind: 'musical_instrument' }, paint)).toEqual(music)
})

test('pharmacies always have a luminous green cross, including those mapped as an amenity', () => {
  for (const seed of [0.1, 0.5, 0.9]) {
    const parts = sign({ ...stretch, kind: 'pharmacy', seed }, paint)
    expect(parts.map((p) => p.shape)).toEqual(['box', 'outline'])
    expect(parts[1]).toMatchObject({ surface: '#00c251', glow: true })
  }
  expect(build({ use: 'pharmacy' }).objects[0]!.parts!.some((p) => p.glow)).toBe(true)
})

test('unknown trades, kiosks, banks and specialty fronts get no icon', () => {
  for (const kind of ['unknown', 'kiosk', 'bank', 'cafe', 'supermarket', 'constructor']) {
    const house = build({ tenants: [{ kind, at: [4, 1] }] })
    expect(house.objects.flatMap((o) => o.parts!).some((p) => p.shape === 'outline')).toBe(false)
  }
  expect(shop.make({ ...stretch, kind: 'bakery', storey: 1 }).parts).toBeUndefined()
})

test('the board fits the stretch and the relief stands proud on both faces', () => {
  const styles = new Set<string>()
  for (const kind of shopIcons.keys()) {
    for (const height of [2.2, 2.4, 3]) {
      for (const seed of [0.1, 0.2, 0.6, 0.9]) {
        const at = { ...stretch, kind, height, seed, length: 2.4 }
        const parts = sign(at, paint)
        const board = parts[1]!
        const icons = parts.filter((p) => p.shape === 'outline')
        expect(icons.length).toBeGreaterThan(0)
        if (kind !== 'pharmacy') styles.add(board.shape)
        for (const { min, max } of parts.flatMap(partBoxes)) {
          expect(min[0] >= -at.length / 2 && max[0] <= at.length / 2).toBe(true)
          expect(min[1]).toBeGreaterThanOrEqual(-0.9)
          expect(max[2]).toBeLessThanOrEqual(height)
          if (height >= 2.4) expect(min[2] + PLINTH).toBeGreaterThanOrEqual(2.2 - 1e-6)
        }
        if (board.shape === 'outline') continue
        const [box] = partBoxes(board)
        for (const icon of icons) {
          const [relief] = partBoxes(icon)
          expect(relief!.min[0]).toBeLessThan(box!.min[0])
          expect(relief!.max[0]).toBeGreaterThan(box!.max[0])
          expect(icon.surface).not.toBe(board.surface)
        }
      }
    }
  }
  expect(styles).toEqual(new Set(['box', 'cylinder', 'outline']))
})
