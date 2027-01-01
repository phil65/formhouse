import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { MaterialLibrary, PAINT } from '../src/build/index.js'
import { buildTrees } from '../src/build/scenery/trees.js'
import type { Materials } from '../src/build/types.js'
import { farFrom, seenFrom } from '../src/scenery/box.js'
import { nearestOn } from '../src/scenery/ground.js'
import {
  checkScenery,
  CLIMATES,
  depthAt,
  growScenery,
  type Grown,
  type Scenery,
  SCENERY_SCHEMA,
  SPECIES,
} from '../src/scenery/index.js'

const file: Scenery = {
  style: 'fachwerk',
  village: { houses: 12 },
  ground: { size: 240, hills: 15 },
  water: 'river',
  climate: 'temperate',
  seed: 7,
}

async function grow(more: Partial<Scenery> = {}): Promise<Grown> {
  const { grown, problems } = await growScenery({ ...file, ...more })
  if (!grown) throw new Error(problems.map((p) => p.message).join('\n'))
  return grown
}

test('the schema and the checks know the planting words and reject empty or unusable mixes', () => {
  const { properties } = SCENERY_SCHEMA as { properties: Record<string, unknown> }
  expect(properties.climate).toMatchObject({ enum: CLIMATES })
  const paths = (more: object) =>
    checkScenery({ style: 'fachwerk', village: { houses: 0 }, ...more }).map((p) => p.path.join('.'))
  expect(
    paths({
      climate: 'cold',
      trees: { single: -1, shrubs: 3, orchard: 'apple', square: 'big', brush: 'grass' },
    }).sort(),
  ).toEqual(['climate', 'trees.brush', 'trees.orchard', 'trees.shrubs', 'trees.single', 'trees.square'])
  for (const species of [{}, { pine: 1 }, { oak: 0 }, { oak: 101 }, { oak: NaN }, [], 'constructor']) {
    expect(paths({ trees: { species } })).toEqual(['trees.species'])
  }
  for (const species of SPECIES) expect(paths({ trees: { species }, outside: { avenue: species } })).toEqual([])
})

const village = await grow()
test('willows by water, spruce on slopes, shelter by walls and planted rows', async () => {
  const { trees, houses, outside, water } = village
  expect(trees.every((t) => depthAt(village, t.at) === 0)).toBe(true)
  const willows = trees.filter((t) => t.species === 'willow')
  expect(willows.length).toBeGreaterThan(0)
  expect(willows.every((t) => nearestOn(water!.waters[0]!.line!, t.at).far < 24)).toBe(true)
  expect(trees.some((t) => t.species === 'spruce')).toBe(true)
  const level = await grow({ ground: { size: 240 }, water: 'none' })
  expect(level.trees.some((t) => t.species === 'spruce' || t.species === 'willow')).toBe(false)
  expect(trees.some((t) => t.brush === 'fern' && houses.some((h) => farFrom(h, t.at) < 1.1))).toBe(true)
  const rows = trees.filter((t) => t.field)
  expect(rows.length).toBeGreaterThan(3)
  const field = outside!.fields.find((f) => f.id === rows[0]!.field)!
  expect(rows.every((t) => t.species === 'cherry' && farFrom(field, t.at) === 0)).toBe(true)
  const columns = new Set(rows.map((t) => Math.round(seenFrom(field, t.at)[0] * 10)))
  expect(columns.size).toBeGreaterThan(1)
  expect(columns.size).toBeLessThan(rows.length)
})

test('the climate tints grass and leaves sand and snow alone', async () => {
  const small = { village: { houses: 0 }, ground: { size: 120 }, water: 'none', outside: 'none', trees: 0 } as const
  const summer = await grow(small)
  const autumn = await grow({ ...small, trees: { count: 0, season: 'autumn' } })
  expect(summer.ground.color).toBeDefined()
  expect(autumn.ground.color).not.toBe(summer.ground.color)
  for (const kind of ['desert', 'snow'] as const) {
    const place = await grow({ ...small, ground: { kind, size: 120 } })
    expect(place.ground.color).toBeUndefined()
  }
})

test('each explicit choice wins, and the season moves nothing', async () => {
  const changed: Scenery = { ...file, ground: { ...file.ground, color: '#bfa052' }, outside: { avenue: 'birch' } }
  const trees = {
    species: { olive: 3, oak: 1 },
    count: 120,
    square: 'maple',
    shrubs: 0,
    orchard: 'none',
    single: 1,
  } as const
  const summer = await grow({ ...changed, trees })
  expect(summer.houses).toEqual(village.houses)
  expect(summer.ground.color).toBe('#bfa052')
  expect(summer.trees[0]!.species).toBe('maple')
  expect(summer.trees.some((t) => t.way)).toBe(true)
  expect(
    summer.trees.slice(1).every((t) => (t.way ? t.species === 'birch' : ['olive', 'oak'].includes(t.species!))),
  ).toBe(true)
  const autumn = await grow({ ...changed, trees: { ...trees, season: 'autumn' } })
  expect(autumn.trees).toEqual(summer.trees)
  const plain = await grow({
    climate: undefined,
    trees: { species: 'oak', square: 'none', count: 30 },
    outside: 'none',
  })
  expect(plain.trees).toHaveLength(30)
  expect(plain.trees.every((t) => t.species === 'oak' && !(t.at[0] === 2.5 && t.at[1] === 1.5))).toBe(true)
  expect((await grow({ trees: 0, outside: 'none' })).trees).toEqual([])
})

const lib = new MaterialLibrary()
const cost = (all: THREE.Mesh[]) =>
  all.reduce(
    (sum, m) =>
      sum +
      ((m.geometry.index?.count ?? m.geometry.attributes.position!.count) / 3) *
        (m instanceof THREE.InstancedMesh ? m.count : 1),
    0,
  )
test('every species grows in two levels and only the nearest eight get the extra detail', () => {
  for (const species of SPECIES) {
    const tree = { ...village.trees[0]!, species }
    const one = { ...village, trees: [tree] }
    const far = buildTrees(one, lib, false)
    const close = buildTrees(one, lib, tree.at)
    expect(cost(close)).toBeGreaterThan(cost(far))
    expect(cost(buildTrees(one, lib, [90, 90]))).toBe(cost(far))
    expect(close.every((m) => m.geometry.attributes.position!.array.every(Number.isFinite))).toBe(true)
    const another = buildTrees({ ...one, seed: 42 }, lib, false)
    expect(another[0]!.geometry.attributes.position!.array).not.toEqual(far[0]!.geometry.attributes.position!.array)
  }
  const tree = { ...village.trees[0]!, species: 'cherry' as const }
  const some = (n: number) => buildTrees({ ...village, trees: Array.from({ length: n }, () => ({ ...tree })) }, lib)
  expect(cost(some(9)) - cost(some(8))).toBe(cost(buildTrees({ ...village, trees: [tree] }, lib, false)))
})

test('the flowers, autumn and winter use the same tree', () => {
  const tree = { ...village.trees[0]!, species: 'cherry' as const }
  const at = (season: 'spring' | 'summer' | 'autumn') =>
    buildTrees({ ...village, trees: [tree], foliage: season === 'summer' ? undefined : { season } }, lib)[1]!.geometry
      .attributes
  expect(at('spring').position!.array).toEqual(at('summer').position!.array)
  expect(at('spring').color!.array).not.toEqual(at('summer').color!.array)
  expect(at('autumn').color!.array).not.toEqual(at('summer').color!.array)
  expect(buildTrees({ ...village, trees: [tree], ground: { ...village.ground, kind: 'snow' } }, lib)).toHaveLength(1)
})

test('two hundred trees stay within the cost of leafy trees', async () => {
  const town = { village: { houses: 20 }, water: 'none', ground: { size: 240 }, outside: 'none' } as const
  const leafy = buildTrees(await grow({ ...town, climate: undefined, trees: { kind: 'leafy', count: 200 } }), lib)
  for (const climate of CLIMATES) {
    const grown = await grow({ ...town, climate, trees: 200 })
    expect(grown.trees).toHaveLength(200)
    const trees = buildTrees(grown, lib)
    expect(trees.length).toBeLessThanOrEqual(3)
    expect(cost(trees)).toBeLessThan(cost(leafy))
  }
})

test('nearby trees share one bark mesh and distant wood stays untextured', () => {
  const trees = (['oak', 'birch', 'spruce'] as const).map((species) => ({ ...village.trees[0]!, species }))
  const place = { ...village, trees }
  const far = buildTrees(place, lib, false)
  expect(far).toHaveLength(1)
  expect(far[0]!.geometry.hasAttribute('uv')).toBe(false)
  const near = buildTrees(place, lib, trees[0]!.at)
  const bark = lib.bark() as THREE.MeshStandardMaterial
  const trunks = near.filter((m) => m.material === bark)
  expect(trunks).toHaveLength(1)
  expect(bark.map).toBe((lib.get('bark') as THREE.MeshStandardMaterial).map)
  expect(bark.normalMap).toBeTruthy()
  expect(bark.vertexColors).toBe(true)
  const { position, uv, color } = trunks[0]!.geometry.attributes
  expect(uv!.count).toBe(position!.count)
  expect(color!.array.some((n) => n > 0.7)).toBe(true)
  expect(color!.array.some((n) => n < 0.1)).toBe(true)
})

test('a host without bark keeps nearby wood in the painted mesh with its species color', () => {
  const plain: Materials = {
    get(surface) {
      expect(surface).toBe(PAINT)
      return lib.get(surface)
    },
    glass: (lit) => lib.glass(lit),
    glow: (color, intensity) => lib.glow(color, intensity),
  }
  for (const species of ['oak', 'birch'] as const) {
    const tree = { ...village.trees[0]!, species }
    const place = { ...village, trees: [tree] }
    const far = buildTrees(place, plain, false)
    const near = buildTrees(place, plain, tree.at)
    expect(near).toHaveLength(1)
    expect(near[0]!.material).toBe(lib.get(PAINT))
    expect(near[0]!.geometry.hasAttribute('uv')).toBe(false)
    expect(cost(near)).toBeGreaterThan(cost(far))
    const trunk = (mesh: THREE.Mesh) => mesh.geometry.attributes.color!.array.slice(0, 3)
    expect(trunk(near[0]!)).toEqual(trunk(far[0]!))
  }
})
