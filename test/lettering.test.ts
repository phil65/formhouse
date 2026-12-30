import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { shared } from '../src/build/shared'
import type { HouseObject } from '../src/house/schema'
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
    expect(gone).toBe(2)
  })
})

test('a page without pictures has things without their lettering', () => {
  const parts: HouseObject['parts'] = [
    { shape: 'box', size: [1, 0.1, 0.4], surface: 'wood' },
    { shape: 'text', size: [0.8, 0.01, 0.2], at: [0, -0.06, 0.1], text: 'Bakery' },
  ]
  const sign: HouseObject = { id: 'sign', type: 'custom', position: [0, 0], rotation: 0, parts }
  const built = withPage(null, () => buildObject(sign, new MaterialLibrary(), testHouse('en').scene))
  expect(built.children).toHaveLength(1)
})
