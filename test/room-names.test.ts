import { afterEach, expect, test } from 'bun:test'
import * as THREE from 'three'
import type { Floor, House, P2 } from '../src/house/schema'
import { RoomNames } from '../src/view/room-names'
import { testHouse } from './house'

const page = Object.getOwnPropertyDescriptor(globalThis, 'document')
afterEach(() => {
  if (page) Object.defineProperty(globalThis, 'document', page)
  else Reflect.deleteProperty(globalThis, 'document')
})

/** As much of an element as the names need. */
const element = () => ({
  style: {} as Record<string, string>,
  children: [] as unknown[],
  append() {},
  replaceChildren(...all: unknown[]) {
    this.children = all
  },
})

test('the name of a room that goes around a corner stands in it', () => {
  const document = { createElement: element, documentElement: { lang: 'en' } }
  Object.defineProperty(globalThis, 'document', { value: document, configurable: true })
  const house: House = testHouse('en')
  const outline: P2[] = [[0, 0], [8, 0], [8, 2], [2, 2], [2, 8], [0, 8]] // prettier-ignore
  const hall = { ...house.floors[0]!.rooms[0]!, outline }
  const floor: Floor = { ...house.floors[0]!, rooms: [hall] }
  const names = new RoomNames()
  names.show({ ...house, floors: [floor] }, floor)
  // Straight from above, 10 m on 1000 pixels, the middle of the picture over (4, 4)
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100)
  camera.position.set(4, 50, -4)
  camera.up.set(0, 0, -1)
  camera.lookAt(4, 0, -4)
  names.place(camera as unknown as THREE.PerspectiveCamera, 1000, 1000)
  const [label] = names.element.children as unknown as { style: Record<string, string> }[]
  const [x, y] = label!.style.transform!.match(/-?[\d.]+(?=px)/g)!.map(Number)
  expect(x).toBeCloseTo(500, 3)
  expect(y).toBeCloseTo(800, 3)
  expect(label!.style.visibility).toBe('visible')
})

test('RoomNames.place reuses cached room anchors without recomputing polygon geometry', () => {
  const document = { createElement: element, documentElement: { lang: 'en' } }
  Object.defineProperty(globalThis, 'document', { value: document, configurable: true })
  const house: House = testHouse('en')
  const outline: P2[] = [[0, 0], [8, 0], [8, 2], [2, 2], [2, 8], [0, 8]] // prettier-ignore
  let reads = 0
  const hall = {
    ...house.floors[0]!.rooms[0]!,
    get outline() {
      reads++
      return outline
    },
  }
  const floor: Floor = { ...house.floors[0]!, rooms: [hall] }
  const names = new RoomNames()
  names.show({ ...house, floors: [floor] }, floor)
  expect(reads).toBeGreaterThan(0)
  reads = 0
  const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100)
  camera.position.set(4, 50, -4)
  camera.up.set(0, 0, -1)
  camera.lookAt(4, 0, -4)
  for (let i = 0; i < 5; i++) names.place(camera as unknown as THREE.PerspectiveCamera, 1000, 1000)
  expect(reads).toBe(0)
  const [label] = names.element.children as unknown as { style: Record<string, string> }[]
  expect(label!.style.visibility).toBe('visible')
  // Zoomed far out: room is narrower than 60 px and hides.
  names.place(camera as unknown as THREE.PerspectiveCamera, 50, 50)
  expect(label!.style.visibility).toBe('hidden')
})
