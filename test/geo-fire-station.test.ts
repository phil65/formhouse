import { expect, test } from 'bun:test'
import { fireStation } from '../src/geo/fronts/fire-station.js'
import { buildGeoHouse, type GeoBuilding, type GeoWay } from '../src/geo/index.js'
import { checkHouse } from '../src/index.js'

function station(length: number, fields: Partial<GeoBuilding> = {}, ways: GeoWay[] = []) {
  const building: GeoBuilding = {
    id: 'station',
    use: 'fire_station',
    name: 'Löschgruppe Holweide',
    footprint: [
      [0, 0],
      [length, 0],
      [length, 12],
      [0, 12],
    ],
    ...fields,
  }
  return buildGeoHouse(building, { ways, options: {}, index: 0, allFootprints: [building.footprint] })!.house
}

test('a volunteer station fits two engines and a door on ten metres', () => {
  const house = station(10)
  expect(checkHouse(house)).toEqual([])
  expect(house.floors.map((floor) => floor.height)).toEqual([4.8])
  const openings = house.floors[0]!.walls[0]!.openings
  expect(openings.map((opening) => opening.type)).toEqual(['garage', 'garage', 'glassdoor'])
  expect(openings[0]!.width).toBeGreaterThanOrEqual(3.6)
  expect(openings[0]!.height).toBe(4)
  expect(
    house.objects.flatMap((object) => object.parts!.filter((part) => part.shape === 'text').map((part) => part.text)),
  ).toEqual([house.name])
  expect(station(10)).toEqual(house)
})

test('only the hall needs extra height and mapped heights take precedence', () => {
  const house = station(16, { floors: 2 })
  expect(house.floors.map((floor) => floor.height)).toEqual([4.8, 3])
  expect(house.floors[1]!.walls.flatMap((wall) => wall.openings).every((opening) => opening.type === 'window')).toBe(
    true,
  )
  expect(checkHouse(house)).toEqual([])
  const measured = station(16, { floors: 2, height: 10, eaves: 8 })
  expect(measured.floors.map((floor) => floor.height)).toEqual([3.8, 3.8])
})

test('the gates can face a street across a forecourt, even with a closer side road', () => {
  const house = station(43, {}, [
    {
      name: 'Main',
      line: [
        [-5, -35],
        [50, -35],
      ],
    },
    {
      name: 'Side',
      line: [
        [55, -10],
        [55, 30],
      ],
    },
  ])
  expect(house.floors[0]!.walls[0]!.openings.filter((opening) => opening.type === 'garage')).toHaveLength(10)
  expect(checkHouse(house)).toEqual([])
})

test('gates, steps, canopy and lettering fit their stretch', () => {
  for (const length of [1.8, 4.2, 5.79, 5.8, 6, 9.91, 10, 23.28, 43, 110]) {
    for (const height of [2.2, 2.45, 3, 4.8, 5.5]) {
      const { openings, parts } = fireStation.make({
        id: 'wall',
        length,
        height,
        storey: 0,
        isFront: true,
        isStreet: true,
        name: 'Station',
        seed: 0,
      })
      let end = 0
      for (const opening of openings) {
        expect(opening.at - opening.width / 2).toBeGreaterThan(end)
        end = opening.at + opening.width / 2
        expect(end).toBeLessThan(length)
        expect(opening.height + opening.sill).toBeLessThan(height)
      }
      for (const part of parts ?? []) {
        expect(Math.abs(part.at![0]) + part.size![0] / 2).toBeLessThanOrEqual(length / 2)
        expect(part.at![2] + part.size![2]).toBeLessThanOrEqual(height)
      }
    }
  }
})
