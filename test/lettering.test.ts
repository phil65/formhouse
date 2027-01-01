import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { disposeBuilt, shared } from '../src/build/shared'
import { trace } from '../src/build/trace'
import { area } from '../src/house/plan'
import type { HouseObject, Part } from '../src/house/schema'
import { bench, designProblems, validateHouse } from '../src/index'
import { testHouse } from './house'

/** A page whose canvas gives this to draw with. */
function withPage<T>(context: object | null, work: () => T): T {
  Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => context }) } })
  try {
    return work()
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
  }
}
const context = { measureText: () => ({ width: 300 }), fillText: () => {} }

test('lettering belongs to MaterialLibrary: many signs stay intact, nothing joins shared, and dispose frees cached ones', () => {
  withPage(context, () => {
    const lib = new MaterialLibrary()
    const before = shared.size
    const first = lib.lettering('Number 0', '#222222')!
    expect(lib.lettering('Number 0', '#222222')).toBe(first)
    const { map } = first.material as THREE.MeshStandardMaterial
    let gone = 0
    for (const one of [first.material, map!]) one.addEventListener('dispose', () => gone++)
    let last = first
    for (let i = 1; i < 200; i++) last = lib.lettering(`Number ${i}`, '#222222')!
    expect(gone).toBe(0)
    expect(shared.size).toBe(before)
    expect(shared.has(first.material)).toBe(false)
    let latestGone = 0
    const { map: lastMap } = last.material as THREE.MeshStandardMaterial
    for (const one of [last.material, lastMap!]) one.addEventListener('dispose', () => latestGone++)
    lib.dispose()
    expect(latestGone).toBe(2)
  })
})

test('a page without pictures has things without their lettering', () => {
  const parts: HouseObject['parts'] = [
    { shape: 'box', size: [1, 0.1, 0.4], surface: 'wood' },
    { shape: 'text', size: [0.8, 0.1, 0.2], text: 'Bakery' },
    { shape: 'text', size: [0.8, 0.01, 0.2], at: [0, -0.06, 0.1], text: 'Bakery' },
  ]
  const sign: HouseObject = { id: 'sign', type: 'custom', position: [0, 0], rotation: 0, parts }
  const built = withPage(null, () => buildObject(sign, new MaterialLibrary(), testHouse('en').scene))
  expect(built.children).toHaveLength(1)
})

test('the edge lies at half opacity, with separate rings where corners touch', () => {
  const alpha = new Uint8Array(25)
  expect(trace(alpha, 5, 0.32)).toEqual([])
  alpha[6] = 170
  alpha[12] = 255
  const rings = trace(alpha, 5, 0.1)
  expect(rings).toHaveLength(2)
  expect(rings[0]![0]).toEqual([0.75, -1])
  expect(rings[1]![0]).toEqual([1.5, -2])
})

test('the two counters of an 8 wind against the ink, the dot of an i stands alone', () => {
  const rows = [
    '.............',
    '.#######..##.',
    '.#######..##.',
    '.##...##.....',
    '.##...##.....',
    '.#######..##.',
    '.#######..##.',
    '.##...##..##.',
    '.##...##..##.',
    '.#######..##.',
    '.#######..##.',
    '.............',
  ]
  const alpha = Uint8Array.from(rows.join(''), (c) => (c === '#' ? 255 : 0))
  const rings = trace(alpha, rows[0]!.length, 0.32)
  expect(rings.map((ring) => area(ring) < 0)).toEqual([true, true, false, true, false])
  expect(rings[0]!.length).toBeLessThanOrEqual(8)
})

test('with any depth the ink fills the box from below, with open holes and a back', () => {
  let paints = 0
  const data = new Uint8ClampedArray(12 * 12 * 4)
  for (let y = 1; y <= 10; y++)
    for (let x = 1; x <= 10; x++) if (x < 4 || x > 7 || y < 4 || y > 7) data[(12 * y + x) * 4 + 3] = 255
  const page = {
    measureText: () => ({
      width: 10,
      actualBoundingBoxLeft: 5,
      actualBoundingBoxRight: 5,
      actualBoundingBoxAscent: 10,
      actualBoundingBoxDescent: 0,
    }),
    scale: () => {},
    fillText: () => paints++,
    getImageData: () => ({ data, width: 12 }),
  }
  withPage(page, () => {
    const lib = new MaterialLibrary()
    const sign: HouseObject = { id: 'sign', type: 'custom', position: [0, 0], rotation: 0 }
    const build = (depth: number, extra: Partial<Part> = {}) => {
      const part: Part = { shape: 'text', text: 'O', surface: 'brass', size: [1, depth, 2], ...extra }
      return buildObject({ ...sign, parts: [part] }, lib, testHouse('en').scene)
    }
    const flat = build(0)
    expect(new THREE.Box3().setFromObject(flat).getSize(new THREE.Vector3()).z).toBe(0)
    const solid = build(0.01)
    const box = new THREE.Box3().setFromObject(solid)
    expect(box.min.z).toBeCloseTo(-0.005, 5)
    expect(box.max.z).toBeCloseTo(0.005, 5)
    expect([box.min.x, box.min.y, box.max.x, box.max.y]).toEqual([-0.5, 0, 0.5, 1])
    const mesh = solid.children[0] as THREE.Mesh
    expect(mesh.material).toBe(lib.get('brass'))
    expect(mesh.castShadow).toBe(true)
    const hits = (x: number, z: number) =>
      new THREE.Raycaster(new THREE.Vector3(x, 0.5, z), new THREE.Vector3(0, 0, -z)).intersectObject(solid)
    expect(hits(0, 1)).toHaveLength(0)
    for (const z of [-1, 1]) expect(hits(0.4, z)[0]!.face!.normal.z).toBe(z)
    let disposed = false
    mesh.geometry.addEventListener('dispose', () => (disposed = true))
    disposeBuilt(solid)
    expect(disposed).toBe(true)
    const copies = build(0.12, { at: [1, 0, 0], mirror: 'x', repeat: { count: 2, step: [2, 0, 0] } })
    expect(new THREE.Box3().setFromObject(copies).max.x).toBe(3.5)
    expect((copies.children[0] as THREE.Mesh).geometry.attributes.position!.count).toBe(
      4 * mesh.geometry.attributes.position!.count,
    )
    const lit = build(0.1, { glow: true, surface: '#ea1223' })
    expect((lit.children[0] as THREE.Mesh).material).toBe(lib.glow('#ea1223', 0.72))
    expect(paints).toBe(2)
    disposeBuilt(lit)
    disposeBuilt(copies)
    disposeBuilt(flat)
    lib.dispose()
  })
})

test('only a text may have depth 0', () => {
  const wrong = (part: Partial<Part>) =>
    validateHouse(bench({ type: 'custom', parts: [{ surface: 'brass', text: 'O', ...part } as Part] }))
  expect(wrong({ shape: 'text', size: [1, 0, 0.3] })).toEqual([])
  for (const part of [
    { shape: 'text', size: [0, 0, 0.3] },
    { shape: 'text', size: [1, 0.0001, 0.3] },
    { shape: 'box', size: [1, 0, 0.3] },
  ] as const)
    expect(wrong({ ...part, size: [...part.size] })).toEqual([expect.stringContaining('only a text may have depth 0')])
})

test('a painted text may be a little before its board, and hangs in the air further away', () => {
  const sign = (y: number): Part[] => [
    { shape: 'box', size: [1, 0.1, 1], surface: 'wood' },
    { shape: 'text', text: 'O', size: [0.5, 0, 0.3], at: [0, y, 0.4], surface: 'brass' },
  ]
  expect(designProblems(sign(-0.06))).toEqual([])
  expect(designProblems(sign(-0.1))).toEqual([expect.stringContaining('in the air')])
})
