import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { applyOps, bench, houseSchema, objectSize, pieceOf, validateHouse } from '../src/index'
import { validateObject } from '../src/house/validate'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { meshesIn } from '../src/build/scenery/merge'
import { ROUGH } from '../src/build/scenery/shell'
import { HABITS, SPECIES } from '../src/scenery/species'

const lib = new MaterialLibrary()

test('a species belongs to a tree and goes with a saved or edited piece', () => {
  const h = bench({ type: 'tree', species: 'birch' })
  const tree = h.objects[0]!
  expect(validateHouse(h)).toEqual([])
  expect(pieceOf(tree).species).toBe('birch')
  expect(objectSize(tree)).toEqual([5.1, 5.1, 11])
  const edited = applyOps(h, [{ op: 'set', id: tree.id, species: 'stone-pine' }]).house.objects[0]!
  expect(objectSize(edited)).toEqual([8.8, 8.8, 10])
  expect(objectSize({ type: 'tree' })).toEqual([4, 4, 6])
  expect(objectSize({ type: 'conifer' })).toEqual([2.6, 2.6, 6])
  expect(validateObject({ type: 'chair', species: 'oak' })[0]).toContain('only for type "tree"')
  expect(validateObject({ type: 'tree', species: 'unknown' })[0]).toContain('birch')
  expect(houseSchema()).toMatchObject({ $defs: { object: { properties: { species: { enum: SPECIES } } } } })
})

test.each(SPECIES)('%s stands on the ground and fits an uneven size', (species) => {
  const { radius, height } = HABITS[species]
  expect(objectSize({ type: 'tree', species })).toEqual([2 * radius, 2 * radius, height])
  const h = bench({ type: 'tree', species, size: [3, 2, 6] })
  const group = buildObject(h.objects[0]!, lib, h.scene)
  const { min, max } = new THREE.Box3().setFromObject(group, true)
  expect(min.y).toBeCloseTo(0)
  expect(max.y).toBeCloseTo(6)
  expect(Math.max(-min.x, max.x)).toBeCloseTo(1.5)
  expect(Math.max(-min.z, max.z)).toBeCloseTo(1)
  expect(meshesIn(group).length).toBeLessThanOrEqual(3)
})

test('the birch keeps its trunk as the leaves turn and fall', () => {
  const h = bench({ type: 'tree', species: 'birch' })
  const tree = h.objects[0]!
  const draw = (season: 'summer' | 'autumn' | 'winter') => meshesIn(buildObject(tree, lib, { ...h.scene, season }))
  const { material, depth } = lib.leaves()
  const leaves = (meshes: THREE.Mesh[]) => meshes.find((m) => m.material === material)
  const bark = (meshes: THREE.Mesh[]) => meshes.find((m) => m.material === lib.bark())!
  const summer = draw('summer')
  const autumn = draw('autumn')
  const winter = draw('winter')
  expect(leaves(summer)!.customDepthMaterial).toBe(depth)
  expect(leaves(summer)!.geometry.attributes.corner).toBeDefined()
  expect(leaves(summer)!.geometry.attributes.color!.array).not.toEqual(leaves(autumn)!.geometry.attributes.color!.array)
  expect(leaves(winter)).toBeUndefined()
  expect(bark(summer).geometry.attributes.uv).toBeDefined()
  expect(bark(summer).geometry.attributes.position!.array).toEqual(bark(winter).geometry.attributes.position!.array)
  expect(bark(summer).scale).toEqual(bark(winter).scale)
  expect(leaves(meshesIn(buildObject(tree, lib, h.scene, { rough: ROUGH })))).toBeUndefined()
})

test('snow adds white sprays to a spruce while a stone pine stays green', () => {
  for (const species of ['spruce', 'stone-pine'] as const) {
    const h = bench({ type: 'tree', species })
    const count = (season: 'summer' | 'winter') =>
      meshesIn(buildObject(h.objects[0]!, lib, { ...h.scene, season })).reduce(
        (sum, mesh) => sum + mesh.geometry.index!.count,
        0,
      )
    expect(count('winter') > count('summer')).toBe(species === 'spruce')
  }
})

test('custom surface on a species tree applies in autumn and keeps evergreens leafy in winter', () => {
  const { material } = lib.leaves()
  const leaves = (group: THREE.Object3D) => meshesIn(group).find((m) => m.material === material)
  const defaultBirch = bench({ type: 'tree', species: 'birch' })
  const blueBirch = bench({ type: 'tree', species: 'birch', surface: '#2244cc' })
  const autumnScene = { ...blueBirch.scene, season: 'autumn' as const }
  const defaultColors = leaves(buildObject(defaultBirch.objects[0]!, lib, autumnScene))!.geometry.attributes.color!
    .array
  const blueColors = leaves(buildObject(blueBirch.objects[0]!, lib, autumnScene))!.geometry.attributes.color!.array
  expect(blueColors).not.toEqual(defaultColors)
  // Blue channel dominates red channel for #2244cc (whereas default birch autumn #dea632 is warm red/yellow).
  expect(blueColors[2]!).toBeGreaterThan(blueColors[0]!)

  // Evergreen with custom surface must stay leafy in winter (not become deciduous).
  const blueSpruce = bench({ type: 'tree', species: 'spruce', surface: '#2244cc' })
  const winterSpruce = buildObject(blueSpruce.objects[0]!, lib, { ...blueSpruce.scene, season: 'winter' })
  expect(leaves(winterSpruce)).toBeDefined()
})
