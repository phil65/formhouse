// The built package in Node, as a server has it: `bun run build` first.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { MaterialLibrary, buildObject, buildScenery, buildStructure } from '../dist/build/index.js'
import { createTools, systemPrompt } from '../dist/agent/index.js'
import { exampleHouse } from '../dist/example.js'
import { GERMAN } from '../dist/de.js'
import { growScenery, STYLES } from '../dist/scenery/index.js'
import { HouseStore, names, planSheet, validateHouse } from '../dist/index.js'

test('a house is checked, drawn and named', () => {
  const house = exampleHouse()
  assert.deepEqual(validateHouse(house), [])
  assert.match(planSheet(house, house.floors[0], 'Plan').svg, /^<svg /)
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

test('a village is built without a page', async () => {
  const materials = new MaterialLibrary()
  const { group, dispose } = buildScenery((await growScenery(scenery)).grown, materials)
  assert.ok(group.children.length > 5 && group.children.length < 34)
  dispose()
  materials.dispose()
})

// One that is built in, and all that are programs. A slow machine has more time for these. The last has all water there is.
// The plots of these styles are wider than others: three ways have no room for 40.
const FEWER = { suburb: 30, downtown: 24, warehouse: 24 }
const housesOf = (style) => ({ ...scenery.village, houses: FEWER[style] ?? 40 })
const dry = STYLES.map((style) => ({ ...scenery, style, water: 'none', village: housesOf(style) }))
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
