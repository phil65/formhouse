import { expect, test } from 'bun:test'
import { shopFront } from '../src/geo/facade.js'
import type { Stretch } from '../src/geo/fronts/front.js'
import { buildGeoHouse, type GeoBuilding } from '../src/geo/index.js'
import { partBoxes } from '../src/house/catalog.js'
import { checkHouse } from '../src/index.js'

const kinds = ['restaurant', 'cafe', 'pub', 'bar', 'fast_food']
const stretch: Stretch = {
  id: 'street',
  name: 'The little house on the corner',
  length: 6,
  height: 3,
  seed: 0.3,
  storey: 0,
  isStreet: true,
  isFront: true,
}

for (const kind of kinds) {
  test(`${kind} keeps the entrance clear on either end of a narrow or wide stretch`, () => {
    const front = shopFront(kind)!
    for (const length of [2.4, 2.407, 3.995, 4, 4.443, 7.5, 20]) {
      for (const height of [2.2, 3]) {
        for (const seed of [0.2, 0.7]) {
          const at = { ...stretch, length, height, seed }
          const { openings, parts } = front.make(at)
          expect(openings.filter((opening) => opening.type === 'glassdoor')).toHaveLength(1)
          expect(openings.some((opening) => opening.type === 'window')).toBe(true)
          const door = openings.find((opening) => opening.type === 'glassdoor')!
          const center = door.at - length / 2
          let edge = 0
          for (const opening of openings.toSorted((a, b) => a.at - b.at)) {
            expect(opening.at - opening.width / 2).toBeGreaterThan(edge)
            edge = opening.at + opening.width / 2
          }
          expect(edge).toBeLessThan(length)
          for (const { min, max } of parts!.flatMap(partBoxes)) {
            expect(min[0] >= -length / 2 && max[0] <= length / 2).toBe(true)
            expect(min[1] >= -1 && max[2] <= height).toBe(true)
            if (max[2] > 0 && min[2] < door.height) {
              expect(max[0] <= center - door.width / 2 || min[0] >= center + door.width / 2).toBe(true)
            }
          }
        }
      }
    }
  })
}

test('each kind has its own details, with repeatable variations and only the mapped name', () => {
  const fronts = kinds.map((kind) => shopFront(kind)!)
  for (const front of fronts) {
    const result = front.make(stretch)
    expect(front.make(stretch)).toEqual(result)
    expect(front.make({ ...stretch, seed: 0.8 })).not.toEqual(result)
    expect(front.make({ ...stretch, name: undefined }).parts!.some((p) => p.shape === 'text')).toBe(false)
    expect(new Set(result.parts!.filter((p) => p.shape === 'text').map((p) => p.text))).toEqual(new Set([stretch.name]))
  }
  const parts = (kind: string) => shopFront(kind)!.make(stretch).parts!
  expect(parts('cafe').filter((p) => p.piece === 'chair')).toHaveLength(2)
  expect(parts('restaurant').some((p) => p.piece === 'bush')).toBe(true)
  expect(parts('pub').filter((p) => p.shape === 'text' && p.rotate)).toHaveLength(2)
  expect(parts('bar').some((p) => p.shape === 'text' && p.glow)).toBe(true)
  expect(parts('fast_food').some((p) => p.surface === 'metal')).toBe(true)
})

function build(use: string, tenants?: GeoBuilding['tenants']) {
  const footprint: GeoBuilding['footprint'] = [
    [0, 0],
    [10, 0],
    [10, 8],
    [0, 8],
  ]
  return buildGeoHouse(
    { id: 'corner', footprint, name: 'Juniper', use, floors: 3, tenants },
    {
      ways: [
        {
          name: 'South',
          is: 'street',
          line: [
            [-2, -5],
            [12, -5],
          ],
        },
      ],
      index: 0,
      options: {},
      allFootprints: [footprint],
    },
  )!.house
}

test('a restaurant occupies the ground floor and can share it with another tenant', () => {
  const house = build('restaurant')
  expect(checkHouse(house)).toEqual([])
  expect(house.floors.slice(1)).toEqual(build('commercial').floors.slice(1))
  expect(house.objects).toHaveLength(1)
  expect(house.objects[0]!.parts!.some((part) => part.piece === 'bush')).toBe(true)
  expect(build('restaurant', [{ kind: 'restaurant', name: 'Juniper', at: [3, 1] }])).toEqual(house)
  for (const kind of kinds) {
    const shared = build('restaurant', [{ kind, name: 'Neighbour', at: [5, 1] }])
    expect(checkHouse(shared)).toEqual([])
    expect(shared.objects.map((object) => object.parts!.find((part) => part.shape === 'text')?.text)).toEqual([
      'Juniper',
      'Neighbour',
    ])
    expect(
      shared.floors[0]!.walls.flatMap((wall) => wall.openings).filter((opening) => opening.type === 'glassdoor'),
    ).toHaveLength(2)
  }
})
