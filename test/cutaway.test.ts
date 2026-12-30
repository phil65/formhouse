/** A storey cut open: what stands before its walls is cut with them. */
import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MaterialLibrary } from '../src/build/materials.js'
import { buildObject } from '../src/build/objects.js'
import { cutOpen, forget, madeWhole, sliced } from '../src/build/slice.js'
import { partGeometry } from '../src/build/shapes.js'
import { weightOf } from '../src/build/weight.js'
import { cutOf } from '../src/view/cutaway.js'
import { twin } from '../src/view/reel-look.js'
import type { HouseObject, Part } from '../src/house/schema.js'
import { testHouse } from './house.js'

const heights = (geometry: THREE.BufferGeometry) => {
  geometry.computeBoundingBox()
  return [geometry.boundingBox!.min.y, geometry.boundingBox!.max.y]
}
/** The volume inside: right only when every side of it is closed and looks out. */
function volume(geometry: THREE.BufferGeometry): number {
  const [at, index] = [geometry.getAttribute('position'), geometry.index]
  const p = (i: number) => new THREE.Vector3().fromBufferAttribute(at, index?.getX(i) ?? i)
  let sum = 0
  for (let i = 0; i < (index?.count ?? at.count); i += 3) sum += p(i).dot(p(i + 1).cross(p(i + 2))) / 6
  return sum
}

const home = testHouse('en')

test('a post is as long as the cut is high, and closed on top', () => {
  const post = new THREE.BoxGeometry(0.2, 3, 0.1).translate(0, 1.5, 0)
  const cut = sliced(post, new THREE.Matrix4(), 1.3)
  expect(heights(cut)[1]).toBeCloseTo(1.3)
  expect(volume(cut)).toBeCloseTo(0.2 * 0.1 * 1.3, 5)
  // One for each side, and the new face.
  expect(cut.groups).toHaveLength(7)
  // Leaning, round and in one shape with another one.
  const brace = post.clone().rotateZ(0.6)
  const round = new THREE.CylinderGeometry(0.1, 0.1, 2, 24).translate(1, 1, 0)
  const leaning = sliced(brace, new THREE.Matrix4(), 1.3)
  expect(heights(leaning)[1]).toBeCloseTo(1.3)
  const rest = sliced(brace.clone().rotateZ(Math.PI), new THREE.Matrix4(), -1.3)
  expect(volume(leaning) + volume(rest)).toBeCloseTo(0.2 * 0.1 * 3, 5)
  expect(volume(sliced(round, new THREE.Matrix4(), 0.5))).toBeCloseTo(volume(round) / 4, 5)
  // Below it, or all above.
  expect(sliced(post, new THREE.Matrix4(), 3)).toBe(post)
  expect(sliced(post, new THREE.Matrix4(), -1).index!.count).toBe(0)
})

test('a hollow post stays hollow, and a sheet at its corner takes nothing from it', () => {
  const shape = new THREE.Shape([[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y))) // prettier-ignore
  shape.holes.push(new THREE.Path([[0.2, 0.2], [0.2, 0.8], [0.8, 0.8], [0.8, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)))) // prettier-ignore
  const pipe = new THREE.ExtrudeGeometry(shape, { depth: 2, bevelEnabled: false }).rotateX(-Math.PI / 2)
  expect(volume(sliced(pipe, new THREE.Matrix4(), 0.5))).toBeCloseTo((1 - 0.36) * 0.5, 5)

  const post = new THREE.BoxGeometry(1, 2, 1).toNonIndexed()
  const plain = sliced(post, new THREE.Matrix4(), 0.3)
  // From far away to a corner of the post and, as another one, away from it.
  for (const [a, b] of [
    [
      [2, 2],
      [0.5, 0.5],
    ],
    [
      [0.5, 0.5],
      [2, 2],
    ],
  ] as const) {
    // prettier-ignore
    const corners = [[a[0], -1, a[1]], [b[0], -1, b[1]], [b[0], 1, b[1]], [a[0], -1, a[1]], [b[0], 1, b[1]], [a[0], 1, a[1]]] // prettier-ignore
    const both = new THREE.BufferGeometry()
    const at = [...corners.flat(), ...post.getAttribute('position').array]
    both.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
    // Two faces of the sheet are cut into three, and the post has its lid of two.
    expect(sliced(both, new THREE.Matrix4(), 0.3).index!.count).toBe(plain.index!.count + 9)
  }
})

test('a group is whole again without a height', () => {
  const group = new THREE.Group()
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1))
  mesh.position.y = 1
  group.add(mesh)
  group.position.set(5, 3, 1)
  const [whole, weight] = [mesh.geometry, weightOf(group)]
  cutOpen(group, 0.5)
  expect(heights(mesh.geometry)[1]).toBeCloseTo(-0.5)
  expect(weightOf(group)).toEqual(weight)
  const cut = mesh.geometry
  cutOpen(group)
  expect(mesh.geometry).toBe(whole)
  cutOpen(group, 0.5)
  expect(mesh.geometry).toBe(cut)
})

test('of a tree that is cut open the baubles and bulbs above the cut are gone, until it is whole again', () => {
  const tree: HouseObject = { id: 'tree', type: 'christmastree', position: [2, 3], rotation: 40, on: true }
  const group = buildObject(tree, new MaterialLibrary(), { ...home.scene, season: 'winter' })
  group.position.set(2, 0.5, -3)
  group.rotation.y = 0.7
  group.updateMatrixWorld(true)
  const many: THREE.InstancedMesh[] = []
  group.traverse((node) => node instanceof THREE.InstancedMesh && many.push(node))
  expect(many).toHaveLength(2)
  /** Where each one is, how large and in which color, in any order. */
  const list = (mesh: THREE.InstancedMesh) =>
    Array.from({ length: mesh.count }, (_, i) => {
      const [matrix, color] = [new THREE.Matrix4(), new THREE.Color()]
      mesh.getMatrixAt(i, matrix)
      mesh.getColorAt(i, color)
      return [matrix.elements[13]!, ...matrix.elements, ...color.toArray()].join()
    }).toSorted()
  const box = (mesh: THREE.InstancedMesh) => new THREE.Box3().setFromObject(mesh, true)
  const seen = () => many.map((mesh) => ({ all: list(mesh), box: box(mesh), sphere: mesh.boundingSphere!.clone() }))
  const [before, weight] = [seen(), weightOf(group)]
  const heightOf = (one: string) => Number(one.split(',')[0])
  for (const height of [1.1, 0.6, 0.1]) {
    cutOpen(group, height)
    for (const [i, mesh] of many.entries()) {
      expect(list(mesh)).toEqual(before[i]!.all.filter((one) => heightOf(one) <= height))
      // Half a bauble may look out.
      if (mesh.count) expect(box(mesh).max.y).toBeLessThan(0.5 + height + 0.06)
    }
    expect(many.some(({ count }, i) => count < before[i]!.all.length)).toBe(true)
    expect(weightOf(group)).toEqual(weight)
    const copies: THREE.InstancedMesh[] = []
    twin(group, (material) => material).traverse((node) => node instanceof THREE.InstancedMesh && copies.push(node))
    expect(copies.map(list)).toEqual(before.map(({ all }) => all))
    const cut = seen()
    // For the shadows, all of it for a moment.
    const back = madeWhole(group)
    expect(seen()).toEqual(before)
    for (const one of back) one()
    expect(seen()).toEqual(cut)
    cutOpen(group)
    expect(seen()).toEqual(before)
    cutOpen(group, height)
    expect(seen()).toEqual(cut)
  }
  for (const mesh of many) forget(mesh)
  expect(seen()).toEqual(before)
})

test('a film has the whole of a thing that is cut open, and keeps it when the cut goes', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1))
  const whole = mesh.geometry
  const group = new THREE.Group().add(mesh)
  let gone = 0
  cutOpen(group, 0.5)
  mesh.geometry.addEventListener('dispose', () => gone++)
  const [copy] = twin(group, (material) => material).children as [THREE.Mesh]
  expect(copy.geometry).toBe(whole)
  whole.addEventListener('dispose', () => expect.unreachable())
  cutOpen(group, 0.7)
  expect(gone).toBe(1)
})

test('what stands at the walls is cut in the view of a storey, a tower in the garden is not', () => {
  const floor = home.floors[0]!
  const wall = floor.walls.find(({ exterior }) => exterior)!
  const parts: Part[] = [{ shape: 'box', size: [0.2, 0.2, 9], surface: 'wood' }]
  const post = (position: [number, number]): HouseObject => ({ id: 'p', type: 'custom', position, rotation: 0, parts })
  const near = post(wall.from)
  const height = cutOf(home, near, floor.id)!
  expect(height).toBeGreaterThan(1.3)
  expect(cutOf(home, near, 'outside')).toBeUndefined()
  expect(cutOf(home, { ...near, floor: floor.id }, floor.id)).toBeUndefined()
  expect(cutOf(home, post([wall.from[0] - 40, wall.from[1] - 40]), floor.id)).toBeUndefined()
})

test('cut and faceted shapes are closed at any height', () => {
  const surface = 'wood'
  const parts: Part[] = [
    // A bowl.
    { shape: 'sphere', size: [0.5, 0.5, 0.5], surface, cut: [
      { shape: 'box', size: [1, 1, 0.3], keep: true },
      { shape: 'sphere', size: [0.44, 0.44, 0.44], at: [0, 0, 0.03] },
    ] },
    { shape: 'box', size: [1, 0.6, 0.9], surface, cut: [
      { shape: 'sphere', size: [0.5, 0.5, 0.5], at: [0.1, 0.1, 0.3] },
      { shape: 'cylinder', size: [0.3, 0.3, 2], at: [-0.3, 0, -0.5], rotate: [20, 15, 0] },
    ] },
    { shape: 'hull', points: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 0.5, 1.2], [0.2, 0.8, 0.9]], surface },
    { shape: 'box', size: [0.8, 0.5, 0.9], bevel: 0.05, surface, rotate: [10, 20, 30] },
  ] // prettier-ignore
  const over = new THREE.Matrix4().makeRotationX(Math.PI)
  for (const part of parts) {
    const geometry = partGeometry(part)
    const [low, high] = heights(geometry) as [number, number]
    for (let k = 1; k < 12; k++) {
      const at = low + ((high - low) * k) / 12
      const both = volume(sliced(geometry, new THREE.Matrix4(), at)) + volume(sliced(geometry, over, -at))
      expect(both).toBeCloseTo(volume(geometry), 4)
    }
  }
})
