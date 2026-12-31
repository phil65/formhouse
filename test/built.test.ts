/** What of something built is there by a share of its order. */
import { expect, test } from 'bun:test'
import * as THREE from 'three'
import {
  buildInParts,
  buildObject,
  buildScenery,
  buildStructure,
  MaterialLibrary,
  placeObject,
  showBuilt,
} from '../src/build/index.js'
import { boundsOf, inTheWay } from '../src/build/placing.js'
import type { Lid } from '../src/build/slabs.js'
import { type BuildStep, buildOrder, partOrder } from '../src/house/order.js'
import type { House, HouseObject } from '../src/house/schema.js'
import { fillProps } from '../src/props/fill.js'
import { growScenery, growthOrder } from '../src/scenery/index.js'
import { tableGlb } from './glb.js'
import { testHouse } from './house.js'

const lib = new MaterialLibrary()
const home: House = { ...testHouse('en'), scene: { ...testHouse('en').scene, time: 'evening' } }
const order = buildOrder(home)

/** A house as a host has it: the structure, and each thing where it stands. */
function built(house: House): THREE.Group {
  const whole = new THREE.Group().add(buildStructure(house, 'outside', lib))
  for (const object of house.objects) {
    const group = buildObject(object, lib, house.scene)
    placeObject(house, object, group)
    whole.add(group)
  }
  return whole
}

// The first house takes seconds: its grass and its surfaces are worked out then.
built(home)

const draws = (node: THREE.Object3D) => node instanceof THREE.Mesh
/** The things of which something is to be seen, as `kind id`, and how many meshes there are that nothing hides. */
function seen(root: THREE.Object3D): { things: string[]; meshes: number } {
  const things = new Set<string>()
  let meshes = 0
  root.traverse((node) => {
    if (!draws(node) || !node.visible) return
    meshes++
    for (let one: THREE.Object3D | null = node; one; one = one.parent) {
      const { id, kind } = one.userData as { id?: string; kind?: string }
      if (id === undefined || kind === 'ground') continue
      things.add(`${kind} ${id}`)
      break
    }
  })
  return { things: [...things].sort(), meshes }
}
const due = (steps: readonly BuildStep[], share: number) =>
  steps.filter(({ at }) => at <= share).map(({ kind, id }) => `${kind} ${id}`)
const atOf = (steps: readonly BuildStep[], id: string) => steps.find((step) => step.id === id)!.at

test('at 0 there is the ground alone, at 1 the whole house, between them what is built by then', () => {
  const house = built(home)
  const whole = seen(house)
  // Everything that is drawn of the house but the ground is in the order.
  expect(whole.things.every((thing) => due(order, 1).includes(thing))).toBe(true)

  showBuilt(house, order, 0)
  expect(seen(house).things).toEqual([])
  // The ground and its grass stay.
  expect(seen(house).meshes).toBeGreaterThan(0)

  for (const share of [0.2, 0.5, 0.8]) {
    showBuilt(house, order, share)
    const there = new Set(due(order, share))
    expect(seen(house).things).toEqual(whole.things.filter((thing) => there.has(thing)))
  }

  showBuilt(house, order, 1)
  expect(seen(house)).toEqual(whole)
})

test('it depends on the share alone: back at 0.3 after 0.9 it is the picture of 0.3', () => {
  const [fresh, played] = [built(home), built(home)]
  showBuilt(fresh, order, 0.3)
  for (const share of [0.9, 0, 1, 0.55, 0.3]) showBuilt(played, order, share)
  expect(seen(played)).toEqual(seen(fresh))
  expect(seen(fresh).things.length).toBeGreaterThan(10)
  expect(seen(fresh).things.length).toBeLessThan(seen(built(home)).things.length)
})

test('walls stand before the roof is on, a wall before its window, and the furniture comes last', () => {
  const house = built(home)
  showBuilt(house, order, atOf(order, 'u-west'))
  const walls = seen(house).things
  expect(walls).toContain('wall g-south')
  expect(walls).toContain('opening front-door')
  expect(walls).toContain('wall u-west')
  expect(walls.some((thing) => /^(roof|roofItem|object(?! stairs)) /.test(thing))).toBe(false)
  showBuilt(house, order, atOf(order, 'solar'))
  expect(seen(house).things).toContain('roof main-roof')
  expect(seen(house).things).not.toContain('object sofa')
})

test('groups and lamps stay as their host has them', () => {
  const house = built(home)
  const lamps: THREE.Light[] = []
  const groups: THREE.Object3D[] = []
  house.traverse((node) => {
    if (node instanceof THREE.Light) lamps.push(node)
    else if (!draws(node)) groups.push(node)
  })
  expect(lamps.length).toBeGreaterThan(0)
  // A host has put a thing away, and a lamp out.
  const sofa = groups.find(({ userData }) => userData.id === 'sofa')!
  sofa.visible = false
  lamps[0]!.visible = false
  const before = [...lamps, ...groups].map(({ visible }) => visible)
  for (const share of [0, 0.5, 1]) {
    showBuilt(house, order, share)
    expect([...lamps, ...groups].map(({ visible }) => visible)).toEqual(before)
  }
})

test('the flat ceiling under a roof comes with the roof, not with its room', () => {
  const house = built(home)
  const lids: THREE.Object3D[] = []
  house.traverse((node) => (node.userData.lid ? lids.push(node) : undefined))
  expect(lids.length).toBeGreaterThan(0)
  const shown = (lid: THREE.Object3D) => lid.children.every(({ visible }) => visible)
  for (const lid of lids) {
    const { roof, room } = lid.userData.lid as Lid
    expect(atOf(order, room)).toBeLessThan(atOf(order, roof))
    showBuilt(house, order, atOf(order, room))
    expect(shown(lid)).toBe(false)
    showBuilt(house, order, atOf(order, roof))
    expect(shown(lid)).toBe(true)
  }
})

test('what is in no step, and what is called like a thing but is none, is left alone', () => {
  const house = built(home)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial())
  ground.userData = { id: 'sofa', kind: 'ground' }
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial())
  mark.visible = false
  house.add(ground, mark)
  showBuilt(house, order, 0)
  expect([ground.visible, mark.visible]).toEqual([true, false])
  showBuilt(house, order, 1)
  expect([ground.visible, mark.visible]).toEqual([true, false])
})

test('what is not built yet has no bounds and is in the way of no ray', () => {
  const house = built(home)
  const size = (id: string) => boundsOf(house, id)?.getSize(new THREE.Vector3()).toArray() ?? null
  const whole = ['sofa', 'g-south', 'main-roof'].map(size)
  expect(whole.every((one) => one !== null)).toBe(true)
  // Through the south wall, a metre above the ground.
  const ray = new THREE.Raycaster(new THREE.Vector3(2, 1, 5), new THREE.Vector3(0, 0, -1))
  expect(inTheWay(ray, [house])).toBe(true)

  showBuilt(house, order, 0)
  expect(['sofa', 'g-south', 'main-roof'].map(size)).toEqual([null, null, null])
  expect(inTheWay(ray, [house])).toBe(false)
  showBuilt(house, order, atOf(order, 'g-south'))
  expect(['sofa', 'g-south', 'main-roof'].map(size)).toEqual([null, whole[1]!, null])
  expect(inTheWay(ray, [house])).toBe(true)
  showBuilt(house, order, 1)
  expect(['sofa', 'g-south', 'main-roof'].map(size)).toEqual(whole)

  // A hidden child group is excluded from boundsOf, and a deeply nested mesh under a hidden ancestor is excluded from inTheWay.
  const outer = new THREE.Group()
  outer.userData = { id: 'nested' }
  const mid = new THREE.Group()
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
  leaf.position.set(0, 5, 0)
  mid.add(leaf)
  outer.add(mid)
  const root = new THREE.Group().add(outer)
  mid.visible = false
  expect(boundsOf(root, 'nested')).toBeNull()
  mid.visible = true
  outer.visible = false
  expect(inTheWay(new THREE.Raycaster(new THREE.Vector3(0, 5, 5), new THREE.Vector3(0, 0, -1)), [root])).toBe(false)
})

test('a piece built in parts puts itself together, and is as large as built in one', () => {
  const chair: HouseObject = {
    id: 'chair',
    type: 'custom',
    position: [0, 0],
    rotation: 0,
    size: [0.6, 0.7, 1.2],
    parts: [
      { name: 'leg', shape: 'box', size: [0.05, 0.05, 0.45], at: [0.2, 0.2, 0], mirror: 'xy', surface: 'wood' },
      { name: 'seat', shape: 'box', size: [0.5, 0.5, 0.05], at: [0, 0, 0.45], surface: 'wood' },
      { name: 'back', shape: 'box', size: [0.5, 0.05, 0.5], at: [0, 0.225, 0.5], surface: '#884422' },
    ],
  }
  const steps = partOrder(chair)
  const parts = buildInParts(chair, lib, home.scene)
  expect(parts.children.map(({ userData }) => userData)).toEqual(steps.map(({ id }) => ({ id, kind: 'part' })))
  const box = (group: THREE.Object3D) => new THREE.Box3().setFromObject(group)
  const [one, apart] = [box(buildObject(chair, lib, home.scene)), box(parts)]
  for (const corner of ['min', 'max'] as const)
    expect(apart[corner].toArray().map((n) => Math.round(n * 1e4))).toEqual(
      one[corner].toArray().map((n) => Math.round(n * 1e4)),
    )

  showBuilt(parts, steps, 0)
  expect(seen(parts).things).toEqual([])
  showBuilt(parts, steps, 0.5)
  expect(seen(parts).things).toEqual(['part leg'])
  showBuilt(parts, steps, 1)
  expect(seen(parts).things).toEqual(['part back', 'part leg', 'part seat'])
  showBuilt(parts, steps, 0.7)
  expect(seen(parts).things).toEqual(['part leg', 'part seat'])
  // What has no parts of its own is built as always.
  const sofa = home.objects.find(({ id }) => id === 'sofa')!
  expect(buildInParts(sofa, lib, home.scene).userData).toEqual({ id: 'sofa', kind: 'object' })
})

/** The triangles of all that is drawn, by what they are made of: where their corners are, and what of the surface is there. */
function surfaces(root: THREE.Object3D): Map<THREE.Material, string[]> {
  root.updateMatrixWorld(true)
  const all = new Map<THREE.Material, string[]>()
  const point = new THREE.Vector3()
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const { position, uv } = node.geometry.attributes as Record<string, THREE.BufferAttribute | undefined>
    const corners = Array.from({ length: position!.count }, (_, i) => {
      point.fromBufferAttribute(position!, i).applyMatrix4(node.matrixWorld)
      const numbers = [...point.toArray(), ...(uv ? [uv.getX(i), uv.getY(i)] : [])]
      return numbers.map((n) => Math.round(n * 1e4) + 0).join(' ')
    })
    const triangles = all.get(node.material) ?? []
    for (let i = 0; i < corners.length; i += 3) triangles.push(corners.slice(i, i + 3).join(', '))
    all.set(node.material, triangles)
  })
  for (const triangles of all.values()) triangles.sort()
  return all
}

test('a stretched piece of wood built in parts is the same picture as built in one: the same grain at the same places', () => {
  const cabinet: HouseObject = {
    id: 'cabinet',
    type: 'custom',
    position: [0, 0],
    rotation: 0,
    // Twice as wide as its parts say.
    size: [2.4, 0.5, 0.9],
    parts: [
      { name: 'side', shape: 'box', size: [0.03, 0.5, 0.9], at: [0.585, 0, 0], mirror: 'x', surface: 'wood' },
      { name: 'board', shape: 'box', size: [1.14, 0.5, 0.03], at: [0, 0, 0.4], surface: 'wood' },
      { name: 'door', shape: 'box', size: [0.55, 0.02, 0.8], at: [0.29, -0.24, 0.05], mirror: 'x', surface: 'wood' },
      { name: 'knob', shape: 'sphere', size: [0.03, 0.03, 0.03], at: [0.05, -0.24, 0.45], surface: '#ccaa55' },
      // The second of its name, after others, and one without a name.
      { name: 'board', shape: 'box', size: [1.2, 0.5, 0.03], at: [0, 0, 0.87], surface: 'wood' },
      { shape: 'piece', piece: 'plant', size: [0.3, 0.3, 0.4], at: [0.3, 0, 0.9] },
    ],
  }
  const [whole, apart] = [buildObject(cabinet, lib, home.scene), buildInParts(cabinet, lib, home.scene)]
  expect(apart.children.map(({ userData }) => userData.id)).toEqual(['side', 'board', 'door', 'knob', '6'])
  const [one, parts] = [surfaces(whole), surfaces(apart)]
  expect(parts.size).toBe(one.size)
  for (const [material, triangles] of one) expect(parts.get(material)).toEqual(triangles)
  // The wood has its grain in metres: five numbers at each corner, and six boards of it.
  const wood = one.get(lib.get('wood'))!
  expect(wood).toHaveLength(6 * 12)
  expect(wood[0]!.split(', ')[0]!.split(' ')).toHaveLength(5)
})

test('a finished model is built as a whole, not once for each of the parts that say how large it is', async () => {
  const files = { 'table.glb': tableGlb() }
  const table: HouseObject = {
    id: 'table',
    type: 'custom',
    from: 'table.glb',
    floor: 'ground',
    position: [3, 3],
    rotation: 0,
    size: [3.2, 0.9, 0.75],
  }
  const { house: full } = await fillProps({ ...home, objects: [table] }, files)
  const filled = full.objects[0]!
  expect(filled.parts!.length).toBeGreaterThan(0)
  const library = new MaterialLibrary(full, files)
  await library.loaded()
  const [whole, apart] = [buildObject(filled, library, home.scene), buildInParts(filled, library, home.scene)]
  const box = (group: THREE.Object3D) => new THREE.Box3().setFromObject(group, true).getSize(new THREE.Vector3())
  expect(
    box(apart)
      .toArray()
      .map((n) => Math.round(n * 1e3)),
  ).toEqual([3200, 750, 900])
  expect(box(apart).toArray()).toEqual(box(whole).toArray())
  const kinds = (group: THREE.Object3D) => group.children.map(({ userData }) => (userData as { kind?: string }).kind)
  expect(kinds(apart)).toEqual(kinds(whole))
  expect(kinds(apart)).not.toContain('part')
  expect(partOrder(filled)).toEqual([])
})

test('of a place the houses that were built apart come one by one, from the square outwards; merged ones stand from the start', async () => {
  const { grown } = await growScenery({
    seed: 3,
    style: 'fachwerk',
    ground: { size: 160 },
    village: { houses: 6 },
    trees: 4,
  })
  const steps = growthOrder(grown!)
  const houses = steps.filter(({ kind }) => kind === 'house')
  const thing = steps.find(({ step }) => step === 'outside')!
  const { group, apart } = buildScenery(grown!, lib, { apart: [...grown!.houses.map(({ id }) => id), thing.id] })
  const standing = () => houses.filter(({ id }) => seen(apart.get(id)!).meshes > 0).map(({ id }) => id)

  showBuilt(group, steps, 0)
  expect(standing()).toEqual([])
  // The land is there before the first house.
  expect(seen(group).meshes).toBeGreaterThan(0)
  showBuilt(group, steps, houses[2]!.at)
  expect(standing()).toEqual(houses.slice(0, 3).map(({ id }) => id))
  showBuilt(group, steps, 1)
  expect(standing()).toEqual(houses.map(({ id }) => id))
  showBuilt(group, steps, houses[0]!.at)
  expect(standing()).toEqual([houses[0]!.id])
  // A thing outside that was built apart comes in its turn, after the houses.
  expect(seen(apart.get(thing.id)!).meshes).toBe(0)
  showBuilt(group, steps, thing.at)
  expect(seen(apart.get(thing.id)!).meshes).toBeGreaterThan(0)
  expect(standing()).toEqual(houses.map(({ id }) => id))

  // Merged, no house is a thing of its own: nothing changes.
  const merged = buildScenery(grown!, lib).group
  const all = seen(merged).meshes
  showBuilt(merged, steps, 0)
  expect(seen(merged).meshes).toBe(all)
}, 60_000)
