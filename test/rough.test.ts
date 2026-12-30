import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildObject, MaterialLibrary, weightOf } from '../src/build/index.js'
import { partGeometry } from '../src/build/shapes.js'
import { blankHouse } from '../src/house/blank.js'
import type { HouseObject, P2, Part } from '../src/index.js'

const ROUGH = 0.0025
const PARTS: Record<string, Part> = {
  ball: { shape: 'sphere', size: [0.1, 0.1, 0.1] },
  leaf: { shape: 'sphere', size: [0.064, 0.05, 0.23] },
  pail: { shape: 'cylinder', size: [0.17, 0.17, 0.31], top: 1.36 },
  vase: { shape: 'cylinder', size: [0.04, 0.04, 0.2], top: 10 },
  drum: { shape: 'cylinder', size: [0.9, 0.7, 0.4] },
  cone: { shape: 'cone', size: [0.2, 0.2, 0.3] },
  jug: { shape: 'turned', profile: [[0.1, 0], [0.2, 0.1], [0.08, 0.3]] }, // prettier-ignore
  stem: { shape: 'tube', thick: 0.012, path: [[0, 0, 0], [0.05, 0, 0.3]] }, // prettier-ignore
  arch: { shape: 'tube', thick: 0.05, path: [[0, 0, 0], [0.2, 0, 0.3], [0.5, 0, 0.3], [0.7, 0, 0]] }, // prettier-ignore
  hoop: { shape: 'tube', thick: 0.03, closed: true, path: [[0, 0, 0], [0.4, 0, 0], [0.4, 0.4, 0], [0, 0.4, 0]] }, // prettier-ignore
  body: { shape: 'body', sections: [[0, 0.1, 0.1], [0.2, 0.3, 0.2], [0.4, 0.1, 0.1]] }, // prettier-ignore
  bowl: { shape: 'body', sections: [[0, 0.1, 0.1], [0.1, 0.4, 0.4], [0.2, 0.5, 0.45]], hollow: 0.01 }, // prettier-ignore
  slab: { shape: 'box', size: [0.4, 0.3, 0.04], round: 0.003 },
  brick: { shape: 'box', size: [0.4, 0.3, 0.2], round: 0.006 },
  hopper: { shape: 'box', size: [0.1, 0.1, 0.05], round: 0.006, top: 4 },
  block: { shape: 'box', size: [0.4, 0.3, 0.2], round: 0.035 },
  lid: { shape: 'outline', thick: 0.03, round: 0.005, outline: [[0, 0], [0.4, 0], [0.05, 0.1]] }, // prettier-ignore
  globe: { shape: 'sphere', size: [0.6, 0.6, 0.6] },
  hose: { shape: 'tube', thick: 0.08, bend: 0.2, path: [[0, 0, 0], [0.4, 0, 0], [0.4, 0.4, 0.2]] }, // prettier-ignore
  board: { shape: 'outline', thick: 0.03, outline: [[0, 0], [0.4, 0], [0.4, 0.2], [0.2, 0.3], [0, 0.2]] }, // prettier-ignore
  heart: { shape: 'outline', smooth: true, thick: 0.03, outline: [[0, 0], [0.2, 0.2], [0.1, 0.35], [0, 0.3], [-0.1, 0.35], [-0.2, 0.2]] }, // prettier-ignore
}

/** Those that are, or may be, built exactly. */
const ODD = new Set(['vase', 'drum', 'brick', 'hopper', 'block', 'lid', 'globe', 'heart', 'hose', 'hoop'])

type Corners = [THREE.Vector3, THREE.Vector3, THREE.Vector3]
const trianglesOf = (geometry: THREE.BufferGeometry): Corners[] => {
  const { position } = (geometry.index ? geometry.toNonIndexed() : geometry).attributes
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position!, i)
  return Array.from({ length: position!.count / 3 }, (_, i): Corners => [at(3 * i), at(3 * i + 1), at(3 * i + 2)])
}

/** How far corners, edges and middles of these triangles are from those at most. */
function farthest(from: Corners[], to: Corners[]): number {
  const faces = to.map((corners) => new THREE.Triangle(...corners)).filter((face) => face.getArea() > 1e-12)
  const near = new THREE.Vector3()
  const off = (p: THREE.Vector3) => Math.min(...faces.map((face) => face.closestPointToPoint(p, near).distanceTo(p)))
  const spots = from.flatMap(([a, b, c]) => [a, b, a.clone().lerp(b, 0.5), b.clone().lerp(c, 0.5), a.clone().add(b).add(c).divideScalar(3)]) // prettier-ignore
  return Math.max(...spots.map(off))
}
const between = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => {
  const [one, other] = [trianglesOf(a), trianglesOf(b)]
  return Math.max(farthest(one, other), farthest(other, one))
}

for (const [name, part] of Object.entries(PARTS))
  test(`a rough ${name} is as near to the exact one as it says`, () => {
    const [exact, rough] = [partGeometry(part), partGeometry(part, ROUGH)]
    if (!ODD.has(name)) expect(trianglesOf(rough).length).toBeLessThan(0.8 * trianglesOf(exact).length)
    expect(between(exact, rough)).toBeLessThan(ROUGH + 1e-5)
  })

test('and no less when the size of the thing stretches it', () => {
  const { scene } = blankHouse('Place', { floor: 'Ground floor', room: 'Room' })
  const lib = new MaterialLibrary()
  const parts: Part[] = [{ shape: 'cylinder', size: [0.04, 0.04, 0.04] }]
  const post: HouseObject = { id: 'post', type: 'custom', position: [0, 0], rotation: 0, parts, size: [0.4, 0.4, 0.4] }
  const shapeOf = (rough: number) => (buildObject(post, lib, scene, { rough }).children[0] as THREE.Mesh).geometry
  expect(between(shapeOf(0), shapeOf(ROUGH))).toBeLessThan(ROUGH + 1e-5)
  lib.dispose()
})

/** Edges that only one triangle has. */
const openEdges = (geometry: THREE.BufferGeometry): number => {
  const edges = new Map<string, number>()
  const key = (p: THREE.Vector3) => p.toArray().map((n) => Math.round(n * 1e6)).join() // prettier-ignore
  for (const corners of trianglesOf(geometry))
    for (const [i, a] of corners.entries()) {
      const edge = [key(a), key(corners[(i + 1) % 3]!)].sort().join(' ')
      edges.set(edge, (edges.get(edge) ?? 0) + 1)
    }
  return [...edges.values()].filter((count) => count % 2).length
}

test('a thin ring keeps its hole', () => {
  const circle = (radius: number, shift: number): P2[] =>
    Array.from({ length: 24 }, (_, i): P2 => [radius * Math.cos(((i + shift) * Math.PI) / 12), radius * Math.sin(((i + shift) * Math.PI) / 12)]) // prettier-ignore
  const ring: Part = { shape: 'outline', smooth: true, round: 0, thick: 0.02, outline: circle(0.1, 0), holes: [circle(0.099, 0.5)] } // prettier-ignore
  const rough = partGeometry(ring, ROUGH)
  expect(openEdges(rough)).toBe(openEdges(partGeometry(ring)))
  expect(farthest([[0, 1, 2].map(() => new THREE.Vector3()) as Corners], trianglesOf(rough))).toBeGreaterThan(0.09)
})

test('a thin hollow body keeps its rim, and its light falls on the side one sees', () => {
  const pipe: Part = { shape: 'body', sections: [[0, 0.1, 0.1], [0.3, 0.1, 0.1]], hollow: 0.001 } // prettier-ignore
  const against = (geometry: THREE.BufferGeometry) => {
    const { position, normal } = geometry.toNonIndexed().attributes
    const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] // prettier-ignore
    let count = 0
    for (let i = 0; i < position!.count; i += 3) {
      const face = b.fromBufferAttribute(position!, i + 1).sub(a.fromBufferAttribute(position!, i)).cross(c.fromBufferAttribute(position!, i + 2).sub(a)) // prettier-ignore
      for (let k = i; k < i + 3; k++) if (face.dot(n.fromBufferAttribute(normal!, k)) < -1e-9) count++
    }
    return count
  }
  expect(against(partGeometry(pipe, ROUGH))).toBe(against(partGeometry(pipe)))
})

test('the floor inside a hollow body looks up', () => {
  const tub: Part = { shape: 'body', sections: [[0, 0.5, 0.5], [0.4, 0.6, 0.6]], hollow: 0.03 } // prettier-ignore
  const inside = trianglesOf(partGeometry(tub)).filter((corners) =>
    corners.every(({ y }) => Math.abs(y - corners[0]!.y) < 1e-6 && y > 0.01 && y < 0.2),
  )
  expect(inside.length).toBeGreaterThan(0)
  for (const [a, b, c] of inside) expect(b.clone().sub(a).cross(c.clone().sub(a)).y).toBeGreaterThanOrEqual(0)
})

test('a thing by itself stays exact, in a place it is rough', () => {
  const { scene } = blankHouse('Place', { floor: 'Ground floor', room: 'Room' })
  const lib = new MaterialLibrary()
  const flower: HouseObject = { id: 'flower', type: 'custom', position: [0, 0], rotation: 0, parts: [PARTS.ball!] }
  expect(weightOf(buildObject(flower, lib, scene)).triangles).toBe(720)
  expect(weightOf(buildObject(flower, lib, scene, { rough: ROUGH })).triangles).toBeLessThan(250)
  lib.dispose()
})
