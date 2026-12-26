import { expect, test } from 'bun:test'
import { placementWarnings, slide } from '../src/house/place'
import type { House, HouseObject, P2 } from '../src/house/schema'
import { step } from '../src/house/walk'
import { testHouse } from './house'

const street = (house: House): House => ({
  ...house,
  scene: {
    ...house.scene,
    plot: [-8, -8, 18, 16],
    zones: [
      ...house.scene.zones,
      {
        id: 'street',
        name: 'Street',
        surface: 'concrete',
        outline: [
          [-16, -20],
          [28, -20],
          [28, -14],
          [-16, -14],
        ],
      },
    ],
  },
})
const car: HouseObject = { id: 'car-9', type: 'car', position: [0, -6], rotation: 90 }

test('a street that was drawn beyond the plot belongs to it: one pushes a car there, and walks there', () => {
  const house = street(testHouse('en'))
  const on = { ...house, objects: [...house.objects, car] }
  const there: P2 = [10, -17]
  expect(slide(on, car, there)?.position).toEqual(there)
  // Beyond everything it stops at the edge.
  expect(slide(on, car, [10, -60])!.position[1]).toBeWithin(-20, -18)
  const placed = { ...on, objects: [...house.objects, { ...car, position: there }] }
  expect(placementWarnings(placed, [car.id]).join()).not.toContain("beyond the garden's edge")
  const walker = step(house, { position: [10, -10], floor: undefined, height: 0 }, [0, -0.5])
  expect(walker.position[1]).toBeCloseTo(-10.5, 2)
})

test('what stands beyond everything can still be moved and does not jump', () => {
  const house = street(testHouse('en'))
  const far: HouseObject = { ...car, position: [40, 0] }
  const { position } = slide({ ...house, objects: [far] }, far, [39.5, 0.5])!
  expect(position).toEqual([39.5, 0.5])
})
