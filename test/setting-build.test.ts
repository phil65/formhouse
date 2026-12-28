import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildSetting, MaterialLibrary } from '../src/build/index.js'
import { exampleHouse } from '../src/example.js'
import type { House } from '../src/index.js'
import { growSetting, heightAt, type Grown } from '../src/setting/index.js'

const lib = new MaterialLibrary()
const grown = growSetting({
  seed: 3,
  style: 'fachwerk',
  ground: { size: 160, hills: 3 },
  village: { houses: 14 },
  trees: 30,
})
const meshes = (group: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  group.traverse((node) => node instanceof THREE.Mesh && found.push(node))
  return found
}
/** The first thing under a point of the plan, seen from above. */
const under = (group: THREE.Object3D, [x, y]: [number, number]) => {
  group.updateMatrixWorld(true)
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 200, -y), new THREE.Vector3(0, -1, 0))
  const [hit] = ray.intersectObject(group)
  return { z: hit!.point.y, name: ((hit!.object as THREE.Mesh).material as THREE.Material).name }
}
/** The place with another house on its first plot. */
const having = (house: House, walls: Grown['houses'][number]['walls']): Grown => {
  const [first] = grown.houses
  const half: [number, number] = [(walls[2] - walls[0]) / 2, (walls[3] - walls[1]) / 2]
  return { ...grown, trees: [], houses: [{ ...first!, house, walls, half }] }
}

test('a place is a few meshes, with every house where it stands', () => {
  const { group, dispose } = buildSetting(grown, lib)
  expect(meshes(group).length).toBeLessThan(22)
  for (const { at, height, house } of grown.houses) {
    const [roof] = house.roofs
    const { z } = under(group, at)
    const wide = roof!.ridge === 'y' ? roof!.rect[2] - roof!.rect[0] : roof!.rect[3] - roof!.rect[1]
    const ridge = height + roof!.eaves + (wide / 2) * Math.tan((roof!.pitch * Math.PI) / 180)
    // The ridge, with its tiles.
    expect(z - ridge).toBeGreaterThan(0)
    expect(z - ridge).toBeLessThan(0.6)
  }
  let gone = 0
  for (const { geometry } of meshes(group)) geometry.addEventListener('dispose', () => gone++)
  dispose()
  expect(gone).toBe(meshes(group).length)
})

test('ways lie on the ground, all along and also where it rises', () => {
  const { group } = buildSetting({ ...grown, houses: [], trees: [] }, lib)
  for (const { line } of grown.ways) {
    // From the square on.
    for (const at of line.slice(4, -1)) {
      const { z, name } = under(group, at)
      expect(name).toBe('gravel')
      expect(Math.abs(z - heightAt(grown, at))).toBeLessThan(0.2)
    }
  }
  expect(under(group, [3, 3]).name).toBe('paving')
  expect(under(group, [3, 3]).z).toBeCloseTo(0.1)
})

test('any house is drawn, not only what the style makes', () => {
  const [{ house, walls }] = grown.houses as [Grown['houses'][number]]
  for (const type of ['hip', 'shed', 'flat'] as const) {
    const other: House = { ...house, objects: [], roofs: [{ ...house.roofs[0]!, type, pitch: 20 }] }
    const { group } = buildSetting(having(other, walls), lib)
    const { z, name } = under(group, grown.houses[0]!.at)
    expect(z).toBeGreaterThan(grown.houses[0]!.height + house.roofs[0]!.eaves)
    if (type !== 'flat') expect(name).toBe(house.roofs[0]!.surface)
  }
  // One with rooms beside each other, a terrace and a garden is built as it is, only its lawn is left out.
  const own = exampleHouse()
  const { group } = buildSetting(having(own, [0, 0, 6, 5]), lib)
  const { z } = under(group, grown.houses[0]!.at)
  expect(z).toBeGreaterThan(2)
  expect(meshes(group).filter(({ material }) => (material as THREE.Material).name === 'grass')).toHaveLength(1)
})
