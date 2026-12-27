import { expect, test } from 'bun:test'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineLayer } from '../src/view/lines'
import { FOV } from '../src/build/poses'
import { testHouse } from './house'
import * as THREE from 'three'

test('signs keep their size on a page that has no height yet', () => {
  const layer = new LineLayer()
  const camera = new THREE.PerspectiveCamera(FOV)
  layer.face(camera, 400)
  const { size } = layer
  layer.face(camera, 0)
  expect(layer.size).toBe(size)
})

test('nothing of the cables is left on the card when they are disposed of', () => {
  const layer = new LineLayer()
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
