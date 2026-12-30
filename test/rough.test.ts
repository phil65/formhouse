import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildObject, MaterialLibrary, weightOf } from '../src/build/index.js'
import { partGeometry } from '../src/build/shapes.js'
import { blankHouse } from '../src/house/blank.js'
import type { HouseObject, Part } from '../src/index.js'

const ROUGH = 0.0025
const PARTS: Record<string, Part> = {
  ball: { shape: 'sphere', size: [0.1, 0.1, 0.1] },
  leaf: { shape: 'sphere', size: [0.064, 0.05, 0.23] },
  pail: { shape: 'cylinder', size: [0.17, 0.17, 0.31], top: 1.36 },
  cone: { shape: 'cone', size: [0.2, 0.2, 0.3] },
  jug: { shape: 'turned', profile: [[0.1, 0], [0.2, 0.1], [0.08, 0.3]] }, // prettier-ignore
  stem: { shape: 'tube', thick: 0.012, path: [[0, 0, 0], [0.05, 0, 0.3]] }, // prettier-ignore
  arch: { shape: 'tube', thick: 0.05, path: [[0, 0, 0], [0.2, 0, 0.3], [0.5, 0, 0.3], [0.7, 0, 0]] }, // prettier-ignore
  hoop: { shape: 'tube', thick: 0.03, closed: true, path: [[0, 0, 0], [0.4, 0, 0], [0.4, 0.4, 0], [0, 0.4, 0]] }, // prettier-ignore
  body: { shape: 'body', sections: [[0, 0.1, 0.1], [0.2, 0.3, 0.2], [0.4, 0.1, 0.1]] }, // prettier-ignore
  slab: { shape: 'box', size: [0.4, 0.3, 0.04], round: 0.005 },
  board: { shape: 'outline', thick: 0.03, outline: [[0, 0], [0.4, 0], [0.4, 0.2], [0.2, 0.3], [0, 0.2]] }, // prettier-ignore
  heart: { shape: 'outline', smooth: true, thick: 0.03, outline: [[0, 0], [0.2, 0.2], [0.1, 0.35], [0, 0.3], [-0.1, 0.35], [-0.2, 0.2]] }, // prettier-ignore
}

const cornersOf = (geometry: THREE.BufferGeometry): THREE.Vector3[] => {
  const { position } = (geometry.index ? geometry.toNonIndexed() : geometry).attributes
  return Array.from({ length: position!.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position!, i))
}

for (const [name, part] of Object.entries(PARTS))
  test(`a rough ${name} is nearly where the exact one is, with fewer triangles`, () => {
    const [exact, rough] = [cornersOf(partGeometry(part)), cornersOf(partGeometry(part, ROUGH))]
    expect(rough.length).toBeGreaterThan(0)
    expect(rough.length).toBeLessThan(0.8 * exact.length)
    const near = new THREE.Vector3()
    const faces = Array.from({ length: rough.length / 3 }, (_, i) => new THREE.Triangle(rough[i * 3]!, rough[i * 3 + 1]!, rough[i * 3 + 2]!)) // prettier-ignore
    const off = (p: THREE.Vector3) => Math.min(...faces.map((face) => face.closestPointToPoint(p, near).distanceTo(p)))
    // Fewer rings and fewer sides each add their own.
    expect(Math.max(...exact.map(off))).toBeLessThan(2 * ROUGH + 1e-6)
  })

test('a thing by itself stays exact, in a place it is rough', () => {
  const { scene } = blankHouse('Place', { floor: 'Ground floor', room: 'Room' })
  const lib = new MaterialLibrary()
  const flower: HouseObject = { id: 'flower', type: 'custom', position: [0, 0], rotation: 0, parts: [PARTS.ball!] }
  expect(weightOf(buildObject(flower, lib, scene)).triangles).toBe(720)
  expect(weightOf(buildObject(flower, lib, scene, { rough: ROUGH })).triangles).toBeLessThan(150)
  lib.dispose()
})
