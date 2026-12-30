/* eslint-disable @typescript-eslint/no-explicit-any -- tool results and schemas have no fixed type */
import { expect, test } from 'bun:test'
import example from './house.json'
import { cabinetTools } from '../src/agent/cabinet'
import { systemPrompt } from '../src/agent/prompt'
import { describeHouse } from '../src/agent/text'
import { type ViewTarget, createTools } from '../src/agent/tools'
import { Memory } from './memory'
import { CATALOG } from '../src/house/catalog'
import { Furniture } from '../src/house/furniture'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'

const original = example as unknown as House
const materials = { brick: 'red bricks', planks: '' }

function setup(active = () => true) {
  const furniture = new Furniture(new Memory())
  const store = new HouseStore({ original })
  const seen: [string, ViewTarget][] = []
  let picture = 'data:image/png;base64,AAAA'
  const tools = createTools(
    store,
    {
      current: () => ({ view: 'upper' }),
      selected: () => 'sofa',
      show: (target) => void seen.push(['show', target]),
      capture: (target) => {
        seen.push(['capture', target])
        return Promise.resolve(picture)
      },
    },
    { materials, furniture, active },
  )
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await tools.find((t) => t.name === name)!.handler(args)) as any
  const run = async (code: string) => (await call('run', { code }))[0].text as string
  return { store, furniture, seen, tools, call, run, noPicture: () => (picture = 'data:,') }
}

test('the schemas stay in what every provider accepts', () => {
  const { tools } = setup()
  expect(tools.map((t) => t.name)).toEqual([
    'run',
    'undo',
    'restore_original',
    'save_furniture',
    'read_furniture',
    'write_furniture',
  ])
  const walk = (schema: any, path: string) => {
    expect(typeof schema.type, path).toBe('string')
    for (const key of ['$ref', 'oneOf', 'anyOf', 'allOf', 'additionalProperties'])
      expect(schema, path).not.toHaveProperty(key)
    if (schema.type === 'array') {
      expect(Array.isArray(schema.items), path).toBe(false)
      walk(schema.items, `${path}[]`)
    }
    if (schema.type === 'object') {
      for (const [name, value] of Object.entries(schema.properties)) walk(value, `${path}.${name}`)
      for (const name of schema.required ?? []) expect(schema.properties).toHaveProperty(name)
    }
  }
  for (const tool of tools) walk(tool.inputSchema, tool.name)
  const pictures = () => Promise.resolve('')
  for (const tool of cabinetTools({ furniture: new Furniture(new Memory()), pictures }))
    walk(tool.inputSchema, tool.name)
  expect(JSON.stringify(tools.map((t) => t.inputSchema)).length).toBeLessThan(1500)
})

test('the plan as text: everything, and parts', () => {
  const all = describeHouse(original)
  for (const id of ['living', 'front-door', 'chimney', 'terrace', 'apple-tree', 'double-bed']) expect(all).toContain(id)
  expect(all).toContain('- living "Living room": x 0..5, y 0..8, 36.88 m2')
  expect(all).toContain('g-south: outer south wall running east, (0, 0) to (10, 0), 10 m')
  expect(all).toContain('front-door door at 6 (x 5.48..6.53), 1.05x2.15, sill 0, joins hall and outside')
  expect(all).toContain('sofa (4.44, 3.9) faces west, 2.1x0.95x0.85')
  expect(all.length).toBeLessThan(10_000)

  const kitchen = describeHouse(original, 'Kitchen')
  expect(kitchen).toContain('kitchen-door')
  expect(kitchen).not.toContain('front-door')
  expect(describeHouse(original, 'upper')).not.toContain('sofa')
  expect(describeHouse(original, 'outside')).toContain('snowman')
  expect(describeHouse(original, 'front-door')).toContain('outer south wall')
  expect(describeHouse(original, 'armchair')).toContain('in living on floor ground')
  expect(() => describeHouse(original, 'kichen')).toThrow('did you mean "kitchen"')
})

test('an unknown material gets a hint', async () => {
  const { run } = setup()
  expect(await run('set("front-door", {surface: "brik"})')).toContain('no material or color "brik"; try brick')
})

test('look and show find the right view', async () => {
  const { seen, call, run, noPicture } = setup()
  const [, text, image] = await call('run', { code: 'look("sofa")' })
  expect(text.text).toContain('ground, at sofa')
  expect(image).toEqual({ type: 'image', mimeType: 'image/png', data: 'AAAA' })
  await run('look()')
  await run('show("front-door")')
  await run('show({view: "Upstairs", from: "above"})')
  await run('show({focus: "kitchen", mode: "walk"})')
  expect(seen).toEqual([
    ['capture', { view: 'ground', focus: 'sofa' }],
    ['capture', {}],
    ['show', { view: 'outside', from: 'south', focus: 'front-door' }],
    ['show', { view: 'upper', from: 'above' }],
    ['show', { view: 'ground', focus: 'kitchen', mode: 'walk' }],
  ])
  await expect(run('show({view: "attic"})')).rejects.toThrow('No floor "attic"')
  await expect(run('show({from: "left"})')).rejects.toThrow('from must be')
  await expect(run('show({mode: "fly"})')).rejects.toThrow('mode must be')
  await expect(run('show("nothing-like-this")')).rejects.toThrow('No thing')
  noPicture()
  expect((await call('run', { code: 'look()' })).at(-1).text).toContain('could not be taken')
})

test('power() says what hangs on which fuse, and how to change it', async () => {
  const { store, run } = setup()
  expect(await run('return power()')).toContain('No circuits yet.')
  const text = await run(`
    add('fusebox', {id: 'box', place: {room: 'hall', against: 'north'}})
    add('socket', {id: 's1', place: {room: 'living', against: 'north'}})
    add('power', {stops: ['box', 's1']})
    const id = add('circuit', {name: 'Living room', outlets: ['s1']})
    add('floorlamp', {id: 'heater', power: 5000, outlet: 's1', place: {room: 'living', against: 'north'}})
    add('floorlamp', {id: 'panels', power: -800, outlet: 's1', place: {room: 'living', against: 'north'}})
    if (house.circuits[0].load < 5000 || house.get(id).kind !== 'circuit') throw new Error('not what it takes')
    return power()`)
  expect(text).toContain('circuit living-room "Living room": 16 A, 1.5 mm2, takes up to 3.68 kW')
  expect(text).toContain('heater 5 kW at s1, panels feeds in 800 W at s1')
  expect(text).toContain('TOO MUCH: heater alone takes 5 kW')
  expect(store.house.circuits).toHaveLength(1)
  // One room or one circuit: without the rest of the house.
  await run(`add('socket', {id: 's2', place: {room: 'kitchen', against: 'north'}})`)
  const living = await run(`return power('living')`)
  expect(living).toContain('circuit living-room')
  expect(living).not.toContain('s2')
  expect(living).not.toContain('How to change it')
  const kitchen = await run(`return power('kitchen')`)
  expect(kitchen).toContain('No circuits in kitchen yet.')
  expect(kitchen).toContain('Outlets without a cable and a circuit: s2')
  expect(await run(`return power('living-room')`)).toStartWith('- circuit living-room')
  // A circuit with the name of a room that has another id.
  await run(`set('living', {name: 'Parlour'}); add('circuit', {name: 'Parlour', outlets: ['s1']})`)
  expect(await run(`return power('parlour')`)).toStartWith('- circuit parlour')
  await run(`set('living-room', {outlets: ['s1']})`)
  await expect(run(`return power('sofa')`)).rejects.toThrow('sofa')
  await run(`show('living-room')`)
  await run(`add('circuit', {name: 'Empty'})`)
  await expect(run(`show('empty')`)).rejects.toThrow('nothing hangs on the circuit')
})

test('a note on a thing: written, read again, taken away', async () => {
  const { store, run } = setup()
  const text = 'Bezug zuletzt im März gewaschen.\nStoff von Oma'
  await run(`set('sofa', {note: ${JSON.stringify(text)}}); set('living', {note: 'Wandfarbe Alpina 3045'})`)
  expect(store.house.objects.find((o) => o.id === 'sofa')!.note).toBe(text)
  // The whole house has it on its line, the thing itself as it was written.
  expect(describeHouse(store.house)).toContain('note "Bezug zuletzt im März gewaschen. Stoff von Oma"')
  expect(describeHouse(store.house)).toContain('note "Wandfarbe Alpina 3045"')
  expect(await run(`return house.get('sofa').note`)).toContain('Oma')
  await expect(run(`set('sofa', {note: 'x'.repeat(501)})`)).rejects.toThrow('at most 500 characters')
  await run(`set('sofa', {note: null})`)
  expect(store.house.objects.find((o) => o.id === 'sofa')!.note).toBeUndefined()
})

test('undo and restore_original', async () => {
  const { store, call, run } = setup()
  expect(await call('undo')).toContain('nothing')
  for (const surface of ['red', 'blue', 'green']) await run(`set('sofa', {surface: '${surface}'})`)
  expect(await call('undo', { steps: 2 })).toContain('red -> blue')
  expect(store.history).toHaveLength(1)
  expect(await call('restore_original')).toContain('back')
  expect(store.isOriginal).toBe(true)
  await call('undo')
  expect(store.isOriginal).toBe(false)
})

test('the system prompt', async () => {
  const prompt = systemPrompt(original, { materials })
  for (const type of Object.keys(CATALOG)) expect(prompt).toContain(type)
  expect(prompt).toContain('brick (red bricks), planks')
  expect(prompt).toContain('front-door door at 6')
  // Not every host has a way back to it.
  expect(prompt).toContain('can be taken back')
  expect(prompt).not.toContain('original house')
  expect(prompt.length).toBeLessThan(24_400)
  // Also with what a host calls its own things.
  const host = {
    ask: true,
    furniture: '"My furniture" ("Meine Möbel")',
    patterns: '"Meine Muster"',
    workshop: '"Werkstatt"',
  }
  expect(systemPrompt(original, { materials, ...host }).length).toBeLessThan(24_400)
  expect(systemPrompt(original, { materials, ...host, documents: true }).length).toBeLessThan(24_700)
  // The example in it works.
  const example = prompt.split('\n').find((line) => line.startsWith('add("custom"'))!
  const { store, run } = setup()
  expect(await run(example)).toStartWith('Done.')
  expect(store.house.objects.at(-1)).toMatchObject({ id: 'grandmas-sewing-table', type: 'custom', floor: 'ground' })
})

test("the person's own furniture: list, add by id or name, save", async () => {
  const { store, furniture, call, run } = setup()
  expect(await run('return house.text("furniture")')).toContain('nothing yet')
  const parts = [{ shape: 'box', size: [0.4, 0.3, 0.5], at: [0, 0, 0], surface: 'wood' }]
  await run(`add('custom', { name: 'Truhe', parts: ${JSON.stringify(parts)}, room: 'hall' })`)
  expect(await call('save_furniture', { id: 'truhe', name: 'Omas Truhe' })).toContain('"Omas Truhe" (my-omas-truhe)')
  expect(await run('return house.text("furniture")')).toContain('my-omas-truhe "Omas Truhe": custom, 0.4x0.3x0.5')
  // By id and by name; what the program says itself wins.
  await run(`
    add('my-omas-truhe', { room: 'bedroom' })
    add('omas truhe', { name: 'Meine', room: 'bath' })
    set('coffee-table', { type: 'my-omas-truhe' })`)
  const [first, second] = store.house.objects.slice(-2)
  expect(first).toMatchObject({ id: 'omas-truhe', type: 'custom', name: 'Omas Truhe', parts, floor: 'upper' })
  expect(second).toMatchObject({ id: 'meine', name: 'Meine', type: 'custom' })
  expect(store.house.objects.find((o) => o.id === 'coffee-table')).toMatchObject({ type: 'custom', parts })
  // The same name again: it is replaced, and the houses keep their copies.
  await call('save_furniture', { id: 'sofa', name: 'omas truhe' })
  expect(furniture.list()).toMatchObject([{ id: 'my-omas-truhe', name: 'Omas Truhe', type: 'sofa' }])
  expect(store.house.objects.find((o) => o.id === 'omas-truhe')!.parts).toEqual(parts as never)
  await expect(run(`add('my-nothing', { room: 'bath' })`)).rejects.toThrow()
  await expect(call('save_furniture', { id: 'sofaa', name: 'x' })).rejects.toThrow('did you mean "sofa"')
})

test('a chat about another house than the one on view does nothing', async () => {
  let open = true
  const { store, call, run } = setup(() => open)
  await run('set("sofa", {surface: "red"})')
  open = false
  await expect(run('set("sofa", {surface: "blue"})')).rejects.toThrow('another house')
  await expect(call('undo')).rejects.toThrow('another house')
  expect(store.history).toHaveLength(1)
})
