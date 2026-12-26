// The built package in Node, as a server has it: `bun run build` first.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MaterialLibrary, buildObject, buildStructure } from '../dist/build/index.js'
import { createTools, systemPrompt } from '../dist/agent/index.js'
import { exampleHouse } from '../dist/example.js'
import { GERMAN } from '../dist/de.js'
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
