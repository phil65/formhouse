import { expect, test } from 'bun:test'
import * as THREE from 'three'
import { buildScenery, MaterialLibrary, type Materials } from '../src/build/index.js'
import { rowsOf } from '../src/build/scenery/panes.js'
import { buildShell } from '../src/build/scenery/shell.js'
import { WINDOW, WindowMaterial } from '../src/build/windows.js'
import { darkness, type HouseObject, type Part } from '../src/index.js'
import { type Grown, growScenery, type Scenery } from '../src/scenery/index.js'

const grow = async (scenery: Scenery): Promise<Grown> => (await growScenery(scenery, { timeout: 60_000 })).grown!
const meshesIn = (group: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  group.traverse((node) => node instanceof THREE.Mesh && found.push(node))
  return found
}
const trianglesIn = (group: THREE.Object3D) =>
  meshesIn(group).reduce((sum, mesh) => {
    const { index, attributes } = mesh.geometry
    return sum + ((index ?? attributes.position!).count / 3) * (mesh instanceof THREE.InstancedMesh ? mesh.count : 1)
  }, 0)
/** What the windows of a place say about their light, one number for each corner. */
const lampsOf = (grown: Grown, lib: Materials) =>
  meshesIn(buildScenery(grown, lib).group).flatMap(({ geometry }) => {
    const list = geometry.getAttribute(WINDOW) as THREE.BufferAttribute | undefined
    return list ? Array.from({ length: list.count }, (_, i) => list.getW(i)) : []
  })

const village: Scenery = { seed: 3, style: 'fachwerk', village: { houses: 8 }, trees: 0, outside: 'none' }
const grown = await grow(village)

test('the same file has light in the same windows, another seed in others', async () => {
  const lib = new MaterialLibrary()
  const lamps = lampsOf(grown, lib)
  expect(lamps.length).toBeGreaterThan(300)
  expect(lampsOf(await grow(village), new MaterialLibrary())).toEqual(lamps)
  expect(lampsOf(await grow({ ...village, seed: 4 }), lib)).not.toEqual(lamps)
  // Some have light and some don't: it is there where the roll is below the share.
  const isLit = lamps.map((lamp) => (lamp % 1) * 100 < Math.floor(lamp))
  const share = isLit.filter(Boolean).length / lamps.length
  expect(share).toBeGreaterThan(0.15)
  expect(share).toBeLessThan(0.8)
})

test('two houses that are alike have light in different windows', () => {
  const [first] = grown.houses
  const twice = { ...grown, houses: [first!, { ...first!, id: 'other', at: [40, 40] as [number, number] }] }
  const lamps = lampsOf(twice, new MaterialLibrary())
  const half = lamps.length / 2
  expect(lamps.slice(0, half)).not.toEqual(lamps.slice(half))
  expect(lamps.slice(0, half).map(Math.floor)).toEqual(lamps.slice(half).map(Math.floor))
})

test('one number drives all of them, and nothing is built again', () => {
  const lib = new MaterialLibrary()
  const windows = meshesIn(buildScenery(grown, lib).group).filter(({ material }) => material instanceof WindowMaterial)
  expect(windows).toHaveLength(1)
  const material = windows[0]!.material as WindowMaterial
  const [key, version] = [material.customProgramCacheKey(), material.version]
  expect(material.dark.value).toBe(0)
  for (const dark of [0.25, 0.8, 1]) {
    lib.darkness = dark
    expect(material.dark.value).toBe(dark)
  }
  lib.darkness = 7
  expect(lib.darkness).toBe(1)
  expect([material.customProgramCacheKey(), material.version]).toEqual([key, version])
  // Copies follow as well.
  const copy = material.clone()
  lib.darkness = 0.5
  expect(copy.dark.value).toBe(0.5)
})

test('without a word it follows the time of day of the house', () => {
  const { house } = grown.houses[0]!
  const at = (time: 'day' | 'evening' | 'night') => ({ ...house, scene: { ...house.scene, time } })
  const lib = new MaterialLibrary(at('evening'))
  expect(lib.darkness).toBeGreaterThan(0.3)
  lib.setHouse(at('day'))
  expect(lib.darkness).toBe(0)
  lib.darkness = 0.4
  lib.setHouse(at('night'))
  expect(lib.darkness).toBe(0.4)
})

test('the darkness of a sun goes from 0 to 1 over the evening', () => {
  const hours = [12, 19, 20, 20.5, 21, 21.5, 22, 23].map((hour) => darkness({ month: 6, hour }))
  expect(hours[0]).toBe(0)
  expect(hours.at(-1)).toBe(1)
  expect(hours).toEqual(hours.toSorted((a, b) => a - b))
})

test('panes in frames of their own light up, too, in a house whose shape is no plain block', async () => {
  const timber = await grow({ ...village, style: 'timber', village: { houses: 3 } })
  expect(lampsOf(timber, new MaterialLibrary()).length).toBeGreaterThan(50)
})

test('a host whose materials know no such windows gets them built, and dark', () => {
  const lib = new MaterialLibrary()
  const plain: Materials = {
    get: (surface) => lib.get(surface),
    glass: (lit) => lib.glass(lit),
    glow: (color, intensity) => lib.glow(color, intensity),
  }
  const { group } = buildScenery(grown, plain)
  expect(meshesIn(group).some(({ geometry }) => geometry.hasAttribute(WINDOW))).toBe(false)
  // The same without the grass, which only the library has.
  const bare: Materials = new MaterialLibrary()
  bare.blades = undefined
  bare.creeping = undefined
  expect(trianglesIn(group)).toBeGreaterThan(trianglesIn(buildScenery(grown, bare).group))
})

test('a material of a host gets what the points say, of whatever class it is', () => {
  const lib = new MaterialLibrary()
  const windows = new THREE.MeshBasicMaterial()
  const own: Materials = {
    get: (surface) => lib.get(surface),
    glass: (lit) => lib.glass(lit),
    glow: (color, intensity) => lib.glow(color, intensity),
    windows: () => windows,
  }
  const meshes = meshesIn(buildScenery(grown, own).group).filter(({ material }) => material === windows)
  expect(meshes).toHaveLength(1)
  expect(lampsOf(grown, own)).toEqual(lampsOf(grown, lib))
})

test('a niche in a box before a house is there', () => {
  const { house } = grown.houses[0]!
  const pier = (more: Partial<Part>): HouseObject => ({
    id: 'pier',
    type: 'custom',
    position: [0, -20],
    rotation: 0,
    parts: [{ shape: 'box', size: [1, 0.5, 2], ...more }],
  })
  const shell = (more: Partial<Part>) =>
    trianglesIn(buildShell({ ...house, objects: [...house.objects, pier(more)] }, new MaterialLibrary()))
  expect(shell({ cut: [{ shape: 'box', size: [0.5, 0.2, 1], at: [0, -0.2, 0.5] }] })).toBeGreaterThan(shell({}))
})

test('no strip of glass is lost between bands, however low it is', () => {
  const pane: Part = { shape: 'box', size: [2, 0.04, 3], at: [0, 0, 0] }
  const band: Part = { shape: 'box', size: [2, 0.1, 0.3], at: [0, -0.05, 0.08] }
  const rows = rowsOf(pane, [pane, band]).map(({ z }) => z.map((n) => Math.round(n * 100) / 100))
  expect(rows).toEqual([[0, 0.08], [0.38, 3]]) // prettier-ignore
})

test('a full downtown is far fewer triangles than windows with frames were', async () => {
  const { houses, plots, ...rest } = await grow({ seed: 7, style: 'downtown', city: {} })
  expect(houses).toHaveLength(plots.length)
  const { group } = buildScenery({ ...rest, plots, houses }, new MaterialLibrary())
  // They were 810,000 without anything beyond the last ways, and are some 640,000 with that.
  expect(trianglesIn(group)).toBeLessThan(680_000)
  expect(meshesIn(group).length).toBeLessThan(115)
}, 60_000)
