import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary } from '../src/build/index.js'
import { paintLeaves } from '../src/build/leaves.js'
import { chance } from '../src/scenery/dice.js'
import { Branches, slots } from '../src/build/scenery/branches.js'
import { fronds } from '../src/build/scenery/shoots.js'
import { buildTrees } from '../src/build/scenery/trees.js'
import type { Materials } from '../src/build/types.js'
import {
  checkScenery,
  describeScenery,
  growScenery,
  type Grown,
  type Scenery,
  type TreesSaid,
} from '../src/scenery/index.js'

const file = (trees: number | TreesSaid, more: Partial<Scenery> = {}): Scenery => ({
  seed: 3,
  style: 'fachwerk',
  ground: { size: 160 },
  village: { houses: 3 },
  outside: 'none',
  trees,
  ...more,
})
const grow = async (scenery: Scenery): Promise<Grown> => {
  const { grown, problems } = await growScenery(scenery)
  if (!grown) throw new Error(problems.map(({ message }) => message).join('\n'))
  return grown
}
const lib = new MaterialLibrary()
const plain: Materials = { get: (s) => lib.get(s), glass: (lit) => lib.glass(lit), glow: (c, i) => lib.glow(c, i) }
const instanced = (grown: Grown, materials: Materials = lib) =>
  buildScenery(grown, materials).group.children.filter((one) => one instanceof THREE.InstancedMesh)
const crownsOf = (grown: Grown) => instanced(grown).filter(({ material }) => material === lib.leaves().material)
const messages = (trees: unknown) => checkScenery(file(trees as number)).map(({ message }) => message)
const simple = await grow(file(30))
const leafy = await grow(file({ count: 30, kind: 'leafy' }))

describe('the trees of a place', () => {
  test('may be a number or fields, and what is usual says nothing', async () => {
    expect(simple.foliage).toBeUndefined()
    expect(await grow(file({ count: 30, kind: 'simple', season: 'summer' }))).toEqual(simple)
    expect(await grow(file({}))).toEqual(await grow({ ...file(0), trees: undefined }))
  })

  test('stand where they stood, however they look', () => {
    expect(leafy).toEqual({ ...simple, foliage: { kind: 'leafy' } })
  })

  test('are refused with the right words', () => {
    expect(messages({ count: 900, kind: 'oak', season: 'fall' })).toEqual([
      'trees: count must be a whole number from 0 to 400, got 900',
      'trees: kind must be "simple" or "leafy", got "oak"',
      'trees: season must be "spring", "summer" or "autumn", got "fall"',
    ])
    expect(messages(900)).toEqual(['trees must be a whole number from 0 to 400, got 900'])
    expect(messages('many')[0]).toContain('{ count: 60, kind: leafy }')
  })
})

describe('leafy trees', () => {
  test('palm fronds face upward on both sides of the spine', () => {
    for (const close of [false, true]) {
      const wood = new Branches()
      fronds({
        root: new THREE.Vector3(),
        angle: 0,
        height: 8,
        start: 5,
        trunk: 0.25,
        radius: 2.5,
        wood,
        timber: wood,
        leaves: new THREE.Color('#2d5a27'),
        bark: new THREE.Color('#6b4e38'),
        roll: () => 0.5,
        close,
        bare: false,
        snow: false,
      })
      let down = 0
      const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
      for (let i = 0; i < wood.faces.length; i += 3) {
        const [p, q, r] = [wood.faces[i]!, wood.faces[i + 1]!, wood.faces[i + 2]!]
        if (wood.colors[p * 3]! > 0.3) continue
        a.set(wood.positions[p * 3]!, wood.positions[p * 3 + 1]!, wood.positions[p * 3 + 2]!)
        b.set(wood.positions[q * 3]!, wood.positions[q * 3 + 1]!, wood.positions[q * 3 + 2]!)
        c.set(wood.positions[r * 3]!, wood.positions[r * 3 + 1]!, wood.positions[r * 3 + 2]!)
        const n = b.sub(a).cross(c.sub(a))
        if (Math.abs(n.y) > 0.5 * n.length() && n.y < 0) down++
      }
      expect(down).toBe(0)
    }
  })

  test('are each drawn once, with a crown and wood', () => {
    const crowns = crownsOf(leafy)
    expect(crowns.reduce((sum, { count }) => sum + count, 0)).toBe(leafy.trees.length)
    for (const crown of crowns) {
      expect(crown.customDepthMaterial).toBe(lib.leaves().depth)
      const cards = crown.geometry.index!.count / 6
      expect(cards).toBeGreaterThan(150)
      expect(cards).toBeLessThan(600)
      // All corners of a card are at its middle, and the sphere around the crown has room for them.
      const { position, corner } = crown.geometry.attributes
      expect(corner!.count).toBe(position!.count)
      expect(crown.geometry.boundingSphere!.radius).toBeGreaterThan(2)
    }
    expect(crownsOf(simple)).toHaveLength(0)
  })

  test('keep their shapes and colors when there are more of them', async () => {
    const looks = (grown: Grown) => {
      const matrix = new THREE.Matrix4()
      const color = new THREE.Color()
      return crownsOf(grown).flatMap((crown) =>
        Array.from({ length: crown.count }, (_, i) => {
          crown.getMatrixAt(i, matrix)
          crown.getColorAt(i, color)
          return `${matrix.elements.map((n) => n.toFixed(3))} ${color.getHexString()} ${crown.geometry.index!.count}`
        }),
      )
    }
    const more = new Set(looks(await grow(file({ count: 45, kind: 'leafy' }))))
    for (const look of looks(leafy)) expect(more.has(look)).toBe(true)
  })

  test('are simple ones for a host that has no leaves, and bare in snow', async () => {
    const trianglesOf = (grown: Grown) => instanced(grown, plain).map(({ geometry }) => geometry.attributes.position!.count) // prettier-ignore
    expect(trianglesOf(leafy)).toEqual(trianglesOf(simple))
    const snowy = file({ count: 30, kind: 'leafy', season: 'autumn' }, { ground: { size: 160, kind: 'snow' } })
    const winter = await grow(snowy)
    expect(crownsOf(winter)).toHaveLength(0)
    expect(describeScenery(winter)).not.toContain('autumn')
  })

  test('autumn colors those with leaves, not the firs, and is told', async () => {
    const reds = (grown: Grown) =>
      crownsOf(grown).map((crown) => {
        const color = new THREE.Color()
        crown.getColorAt(0, color)
        return color.r
      })
    const autumn = await grow(file({ count: 30, kind: 'leafy', season: 'autumn' }))
    expect(Math.max(...reds(autumn))).toBeGreaterThan(2 * Math.max(...reds(leafy)))
    expect(describeScenery(autumn)).toContain('It is autumn')
    expect(describeScenery(leafy)).not.toContain('autumn')
  })

  test('their picture has leaves in all four sprays, and nothing at its rim', () => {
    const { data, side } = paintLeaves()
    const filled = [0, 0, 0, 0]
    let rim = 0
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        const alpha = data[(y * side + x) * 4 + 3]!
        if (alpha > 128) filled[Math.floor((2 * y) / side) * 2 + Math.floor((2 * x) / side)]!++
        if (x % (side / 2) === 0 || y % (side / 2) === 0) rim = Math.max(rim, alpha)
      }
    for (const count of filled) expect(count / (side / 2) ** 2).toBeGreaterThan(0.3)
    expect(rim).toBe(0)
  })
})

test('shoots cover each height band and sector once, with a seeded order', () => {
  const spread = (seed: number) => slots(8, (i) => chance(seed, i))
  const bands = [0, 1, 2, 3, 4, 5, 6, 7]
  const sectors = (seed: number) => spread(seed).map(({ angle }) => Math.floor(angle / 45))
  expect(spread(3).map(({ t }) => Math.floor(t * 8))).toEqual(bands)
  expect(sectors(3).sort()).toEqual(bands)
  expect(sectors(3)).not.toEqual(sectors(4))
  expect(spread(3)).toEqual(spread(3))
})

test('bark meets itself on a taper and keeps its scale along a bend', () => {
  const wood = new Branches(true)
  const color = new THREE.Color('#65503d')
  const root = new THREE.Vector3()
  const fork = new THREE.Vector3(0, 3, 0)
  const tip = new THREE.Vector3(3, 7, 0)
  wood.stem(
    [
      [root, 0.34],
      [fork, 0.19],
      [tip, 0.04],
    ],
    color,
    6,
  )
  wood.limb(fork, tip, 0.05, 0.02, color, 5)
  const { position, normal, uv } = wood.mesh(lib.bark()).geometry.attributes
  expect(uv!.count).toBe(position!.count)
  for (const [first, last, width, length] of [
    [0, 6, 2.1, 0],
    [7, 13, 2.1, 3],
    [14, 20, 2.1, 8],
    [21, 26, 0.7, 0],
    [27, 32, 0.7, 5],
  ] as const) {
    for (const data of [position!, normal!]) {
      expect(new THREE.Vector3().fromBufferAttribute(data, first)).toEqual(
        new THREE.Vector3().fromBufferAttribute(data, last),
      )
    }
    expect(uv!.getX(first)).toBe(0)
    expect(uv!.getX(last)).toBeCloseTo(width)
    expect(uv!.getY(last)).toBeCloseTo(length)
  }
})

test('leafy trees keep only distant trunks in the untextured instances', () => {
  const tree = { ...leafy.trees[0]!, kind: 'round' as const }
  const place = { ...leafy, trees: [tree, { ...tree, at: [100, 100] as [number, number] }] }
  const meshes = buildTrees(place, lib, tree.at)
  const trunks = meshes.find((mesh) => mesh.material === lib.get('@paint')) as THREE.InstancedMesh
  expect(trunks.count).toBe(1)
  const host = { ...plain, leaves: () => lib.leaves() }
  const painted = buildTrees(place, host, tree.at).find(
    (mesh) => mesh.material === lib.get('@paint'),
  ) as THREE.InstancedMesh
  expect(painted.count).toBe(2)
  expect(meshes.filter((mesh) => mesh.material === lib.bark())).toHaveLength(1)
  expect(buildTrees(place, lib, false).some((mesh) => mesh.material === lib.bark())).toBe(false)
})
