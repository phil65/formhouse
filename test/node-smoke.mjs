// The built package in Node, as a server has it: `bun run build` first.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { MaterialLibrary, buildObject, buildSetting, buildStructure } from '../dist/build/index.js'
import { createTools, systemPrompt } from '../dist/agent/index.js'
import { exampleHouse } from '../dist/example.js'
import { GERMAN } from '../dist/de.js'
import { growSetting } from '../dist/setting/index.js'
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

const setting = {
  seed: 7,
  style: 'fachwerk',
  ground: { hills: 9 },
  village: { houses: 40, ways: ['Mill Lane', 'Church Way', 'Long Street'] },
}

test('a village is built without a page', () => {
  const materials = new MaterialLibrary()
  const { group, dispose } = buildSetting(growSetting(setting), materials)
  assert.ok(group.children.length > 5 && group.children.length < 25)
  dispose()
  materials.dispose()
})

test('the same file is the same place in Node and in Bun, whose sines differ', () => {
  const entry = new URL('../dist/setting/index.js', import.meta.url).href
  const code = `import { growSetting } from '${entry}'
    import { createHash } from 'node:crypto'
    console.log(createHash('sha256').update(JSON.stringify(growSetting(${JSON.stringify(setting)}))).digest('hex'))`
  const here = createHash('sha256')
    .update(JSON.stringify(growSetting(setting)))
    .digest('hex')
  assert.equal(execFileSync('bun', ['-e', code], { encoding: 'utf8' }).trim(), here)
})
