import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildObject, buildScenery, leafOf, MaterialLibrary, weightOf } from '../src/build/index.js'
import { landSteps } from '../src/build/scenery/land.js'
import { lindensOf } from '../src/build/scenery/trees.js'
import { exampleHouse } from '../src/example.js'
import { buildShell } from '../src/build/scenery/shell.js'
import type { House, HouseObject } from '../src/index.js'
import { growScenery, heightAt, type Grown, type Scenery } from '../src/scenery/index.js'
import { atOnce } from '../src/steps.js'

const lib = new MaterialLibrary()
const grow = async (scenery: Scenery) => (await growScenery(scenery)).grown!
const grown = await grow({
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
  const { group, dispose } = buildScenery(grown, lib)
  expect(meshes(group).length).toBeLessThan(38)
  // Merging can hide growth in both the house files and the surfaces drawn.
  const objects = grown.houses.flatMap(({ house }) => house.objects)
  expect(objects.reduce((sum, object) => sum + (object.parts?.length ?? 0), 0)).toBeLessThanOrEqual(1_710)
  expect(weightOf(group).triangles).toBeLessThanOrEqual(126_000)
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

test('what stands outside has all its copies and bevels in a shell, too', () => {
  const shelled = (parts: HouseObject['parts']) => {
    const thing: HouseObject = { id: 'fence', type: 'custom', position: [30, -30], rotation: 0, parts }
    const [without, fence] = [[], [thing]].map((objects) => buildShell({ ...exampleHouse(), objects }, lib))
    const box = new THREE.Box3().setFromObject(fence!, true)
    const alone = new THREE.Box3().setFromObject(placed(thing), true)
    expect(box.max.x).toBeCloseTo(alone.max.x)
    return weightOf(fence!).triangles - weightOf(without!).triangles
  }
  const placed = (thing: HouseObject) => {
    const group = buildObject(thing, lib, exampleHouse().scene)
    group.position.set(thing.position[0], 0, -thing.position[1])
    return group
  }
  const slat = { shape: 'box' as const, size: [0.1, 0.02, 1] as [number, number, number], surface: 'wood' }
  expect(shelled([slat])).toBe(12)
  expect(shelled([{ ...slat, repeat: { count: 6, step: [0.2, 0, 0] } }])).toBe(6 * 12)
  expect(shelled([{ ...slat, bevel: 0.005 }])).toBeGreaterThan(12)
  // A box in place of nothing, as everywhere.
  expect(shelled([])).toBeGreaterThan(0)
})

test('a fence of boxes stands on its terrace, and a net of cane hides nothing', () => {
  const at = (x: number): [number, number, number] => [x, 0, 0]
  const boxes = (parts: HouseObject['parts'], elevation = 0) => {
    const house = exampleHouse()
    house.objects = [{ id: 'thing', type: 'custom', position: [30, -30], rotation: 0, parts }]
    const outline = [[25, -35], [35, -35], [35, -25], [25, -25]] as [number, number][] // prettier-ignore
    house.scene.zones = [{ id: 'terrace', name: 'Terrace', outline, elevation, surface: 'paving' }]
    const [bare, all] = [{ ...house, objects: [] }, house].map((one) => buildShell(one, lib))
    return { all: all!, triangles: weightOf(all!).triangles - weightOf(bare!).triangles }
  }
  const post = { shape: 'box' as const, size: [0.1, 0.1, 1] as [number, number, number], surface: 'wood' }
  const { all } = boxes([{ ...post, repeat: { count: 3, step: [0.5, 0, 0] } }], 0.6)
  expect(under(all, [30.5, -30]).z).toBeCloseTo(1.6)
  const behind = (surface: string) => boxes([post, { ...post, size: [0.1, 0.4, 2], surface, at: at(0.1) }]).triangles
  // The face against the other one is not drawn, unless one sees through that.
  expect(behind('cane')).toBe(behind('wood') + 2)
})

test('plain colors are one mesh, but for ground that lies under other ground', () => {
  const zone = (id: string, half: number, surface: string) => {
    const outline = [[-half, -half], [half, -half], [half, half], [-half, half]] as [number, number][] // prettier-ignore
    return { id, name: id, outline, surface }
  }
  const house = exampleHouse()
  house.objects = []
  house.scene.zones = [zone('yard', 30, '#c8c0b4'), zone('path', 20, '#8d8b86')]
  const plain = (group: THREE.Object3D) =>
    meshes(group).flatMap(({ material }) => (/^[#@]/.test((material as THREE.Material).name) ? [material as THREE.Material] : [])) // prettier-ignore
  const alone = plain(buildShell(house, lib)).filter(({ polygonOffset }) => polygonOffset)
  expect(alone.map(({ name }) => name)).toEqual(['#c8c0b4'])
  const { group } = buildScenery(having(house, [-5, -5, 5, 5]), lib)
  const under = plain(group).filter(({ polygonOffset }) => polygonOffset)
  expect(under).toEqual(alone)
  expect(plain(group).filter(({ name }) => name.startsWith('#'))).toEqual(alone)
})

test('ways lie on the ground, all along and also where it rises', () => {
  const { group } = buildScenery({ ...grown, houses: [], trees: [] }, lib)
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
    const { group } = buildScenery(having(other, walls), lib)
    const { z, name } = under(group, grown.houses[0]!.at)
    expect(z).toBeGreaterThan(grown.houses[0]!.height + house.roofs[0]!.eaves)
    if (type !== 'flat') expect(name).toBe(house.roofs[0]!.surface)
  }
  // One with rooms beside each other, a terrace and a garden is built as it is, only its lawn is left out.
  const own = exampleHouse()
  const { group } = buildScenery(having(own, [0, 0, 6, 5]), lib)
  const { z } = under(group, grown.houses[0]!.at)
  expect(z).toBeGreaterThan(2)
  // Its own lawn is left out: one of the place, its edges and its blades.
  expect(meshes(group).filter(({ material }) => material === lib.get('grass'))).toHaveLength(1)
})

/** Its triangles as [x, y, z] of the house (z up), with the name of their material. */
const triangles = (group: THREE.Object3D) =>
  meshes(group).flatMap(({ geometry, material }) => {
    const { position, normal } = geometry.attributes
    const at = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) =>
      new THREE.Vector3().fromBufferAttribute(from, geometry.index ? geometry.index.getX(k) : k)
    return Array.from({ length: (geometry.index ?? position!).count / 3 }, (_, i) => {
      const [a, b, c] = [0, 1, 2].map((k) => at(position!, i * 3 + k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      const across = b.clone().sub(a).cross(c.clone().sub(a))
      return {
        name: (material as THREE.Material).name,
        points: [a, b, c].map(({ x, y, z }): [number, number, number] => [x, -z, y]),
        out: across.dot(at(normal!, i * 3)),
      }
    })
  })

test('a wall ends at a roof that begins below its floor, and never crosses itself', () => {
  const house = structuredClone(grown.houses[0]!.house)
  const [roof] = house.roofs
  // On the centre lines of the walls: at their outer face the slope is below the floor of the attic.
  roof!.rect = [roof!.rect[0] + 0.15, roof!.rect[1] + 0.15, roof!.rect[2] - 0.15, roof!.rect[3] - 0.15]
  for (const eaves of [roof!.eaves, roof!.eaves - 1]) {
    roof!.eaves = eaves
    const walls = triangles(buildShell({ ...house, objects: [] }, lib)).filter(({ name }) => /plaster|stone/.test(name))
    expect(walls.length).toBeGreaterThan(8)
    expect(walls.filter(({ out }) => out <= 0)).toEqual([])
  }
})

test('no shutter stands out of a roof', async () => {
  let shutters = 0
  const places = await Promise.all(
    [1, 2, 3].map((seed) =>
      grow({ seed, style: 'fachwerk', ground: { size: 160 }, village: { houses: 12 }, trees: 0 }),
    ),
  )
  for (const { house } of places.flatMap(({ houses }) => houses)) {
    const colors = new Set(
      house.floors.flatMap(({ walls }) => walls.flatMap((wall) => wall.openings)).map((o) => o.shutters),
    )
    const [{ rect, eaves, pitch, ridge }] = house.roofs as [House['roofs'][number]]
    const steep = Math.tan((pitch * Math.PI) / 180)
    for (const { name, points } of triangles(buildShell({ ...house, objects: [] }, lib))) {
      if (!colors.has(name)) continue
      shutters++
      for (const [x, y, z] of points) {
        const aside = ridge === 'y' ? Math.min(x - rect[0], rect[2] - x) : Math.min(y - rect[1], rect[3] - y)
        // In front of the eaves a wall is under the overhang.
        expect(z).toBeLessThan(eaves + Math.max(0, aside) * steep)
      }
    }
  }
  expect(shutters).toBeGreaterThan(500)
})

test('a door upstairs has no step down to the ground', () => {
  const house = structuredClone(grown.houses.find(({ house: { floors } }) => floors.length === 3)!.house)
  const stones = () =>
    triangles(buildShell({ ...house, objects: [] }, lib)).filter(
      ({ name, points }) => name === 'stone' && points.every(([, y]) => y < -0.16),
    ).length
  const before = stones()
  house.floors[1]!.walls[0]!.openings = [{ id: 'up', type: 'door', at: 2, width: 1, height: 2, sill: 0 }]
  expect(stones()).toBe(before)
})

test('bulbs and baubles outside keep their colors', () => {
  const [{ house, walls, at, height, rotation }] = grown.houses as [Grown['houses'][number]]
  const tree: HouseObject = { id: 'tree', type: 'christmastree', position: [-2, -2], rotation: 0, on: true }
  const own = meshes(buildShell({ ...house, objects: [tree] }, lib)).filter((one) => one instanceof THREE.InstancedMesh)
  const { group, dispose } = buildScenery(having({ ...house, objects: [tree] }, walls), lib)
  const copies = meshes(group).filter((one) => one instanceof THREE.InstancedMesh)
  expect(copies.length).toBe(own.length)
  expect(copies.length).toBeGreaterThan(1)
  for (const [i, one] of copies.entries())
    expect([...one.instanceColor!.array]).toEqual([...own[i]!.instanceColor!.array])
  // Where the tree is: turned with its house.
  const middle = new THREE.Vector3(-2 - (walls[0] + walls[2]) / 2, 0, 2 + (walls[1] + walls[3]) / 2)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), (rotation * Math.PI) / 180)
    .add(new THREE.Vector3(at[0], height, -at[1]))
  group.updateMatrixWorld(true)
  for (const one of copies) {
    const { x, z } = new THREE.Box3().setFromObject(one).getCenter(new THREE.Vector3())
    expect(Math.hypot(x - middle.x, z - middle.z)).toBeLessThan(0.3)
  }
  let gone = 0
  for (const one of copies) one.addEventListener('dispose', () => gone++)
  dispose()
  expect(gone).toBe(copies.length)
})

test('nothing a house has outside is left out', () => {
  const plain: House = { ...grown.houses[0]!.house, objects: [] }
  const [roof] = plain.roofs
  const names = (house: House) =>
    new Set(meshes(buildShell(house, lib)).map(({ material }) => (material as THREE.Material).name))
  const [x, y] = [(roof!.rect[0] + roof!.rect[2]) / 2 - 2, (roof!.rect[1] + roof!.rect[3]) / 2 - 2]
  const on = (item: 'solar' | 'skylight') =>
    names({
      ...plain,
      roofs: [{ ...roof!, items: [{ id: 'it', type: item, position: [x, y], size: [1, 1], surface: '#123456' }] }],
    })
  expect(on('solar')).toContain('#123456')
  expect(on('skylight')).toContain('#123456')
  const lit = names({ ...plain, roofs: [{ ...roof!, lights: '#ff0000' }] })
  expect([...lit].some((name) => name.startsWith('@glow'))).toBe(true)
  const outline: [number, number][] = [
    [-3, -3],
    [0, -3],
    [0, -1],
    [-3, -1],
  ]
  const terrace = { id: 'terrace', name: 'Terrace', outline, surface: 'marble' }
  expect(names({ ...plain, scene: { ...plain.scene, zones: [terrace] } })).toContain('marble')
  expect(names({ ...plain, roofs: [{ ...roof!, type: 'flat', surface: 'copper' }] })).toContain('copper')
})

/** What a ray from a side of the place meets first, all along a house. */
const seen = (group: THREE.Object3D, { at, height }: Grown['houses'][number]) => {
  group.updateMatrixWorld(true)
  const found: number[] = []
  for (let i = -3; i <= 3; i += 0.75)
    for (const up of [1.5, 4, 6.5]) {
      const from = new THREE.Vector3(at[0] + i, height + up, -at[1] + 30)
      const [hit] = new THREE.Raycaster(from, new THREE.Vector3(0, 0, -1)).intersectObject(group)
      found.push(hit?.distance ?? Infinity)
    }
  return found
}

for (const style of ['fachwerk', 'coast']) {
  test(`a house that is built apart stands where it was, and can be opened: ${style}`, async () => {
    const place = await grow({ seed: 3, style, ground: { size: 160, hills: 3 }, village: { houses: 6 }, trees: 0 })
    const one = place.houses[2]!
    const merged = buildScenery({ ...place, houses: [one] }, lib)
    const { group, apart, dispose } = buildScenery({ ...place, houses: [one] }, lib, { apart: [one.id, 'nowhere'] })
    expect([merged.apart.size, ...apart.keys()]).toEqual([0, one.id])
    const house = apart.get(one.id)!
    expect(house.parent).toBe(group)

    // As high, as wide, and its walls and roof where they were.
    expect(under(group, one.at).name).toBe(under(merged.group, one.at).name)
    expect(Math.abs(under(group, one.at).z - under(merged.group, one.at).z)).toBeLessThan(0.15)
    const [before, now] = [seen(merged.group, one), seen(group, one)]
    // Beside its gable there is nothing, with and without.
    expect(now.map(Number.isFinite)).toEqual(before.map(Number.isFinite))
    const off = now
      .flatMap((far, i) => (Number.isFinite(far) ? [Math.abs(far - before[i]!)] : []))
      .sort((a, b) => a - b)
    expect(off.length).toBeGreaterThan(12)
    // Panes lie deeper in a real wall.
    expect(off[Math.floor(off.length / 2)]!).toBeLessThan(0.05)
    expect(off.at(-1)!).toBeLessThan(0.6)

    // Everything has its id, and the lawn of the house isn't there.
    const ids = new Set<string>()
    house.traverse(({ userData }) => userData.id && ids.add(userData.id as string))
    const { floors, roofs, objects } = one.house
    const parts = [...floors.flatMap(({ walls }) => walls.flatMap((wall) => [wall, ...wall.openings])), ...roofs]
    for (const { id } of [...parts, ...objects]) expect([...ids]).toContain(id)
    expect(house.children.filter(({ userData }) => userData.kind === 'ground')).toEqual([])
    expect(house.getObjectsByProperty('isLight', true)).toEqual([])

    const door = floors[0]!.walls.flatMap(({ openings }) => openings).find(({ type }) => type === 'door')!
    expect(leafOf(house, door.id)!.object.rotation.y).toBe(0)

    let gone = 0
    const all = meshes(group)
    for (const { geometry } of all) geometry.addEventListener('dispose', () => gone++)
    // Also what the host has taken out by then.
    house.children.find(({ userData }) => userData.id === roofs[0]!.id)!.removeFromParent()
    dispose()
    expect(gone).toBe(all.length)
  })
}

test('a house apart reaches down to where the ground falls away', () => {
  const one = grown.houses[0]!
  const { apart } = buildScenery({ ...grown, houses: [one], trees: [] }, lib, { apart: [one.id] })
  const box = new THREE.Box3().setFromObject(apart.get(one.id)!)
  expect(box.min.y - one.height).toBeCloseTo(-0.7)
})

test('the points of a place take no more room than they need, and say the same', () => {
  const { group, dispose } = buildScenery(grown, lib)
  const merged = meshes(group).filter(({ geometry }) => geometry.attributes.normal?.normalized)
  const painted = merged.find(({ material }) => material === lib.get('@paint'))!
  // The linden shares its paint with the houses.
  expect(Object.keys(painted.geometry.attributes).sort()).toEqual(['color', 'foliage', 'normal', 'position'])
  expect(painted.geometry.attributes.foliage!.array.includes(1)).toBe(true)
  expect(painted.geometry.attributes.foliage!.array.includes(0)).toBe(true)
  const perPoint = Object.values(painted.geometry.attributes).reduce((sum, { array }) => sum + array.byteLength, 0)
  expect(perPoint / painted.geometry.attributes.position!.count).toBe(29)
  const facing = new THREE.Vector3()
  for (const { geometry } of merged) {
    const { normal } = geometry.attributes
    for (let i = 0; i < normal!.count; i += 97)
      expect(facing.fromBufferAttribute(normal!, i).length()).toBeCloseTo(1, 1)
  }
  dispose()
})

test('blocks that are not in the picture are not drawn, and all come back', () => {
  const { group, dispose } = buildScenery(grown, lib)
  group.updateMatrixWorld(true)
  const painted = meshes(group).find(
    (one) => one instanceof THREE.BatchedMesh && one.material === lib.get('@paint'),
  ) as THREE.BatchedMesh & { _multiDrawCounts: Int32Array; _multiDrawCount: number }
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 1000)
  const drawnFrom = (at: [number, number, number], to: [number, number, number]) => {
    camera.position.set(...at)
    camera.lookAt(...to)
    camera.updateMatrixWorld(true)
    painted.onBeforeRender({} as THREE.WebGLRenderer, new THREE.Scene(), camera, painted.geometry, painted.material as THREE.Material, null as never) // prettier-ignore
    return painted._multiDrawCounts.slice(0, painted._multiDrawCount).reduce((sum, count) => sum + count, 0)
  }
  const all = painted.geometry.attributes.position!.count
  expect(drawnFrom([0, 300, 1], [0, 0, 0])).toBe(all)
  const some = drawnFrom([0, 2, -40], [0, 2, -100])
  expect(some).toBeGreaterThan(0)
  expect(some).toBeLessThan(0.7 * all)
  expect(drawnFrom([0, 300, 0], [0, 600, 1])).toBe(0)
  expect(drawnFrom([0, 300, 1], [0, 0, 0])).toBe(all)
  dispose()
  // A host may do so twice.
  dispose()
})

test('ways merge by material for flat and raised streets', async () => {
  expect(grown.ways.length).toBeGreaterThan(2)
  const flatLand = atOnce(landSteps(grown, lib))
  expect(flatLand.filter(({ material }) => (material as THREE.Material).name === 'gravel')).toHaveLength(1)
  for (const mesh of flatLand) mesh.geometry.dispose()

  const hill = await grow({
    seed: 1,
    style: 'coast',
    climate: 'mediterranean',
    layout: { kind: 'hill-town', houses: 30 },
  })
  expect(hill.ways.filter((way) => way.levels).length).toBeGreaterThan(10)
  const hillLand = atOnce(landSteps(hill, lib))
  expect(hillLand.length).toBeLessThanOrEqual(8)
  for (const mesh of hillLand) mesh.geometry.dispose()
})

test('bulbs and baubles across many houses combine into one instanced mesh per shape and material', () => {
  const houses = grown.houses.slice(0, 6).map((one, i) => ({
    ...one,
    house: {
      ...one.house,
      objects: [
        {
          id: `tree-${i}`,
          type: 'christmastree' as const,
          position: [-2, -2] as [number, number],
          rotation: i * 45,
          size: [1.4, 1.4, 2.2 + (i % 3) * 0.4] as [number, number, number],
          on: true,
        },
      ],
    },
  }))
  const { group, dispose } = buildScenery({ ...grown, houses, trees: [] }, lib)
  const copies = meshes(group).filter((one) => one instanceof THREE.InstancedMesh)
  expect(copies).toHaveLength(2)
  const totalInstances = copies.reduce((sum, one) => sum + one.count, 0)
  expect(totalInstances).toBeGreaterThan(600)
  dispose()
})

test('lindensOf ignores position and rotation in its cache key', () => {
  const moved: Grown = {
    ...grown,
    trees: grown.trees.map((tree) =>
      tree.kind === 'linden' ? { ...tree, at: [tree.at[0] + 10, tree.at[1] - 5], rotation: tree.rotation + 73 } : tree,
    ),
  }
  const [before, after] = [lindensOf(grown, lib), lindensOf(moved, lib)]
  expect(before.length).toBeGreaterThan(0)
  expect(after.map(({ key }) => key)).toEqual(before.map(({ key }) => key))
})
