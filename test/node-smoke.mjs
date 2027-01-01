// The built package in Node, as a server has it: `bun run build` first.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { MaterialLibrary, buildObject, buildScenery, buildStructure, loadModel } from '../dist/build/index.js'
import { createTools, systemPrompt } from '../dist/agent/index.js'
import { exampleHouse } from '../dist/example.js'
import { GERMAN } from '../dist/de.js'
import { growScenery, sceneryDigest, sceneryMermaid } from '../dist/scenery/index.js'
import { HouseStore, houseCanvas, houseDigest, houseMermaid, names, planSheet, validateHouse } from '../dist/index.js'

test('a house is checked, drawn and named', () => {
  const house = exampleHouse()
  assert.deepEqual(validateHouse(house), [])
  assert.match(planSheet(house, house.floors[0], 'Plan').svg, /^<svg /)
  assert.match(houseDigest(house), /^House: Garden house/)
  assert.match(houseMermaid(house), /^flowchart LR\n/)
  assert.ok(JSON.parse(houseCanvas(house)).nodes.length > 0)
  assert.equal(names(house, GERMAN).get('front-door') !== names(house).get('front-door'), true)
})

test('an agent changes it, without a picture', async () => {
  const store = new HouseStore({ original: exampleHouse() })
  const run = createTools(store).find((tool) => tool.name === 'run')
  await run.handler({ label: 'Lamp', code: 'add("floorlamp", {id: "lamp", room: "room"})' })
  assert.ok(store.house.objects.some((object) => object.id === 'lamp'))
  assert.match(systemPrompt(store.house), /Garden house/)
})

test('three.js objects are built without a page', () => {
  const house = exampleHouse()
  const materials = new MaterialLibrary(house)
  assert.ok(buildStructure(house, 'outside', materials).children.length > 0)
  for (const object of house.objects) assert.ok(buildObject(object, materials, house.scene).children.length > 0)
  materials.dispose()
})

const scenery = {
  seed: 7,
  style: 'fachwerk',
  ground: { hills: 9 },
  village: { houses: 40, ways: ['Mill Lane', 'Church Way', 'Long Street'] },
}

test('a finished 3D model is read without a page, in plain colors', async () => {
  const picture = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  )
  const bin = Buffer.concat([
    Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer),
    picture,
    Buffer.alloc(2),
  ])
  const json = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1], baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }],
    images: [{ bufferView: 1, mimeType: 'image/png' }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [
      { buffer: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: picture.length },
    ],
    buffers: [{ byteLength: bin.length }],
  }
  const words = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4))
  const numbers = (...list) => Buffer.from(new Uint32Array(list).buffer)
  const head = numbers(0x46546c67, 2, 28 + words.length + bin.length, words.length, 0x4e4f534a)
  // Small buffers of Node lie in one large one that has other things in it.
  const model = await loadModel(Buffer.concat([head, words, numbers(bin.length, 0x004e4942), bin]))
  const colors = []
  model.traverse(({ material }) => material && colors.push(material.color.getHexString()))
  assert.deepEqual(colors, ['ff0000'])
})

test('a village is built without a page', async () => {
  const materials = new MaterialLibrary()
  const { grown } = await growScenery(scenery)
  assert.match(sceneryDigest(grown), /^Scenery: fachwerk/)
  assert.match(sceneryMermaid(grown), /^flowchart LR\n/)
  const { group, dispose } = buildScenery(grown, materials)
  assert.ok(group.children.length > 5 && group.children.length < 36)
  dispose()
  materials.dispose()
})

// One that is built in, and of those that are programs four that reckon most with angles. The last has all water there is.
const SOME = ['fachwerk', 'tents', 'log', 'festival', 'crooked']
const dry = SOME.map((style) => ({ ...scenery, style, water: 'none' }))
const wet = { ...scenery, village: { houses: 20 }, water: { sea: true, river: true, lake: true } }
for (const place of [...dry, wet])
  test(`the same file is the same place in Node and in Bun, whose sines differ: ${place === wet ? 'with water' : place.style}`, async () => {
    const entry = new URL('../dist/scenery/index.js', import.meta.url).href
    const given = JSON.stringify(place)
    const code = `import { growScenery } from '${entry}'
    import { createHash } from 'node:crypto'
    const { grown } = await growScenery(${given}, { timeout: 60000 })
    console.log(createHash('sha256').update(JSON.stringify(grown)).digest('hex'))`
    const { grown } = await growScenery(JSON.parse(given), { timeout: 60000 })
    assert.equal(grown.houses.length, place.village.houses)
    assert.equal(grown.water?.waters.length, place === wet ? 3 : undefined)
    const here = createHash('sha256').update(JSON.stringify(grown)).digest('hex')
    assert.equal(execFileSync('bun', ['-e', code], { encoding: 'utf8' }).trim(), here)
  })
