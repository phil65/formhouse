import { expect, test } from 'bun:test'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineLayer } from '../src/view/lines'
import { FOV } from '../src/build/poses'
import { testHouse } from './house'
import * as THREE from 'three'

test('signs keep their size on a page that has no height yet', () => {
  const layer = new LineLayer(() => new THREE.Vector2(400, 300))
  const camera = new THREE.PerspectiveCamera(FOV)
  layer.face(camera, 400)
  const { size } = layer
  layer.face(camera, 0)
  expect(layer.size).toBe(size)
})

test('a line that nobody has drawn yet is hit where it is, and only there', () => {
  const size = new THREE.Vector2(800, 400)
  const layer = new LineLayer(() => size)
  const path = [[0, 0, 1], [2, 0, 1]] // prettier-ignore
  const line = { id: 'l', type: 'power', floor: 'ground', path, state: 'planned' }
  const house = { ...testHouse('en'), objects: [], lines: [line] } as unknown as Parameters<LineLayer['show']>[0]
  const camera = new THREE.PerspectiveCamera(FOV, size.x / size.y)
  camera.position.set(1, 6, 0)
  camera.lookAt(1, 1, 0)
  camera.updateMatrixWorld()
  const at = (x: number, z: number) => {
    const ray = new THREE.Raycaster()
    const spot = new THREE.Vector3(x, 1, z).project(camera)
    ray.setFromCamera(new THREE.Vector2(spot.x, spot.y), camera)
    // Every pick makes them anew.
    layer.show(house, 'ground', null, new Set())
    return layer.hit(ray)?.id
  }
  expect([at(0.5, 0), at(1.5, 0.02), at(1, 0.5), at(2.5, 0)]).toEqual(['l', 'l', undefined, undefined])
})

test('nothing of the cables is left on the card when they are disposed of', () => {
  const layer = new LineLayer(() => new THREE.Vector2(400, 300))
  const line = {
    id: 'l',
    type: 'power',
    floor: 'ground',
    path: [
      [0, 0, 1],
      [2, 0, 1],
    ],
    state: 'planned',
  } as const
  const house = { ...testHouse('en'), objects: [], lines: [line] } as unknown as Parameters<LineLayer['show']>[0]
  layer.show(house, 'ground', null, new Set())
  layer.draft([[0, 0, 0]])
  const gone = new Set<unknown>()
  const parts: unknown[] = []
  layer.traverse((node) => {
    if (!(node instanceof Line2)) return
    for (const part of [node.geometry, node.material] as THREE.EventDispatcher<{ dispose: object }>[]) {
      parts.push(part)
      part.addEventListener('dispose', () => gone.add(part))
    }
  })
  expect(parts).toHaveLength(8)
  layer.dispose()
  expect(gone.size).toBe(8)
})
