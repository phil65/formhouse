import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { BladeMaterial } from '../src/build/blades.js'
import { buildStructure, disposeBuilt, MaterialLibrary, type Materials } from '../src/build/index.js'
import { fieldOf } from '../src/build/lawn.js'
import { innerPoint } from '../src/house/plan.js'
import type { House, P2, Zone } from '../src/house/schema.js'
import { alike } from '../src/view/reel-look.js'
import { testHouse } from './house.js'

const winter = testHouse('en')
const lib = new MaterialLibrary()
const summer = (zones: Zone[] = [], ground = 'grass'): House => ({
  ...winter,
  scene: { ...winter.scene, season: 'summer', ground, zones },
})
const area = (
  id: string,
  surface: string,
  [w, s, e, n]: [number, number, number, number],
  elevation?: number,
): Zone => ({
  id,
  name: id,
  surface,
  outline: [[w, s], [e, s], [e, n], [w, n]], // prettier-ignore
  ...(elevation !== undefined && { elevation }),
})
const path = area('path', 'paving', [-6, -9, -4, -5])
const meshes = (house: House, materials: Materials = lib) => {
  const all: THREE.Mesh[] = []
  buildStructure(house, 'outside', materials).traverse((node) => {
    if (node instanceof THREE.Mesh) all.push(node)
  })
  return all
}
const bladesOf = (house: House) => meshes(house).filter(({ material }) => material instanceof BladeMaterial)
const edgesOf = (house: House) =>
  meshes(house)
    .filter(({ material }) => material === lib.creeping('grass'))
    // In a house no ray meets them.
    .map(({ geometry, material }) => new THREE.Mesh(geometry, material))

describe('where grass grows', () => {
  const grows = (house: House, at: P2, surface = 'grass') =>
    fieldOf({ house, view: 'outside', lib, winter: false }, surface).at(at) > 0
  test('beside a way and far out, not on it and not in the house', () => {
    const house = summer([path])
    expect(grows(house, [-7, -7])).toBe(true)
    expect(grows(house, [500, 500])).toBe(true)
    expect(grows(house, [-5, -7])).toBe(false)
    const [room] = house.floors[0]!.rooms
    const [x, y] = room!.outline.reduce(([a, b], [c, d]) => [a + c / room!.outline.length, b + d / room!.outline.length], [0, 0]) // prettier-ignore
    expect(grows(house, [x, y])).toBe(false)
  })
  test('what is on top counts, and nothing grows on a terrace with a side', () => {
    expect(grows(summer([path, area('bed', 'grass', [-5.6, -8, -4.4, -6])]), [-5, -7])).toBe(true)
    expect(grows(summer([area('bed', 'grass', [-5.6, -8, -4.4, -6]), path]), [-5, -7])).toBe(false)
    expect(grows(summer([area('high', 'grass', [-6, -9, -4, -5], 0.3)]), [-5, -7])).toBe(false)
    // As high as it is, it has sides down to the ground.
    expect(grows(summer([area('stage', 'planks', [-6, -9, -4, -5], 3)]), [-5, -7])).toBe(false)
  })
  test('on an area only, where the ground is something else', () => {
    const house = summer([area('lawn', 'grass', [-6, -9, -4, -5])], 'gravel')
    expect(grows(house, [-5, -7])).toBe(true)
    expect(grows(house, [-7, -7])).toBe(false)
    expect(grows(house, [500, 500])).toBe(false)
  })
})

describe('the ground around a house', () => {
  const field = (house: House, surface = 'grass') => fieldOf({ house, view: 'outside', lib, winter: false }, surface)
  const storeys = (house: House, elevations: number[]) => {
    const [one] = house.floors
    const floors = elevations.map((elevation, i) => ({ ...structuredClone(one!), id: `f${i}`, elevation, height: 2.4 }))
    return { ...house, floors, objects: [], roofs: [] }
  }
  const inside = innerPoint(winter.floors[0]!.rooms[0]!.outline)
  test('no grass under a house, however high its lowest floor is', () => {
    for (const elevation of [0, 0.15, 0.9]) expect(field(storeys(summer(), [elevation])).at(inside)).toBeLessThan(0)
  })
  test('grass on what of a cellar nothing stands on, as the ground has it', () => {
    expect(field(storeys(summer(), [-1.2])).at(inside)).toBeGreaterThan(0)
    expect(field(storeys(summer(), [-1.2, 1.3])).at(inside)).toBeLessThan(0)
  })
  test('an area may lie at 0, and grass as high as its area does', () => {
    expect(field(summer([{ ...path, elevation: 0 }])).at([-5, -7])).toBeLessThan(0)
    const bed = summer([area('bed', 'grass', [-6, -9, -4, -5], 0.04)], 'gravel')
    expect(field(bed).heightAt([-5, -7])).toBeCloseTo(0.04)
  })
  test('goes on as at its edge, also around a very wide place', () => {
    const wide = summer([area('road', 'concrete', [-600, -9, 600, -5])])
    for (const x of [-5000, 5000]) expect(field(wide).at([x, -7])).toBeGreaterThan(0)
    expect(field(wide).at([0, -7])).toBeLessThan(0)
  })
  test('is right for bent outlines', () => {
    const bent: Zone = { ...path, outline: [[-10, -10], [-4, -10], [-4, -4], [-6, -4], [-6, -8], [-10, -8]] } // prettier-ignore
    for (const [x, y, is] of [
      [-5, -5, -1],
      [-8, -9, -1],
      [-8, -6, 1],
      [-7, -7.5, 1],
      [-3, -9, 1],
    ] as const)
      // prettier-ignore
      expect(Math.sign(field(summer([bent])).at([x, y]))).toBe(is)
  })
})

describe('blades', () => {
  test('are the same in two seasons that both have grass', () => {
    const structure = (season: House['scene']['season'], zones = [path]) => {
      const house = summer(zones)
      return buildStructure({ ...house, scene: { ...house.scene, season } }, 'outside', lib).children[0]!
    }
    expect(alike(structure('summer'), structure('autumn'))).toBe(true)
    expect(alike(structure('summer'), structure('winter'))).toBe(false)
    expect(alike(structure('summer'), structure('summer', []))).toBe(false)
  })
  test('one patch for each kind of grass, none in winter and none without grass', () => {
    expect(bladesOf(summer())).toHaveLength(1)
    expect(bladesOf(summer([area('dry', 'grass:#b8a860', [-6, -9, -4, -5])]))).toHaveLength(2)
    expect(bladesOf(winter)).toEqual([])
    expect(bladesOf(summer([], 'gravel'))).toEqual([])
  })
  test('are nowhere for a ray, and don’t make the ground larger', () => {
    const [blades] = bladesOf(summer())
    expect(new THREE.Box3().setFromObject(blades!).getSize(new THREE.Vector3()).length()).toBe(0)
    const { x, z } = new THREE.Box3().setFromObject(blades!).min
    expect(
      new THREE.Raycaster(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0)).intersectObject(blades!),
    ).toEqual([])
  })
  test('are only drawn close to the ground, also in copies of their surface', () => {
    const { geometry, material } = bladesOf(summer())[0]! as THREE.Mesh<THREE.InstancedBufferGeometry, BladeMaterial>
    const copy = material.clone()
    expect(copy.field).toBe(material.field!)
    expect(copy.place).toEqual(material.place)
    const drawn = (height: number) => {
      const camera = new THREE.PerspectiveCamera()
      camera.position.y = height
      camera.updateMatrixWorld()
      copy.onBeforeRender(undefined as never, undefined as never, camera, geometry, new THREE.Object3D())
      return geometry.instanceCount
    }
    expect(drawn(30)).toBe(0)
    expect(drawn(1.6)).toBeGreaterThan(1000)
  })
  test('take their surface with them when disposeBuilt frees the house', () => {
    const blades = bladesOf(summer())[0]! as THREE.Mesh<THREE.BufferGeometry, BladeMaterial>
    const { geometry, material } = blades
    const gone: string[] = []
    geometry.addEventListener('dispose', () => gone.push('geometry'))
    material.addEventListener('dispose', () => gone.push('material'))
    material.field!.addEventListener('dispose', () => gone.push('field'))
    disposeBuilt(blades)
    expect(gone.sort()).toEqual(['field', 'geometry', 'material'])
    // Calling disposeBuilt a second time does not dispose the owned material/field again.
    gone.length = 0
    disposeBuilt(blades)
    expect(gone).toEqual(['geometry'])
  })
  test('need a library that knows them', () => {
    const plain: Materials = {
      get: (one) => lib.get(one),
      glass: (lit) => lib.glass(lit),
      glow: (one) => lib.glow(one),
    }
    expect(meshes(summer([path]), plain).filter(({ geometry }) => geometry.hasAttribute('tuft'))).toEqual([])
  })
})

describe('edges in the lawn', () => {
  test('are grown over from all sides, a little and from above', () => {
    const [edge] = edgesOf(summer([path]))
    const box = new THREE.Box3().setFromObject(edge!)
    expect(box.min.x).toBeCloseTo(-6.05)
    expect(box.max.x).toBeCloseTo(-3.95)
    expect(box.max.y).toBeLessThan(0.05)
    const down = new THREE.Raycaster(new THREE.Vector3(-5.99, 5, 7), new THREE.Vector3(0, -1, 0))
    expect(down.intersectObject(edge!).length).toBeGreaterThan(0)
    down.ray.origin.x = -5
    expect(down.intersectObject(edge!)).toEqual([])
  })
  test('but who points there means the way', () => {
    const structure = buildStructure(summer([path]), 'outside', lib)
    structure.updateMatrixWorld()
    const ray = new THREE.Raycaster(new THREE.Vector3(-5.97, 5, 7), new THREE.Vector3(0, -1, 0))
    expect(ray.intersectObject(structure)[0]!.object.parent!.userData.id).toBe('path')
  })
  test('whichever way the outline goes', () => {
    const turned = { ...path, outline: path.outline.toReversed() }
    const count = (zone: Zone) => edgesOf(summer([zone]))[0]!.geometry.getAttribute('position').count
    expect(count(turned)).toBe(count(path))
    const down = new THREE.Raycaster(new THREE.Vector3(-5.99, 5, 7), new THREE.Vector3(0, -1, 0))
    expect(down.intersectObject(edgesOf(summer([turned]))[0]!).length).toBeGreaterThan(0)
  })
  test('not where two ways meet, nor at a terrace with a side', () => {
    const [edge] = edgesOf(summer([path, area('next', 'gravel', [-4, -9, -2, -5])]))
    const down = new THREE.Raycaster(new THREE.Vector3(-4.01, 5, 7), new THREE.Vector3(0, -1, 0))
    expect(down.intersectObject(edge!)).toEqual([])
    expect(edgesOf(summer([{ ...path, elevation: 0.15 }]))).toEqual([])
  })
})
