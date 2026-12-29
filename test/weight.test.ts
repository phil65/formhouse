/** How much there is to draw, and when an agent hears of it. */
import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { createTools, type ViewControl, type Weight, type Weights } from '../src/agent/tools'
import { weightOf } from '../src/build/weight'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { testHouse } from './house'

test('counts triangles as often as they are drawn, and each material of a mesh', () => {
  const group = new THREE.Group()
  const box = new THREE.BoxGeometry()
  const plain = new THREE.MeshBasicMaterial()
  group.add(new THREE.Mesh(box, plain))
  expect(weightOf(group)).toEqual({ meshes: 1, triangles: 12 })
  group.add(new THREE.InstancedMesh(box, plain, 10), new THREE.LineSegments(box))
  expect(weightOf(group)).toEqual({ meshes: 2, triangles: 132 })
  group.add(
    new THREE.Mesh(
      box.toNonIndexed(),
      Array.from({ length: 6 }, () => plain),
    ),
  )
  expect(weightOf(group)).toEqual({ meshes: 8, triangles: 144 })
})

/** Each thing of the house weighs what `of` says. */
function setup(of: (id: string, house: House) => Weight, rest: Partial<ViewControl> = {}) {
  const store = new HouseStore({ original: testHouse('en') })
  const weights = (): Weights => {
    const things = new Map(store.house.objects.map(({ id }) => [id, of(id, store.house)] as const))
    const sum = (key: keyof Weight) => [...things.values()].reduce((total, one) => total + one[key], 0)
    return { things, house: { meshes: sum('meshes'), triangles: sum('triangles') } }
  }
  const view: ViewControl = {
    current: () => ({ view: 'outside' }),
    selected: () => null,
    show: () => {},
    capture: async () => 'data:image/png;base64,AAAA',
    weights,
    ...rest,
  }
  const [run] = createTools(store, view)
  return async (code: string) =>
    ((await run!.handler({ label: 'x', code })) as { text?: string }[])
      .flatMap(({ text = '' }) => text.split('\n'))
      .filter((line) => line.includes('to draw'))
}

test('an ordinary change says nothing; a heavy thing is told once, with what to write instead', async () => {
  const run = setup((id) => (id === 'cat' ? { meshes: 300, triangles: 250_000 } : { meshes: 2, triangles: 1300 }))
  expect(await run('set("sofa", {at: [2.4, 5]})')).toEqual([])
  const [told, ...more] = await run('set("cat", {at: [2, 5]})')
  expect(more).toEqual([])
  expect(told).toStartWith('Heavy to draw: cat (300 meshes, 250,000 triangles): each finished `piece`')
  // The same weight at another place.
  expect(await run('set("cat", {at: [2.2, 5]})')).toEqual([])
})

test('a house that gets too heavy is told once, with what weighs most in it', async () => {
  let each = 700
  const run = setup((id) => (/chair/.test(id) ? { meshes: 2, triangles: each * 100 } : { meshes: 2, triangles: each }))
  expect(await run('set("sofa", {at: [2.4, 5]})')).toEqual([])
  each = 1400
  const [told, ...more] = await run('set("sofa", {at: [2.5, 5]})')
  expect(more).toEqual([])
  expect(told).toStartWith('The house is heavy to draw (')
  expect(told).toMatch(/most of it \d+ x chair \(/)
  expect(await run('set("sofa", {at: [2.4, 5]})')).toEqual([])
  // Lighter, and too heavy again.
  each = 100
  expect(await run('set("sofa", {at: [2.5, 5]})')).toEqual([])
  each = 1400
  expect(await run('set("sofa", {at: [2.4, 5]})')).toHaveLength(1)
})

test('without a count, or with one that fails, nothing is said', async () => {
  const heavy = () => ({ meshes: 9000, triangles: 9e6 })
  for (const weights of [
    undefined,
    () => undefined,
    () => {
      throw new Error('gone')
    },
  ])
    // prettier-ignore
    expect(await setup(heavy, { weights })('set("sofa", {at: [2.4, 5]})')).toEqual([])
})
