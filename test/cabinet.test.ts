/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { describe, expect, test } from 'bun:test'
import example from './house.json'
import type { PieceShot } from '../src/agent/cabinet'
import { designTool } from '../src/agent/design'
import { createTools } from '../src/agent/tools'
import { objectSize } from '../src/house/catalog'
import { Furniture } from '../src/house/furniture'
import { patternImage } from '../src/house/pattern'
import { MyPatterns } from '../src/house/patterns'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { validateHouse } from '../src/house/validate'
import { bench, layOnBench, onBench } from '../src/house/workshop'
import { sheetOf } from '../src/view/piece-pictures'
import { Memory } from './memory'

const SHELF = `
  const W = param("Width", 1, {min: 0.5, max: 2}), n = param("Boards", 3, {min: 2, max: 6})
  const oak = param("Wood", "wood", {options: ["wood", "white"]})
  part("side", {shape: "box", size: [0.03, 0.3, 1.8], at: [W / 2 - 0.015, 0, 0], mirror: "x", surface: oak})
  for (let i = 0; i < n; i++) part("board " + (i + 1), {shape: "box", size: [W, 0.3, 0.03], at: [0, 0, i * 1.77 / (n - 1)], surface: oak})
  if (param("Back", false)) part("back", {shape: "box", size: [W, 0.01, 1.8], at: [0, 0.145, 0], surface: oak})`
const SVG = '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#f4f1ea"/><circle cx="5" cy="5" r="2"/></svg>'

function setup(furniture = new Furniture(new Memory())) {
  const store = new HouseStore({ original: structuredClone(example) as unknown as House })
  const patterns = new MyPatterns(new Memory())
  const sheets: PieceShot[][] = []
  const tools = createTools(store, undefined, {
    furniture,
    patterns,
    materials: { wood: '', white: '' },
    pictures: (shots) => (sheets.push(shots), Promise.resolve('data:image/png;base64,AAAA')),
  })
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<string> => {
    const result = (await tools.find((tool) => tool.name === name)!.handler(args)) as any
    return typeof result === 'string' ? result : result[0].text
  }
  const run = (code: string) => call('run', { label: 'x', code })
  const thing = (id: string) => store.house.objects.find((one) => one.id === id)!
  return { store, furniture, patterns, sheets, tools, call, run, thing }
}

describe('own furniture as programs', () => {
  test('written without touching the house, and read again', async () => {
    const { store, furniture, call } = setup()
    const before = store.house
    expect(await call('read_furniture')).toContain('nothing yet')
    const said = await call('write_furniture', { name: 'Shelf', code: SHELF })
    expect(said).toContain('Kept as "Shelf", type "my-shelf": 4 parts, 1 x 0.3 x 1.8')
    expect(said).toContain(
      'Options: "Width": 1 (0.5 to 2), "Boards": 3 (2 to 6), "Wood": "wood" (wood, white), "Back": false.',
    )
    expect(said).not.toContain('Check these')
    // Its last line gives the name of a part, which says nothing.
    expect(said).toEndWith('"Back": false.')
    expect(await call('write_furniture', { name: 'Shelf', code: `${SHELF}; return 'done'` })).toEndWith('done')
    await call('write_furniture', { name: 'Shelf', code: SHELF })
    expect(store.house).toBe(before)
    expect(store.canUndo).toBe(false)
    expect(furniture.find('Shelf')!.recipe!.steps).toEqual([SHELF])
    expect(await call('read_furniture', { name: 'shelf' })).toContain(SHELF)
    expect(await call('read_furniture')).toContain('- my-shelf "Shelf": custom, 1x0.3x1.8; options: "Width": 1')

    // The bench goes on with it.
    const work = new HouseStore({ original: bench() })
    layOnBench(work, furniture.find('Shelf')!)
    const build = designTool(work, { capture: () => Promise.resolve(''), show: () => {} })
    await build.handler({ label: 'x', code: 'setParam("Width", 2)' })
    expect(objectSize(onBench(work.house)!)[0]).toBe(2)
  })

  test('a mistake keeps nothing, what looks wrong is said', async () => {
    const { furniture, call } = setup()
    const write = (code: string) => call('write_furniture', { name: 'Shelf', code })
    await expect(write('part("a", {shape: "box"})')).rejects.toThrow('Nothing was kept. The program stopped (line 1)')
    await expect(write('return 1')).rejects.toThrow('made no parts')
    await expect(call('write_furniture', { name: ' ', code: SHELF })).rejects.toThrow('name is missing')
    expect(furniture.list()).toEqual([])
    const box = 'part("a", {shape: "box", size: [1, 1, 1], at: [0, 0, 0.5], surface: "wodo"})'
    const said = await write(`${box}; look("front")`)
    expect(said).toContain('the whole piece floats 50 cm above the floor')
    expect(said).toContain('wodo')
    expect(said).toContain('render_furniture does')
    expect(said).toContain('It has no options')
  })

  test('what the program sets itself counts, and patterns of a part that is not there yet', async () => {
    const { furniture, patterns, call } = setup()
    await call('write_furniture', { name: 'Shelf', code: `${SHELF}; setParam("Width", 1.5)` })
    expect(objectSize(furniture.find('Shelf')!)[0]).toBe(1.5)
    const dots = patterns.add({ image: patternImage(SVG), size: [0.2, 0.2] }, 'Dots')
    const code = `${SHELF}; if (param("Cloth", false)) part("cloth", {shape: "box", size: [1, 0.1, 0.1], at: [0, 0, 0], surface: "${dots.id}"})`
    await call('write_furniture', { name: 'Shelf', code })
    expect(Object.keys(furniture.find('Shelf')!.patterns!)).toEqual([dots.id])
  })

  test('replaces its own, and that of somebody else only on wish', async () => {
    const { furniture, call } = setup()
    await call('write_furniture', { name: 'Shelf', code: SHELF })
    await call('write_furniture', { name: 'shelf', code: SHELF.replace('"Boards", 3', '"Boards", 4') })
    expect(furniture.list()).toHaveLength(1)
    expect(furniture.find('Shelf')!.parts).toHaveLength(5)
    const other = setup(furniture)
    await expect(other.call('write_furniture', { name: 'Shelf', code: SHELF })).rejects.toThrow('you did not write')
    expect(furniture.find('Shelf')!.parts).toHaveLength(5)
    await other.call('write_furniture', { name: 'Shelf', code: SHELF, replace: true })
    expect(furniture.find('Shelf')!.parts).toHaveLength(4)
    // Its own as well, once another one has changed it.
    await expect(call('write_furniture', { name: 'Shelf', code: SHELF })).rejects.toThrow('changed since')
  })

  test('several write at the same time while the house is changed', async () => {
    const { store, furniture, call, run } = setup()
    const names = ['A', 'B', 'C', 'D']
    await Promise.all([
      ...names.map((name) => call('write_furniture', { name, code: SHELF })),
      run(`set('sofa', {surface: 'red'})`),
    ])
    expect(furniture.list().map((one) => one.name)).toEqual(names)
    expect(store.history).toEqual(['x'])
  })

  test('takes the patterns along, also those one can choose', async () => {
    const { store, furniture, patterns, call, run, thing } = setup()
    const material = { image: patternImage(SVG), size: [0.2, 0.2] as [number, number] }
    const [dots, spots] = [patterns.add(material, 'Dots'), patterns.add({ ...material, size: [0.4, 0.4] }, 'Spots')]
    const code = `part("a", {shape: "box", size: [1, 1, 1], at: [0, 0, 0], surface: param("Cloth", "${dots.id}", {options: ["${dots.id}", "${spots.id}", "wood"]})})`
    expect(await call('write_furniture', { name: 'Cube', code })).not.toContain('Check these')
    expect(Object.keys(furniture.find('Cube')!.patterns!).toSorted()).toEqual([dots.id, spots.id].toSorted())
    await run(`add('my-cube', {id: 'cube', options: {Cloth: '${spots.id}'}, room: 'living'})`)
    expect(thing('cube').parts![0]!.surface).toBe(spots.id)
    expect(store.house.materials[spots.id]).toEqual(patterns.find(spots.id)!.material)
  })

  test('pictures: sides of one, several, and with other options', async () => {
    const { furniture, sheets, call } = setup()
    await call('write_furniture', { name: 'Shelf', code: SHELF })
    const before = furniture.list()
    await call('render_furniture', { items: [{ name: 'Shelf' }] })
    expect(sheets[0]!.map(({ from }) => from)).toEqual(['angle', 'front', 'left', 'back'])
    const said = await call('render_furniture', {
      items: [
        { name: 'Shelf', options: { Width: 0.5 } },
        { name: 'my-shelf', options: '{"Width": 2, "Boards": 6}' },
      ],
    })
    expect(said).toContain('- Shelf: 0.5 x 0.3 x 1.8; options: "Width": 0.5 (0.5 to 2)')
    expect(sheets[1]!.map(({ piece, label }) => [objectSize(piece)[0], label])).toEqual([
      [0.5, 'Shelf, 0.5 x 0.3 x 1.8, angle'],
      [2, 'Shelf, 2 x 0.3 x 1.8, angle'],
    ])
    expect(furniture.list()).toEqual(before)
    const render = (args: Record<string, unknown>) => call('render_furniture', args)
    await expect(render({ items: [{ name: 'Table' }] })).rejects.toThrow('there is Shelf')
    await expect(render({ items: [{ name: 'Shelf', options: { Width: 9 } }] })).rejects.toThrow('it goes from 0.5 to 2')
    await expect(render({ items: [{ name: 'Shelf', options: 'wide' }] })).rejects.toThrow('a JSON object')
    await expect(render({ items: [{ name: 'Shelf' }], from: ['below'] })).rejects.toThrow('not "below"')
    await expect(render({ items: Array(13).fill({ name: 'Shelf' }) })).rejects.toThrow('at most 12')
    expect([1, 2, 4, 5, 12].map((n) => sheetOf(n)).map(({ columns, rows }) => [columns, rows])).toEqual([
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [4, 3],
    ])
  })

  test('without pictures there is no tool for them', () => {
    const store = new HouseStore({ original: example as unknown as House })
    const names = createTools(store, undefined, { furniture: new Furniture(new Memory()) }).map((tool) => tool.name)
    expect(names).toContain('write_furniture')
    expect(names).not.toContain('render_furniture')
  })
})

describe('options of own pieces in the house', () => {
  async function shelf() {
    const all = setup()
    await all.call('write_furniture', { name: 'Shelf', code: SHELF })
    return all
  }

  test('set where they are added, and later', async () => {
    const { store, run, thing } = await shelf()
    const said = await run(`
      const id = add('my-shelf', {id: 'one', options: {Width: 2, Back: true}, room: 'living', against: 'north'})
      add('my-shelf', {id: 'two', room: 'living', against: 'north'})
      return house.get(id).size`)
    expect(said).toContain('[2,0.3,1.8]')
    expect(objectSize(thing('one'))).toEqual([2, 0.3, 1.8])
    expect(thing('one').parts!.map((part) => part.name)).toContain('back')
    expect(thing('one').recipe!.values).toEqual({ Width: 2, Back: true })
    expect(thing('one').options).toBeUndefined()
    expect(objectSize(thing('two'))[0]).toBe(1)
    expect(validateHouse(store.house)).toEqual([])
    expect(store.history).toHaveLength(1)

    // Only what is said changes; null is as it was made. One after the other, in one program.
    await run(`set('one', {options: {Width: 0.8}}); set('one', {options: {Boards: 5, Back: null}})`)
    expect(thing('one').recipe!.values).toEqual({ Width: 0.8, Boards: 5, Back: false })
    expect(thing('one').parts).toHaveLength(6)
    const { controls } = JSON.parse(
      (await run(`return {controls: house.get('one').controls}`)).split('\n').find((line) => line.startsWith('{'))!,
    )
    expect(controls[0]).toEqual({ name: 'Width', kind: 'number', value: 0.8, min: 0.5, max: 2 })
    expect(await run(`return house.text('one')`)).toContain('options: "Width": 0.8 (0.5 to 2)')
    store.undo()
    expect(objectSize(thing('one'))[0]).toBe(2)
  })

  test('several in one list build on each other', async () => {
    const { run, thing } = await shelf()
    await run(`edit([
      {op: 'add', to: 'objects', item: {id: 'one', type: 'my-shelf', options: {Back: true}, place: {room: 'living'}}},
      {op: 'set', id: 'one', item: {options: {Width: 2}}},
      {op: 'set', id: 'one', item: {options: {Boards: 5}}},
    ])`)
    expect(thing('one').recipe!.values).toEqual({ Back: true, Width: 2, Boards: 5 })
    expect(thing('one').parts).toHaveLength(7)
  })

  test('many of one kind are built once, and looked at with check', async () => {
    const { run, store } = await shelf()
    const start = store.house.objects.length
    await run(`for (let i = 0; i < 40; i++) add('my-shelf', {options: {Width: 0.6}, at: [i, -8], floor: null})`)
    expect(store.house.objects).toHaveLength(start + 40)
    const wide = await run(`return check('my-shelf', {options: {Width: 2}, at: [0.3, 2], floor: 'ground'}).length > 0`)
    expect(wide).toContain('true')
    expect(store.house.objects).toHaveLength(start + 40)
  })

  test('what an option can not be is refused with what it can', async () => {
    const { run, store } = await shelf()
    const before = store.house
    const add = (options: string) => run(`add('my-shelf', {options: ${options}, room: 'living'})`)
    await expect(add('{Width: 9}')).rejects.toThrow('my-shelf: "Width" can\'t be 9, it goes from 0.5 to 2')
    await expect(add('{Boards: 2.5}')).rejects.toThrow('whole')
    await expect(add('{Wood: "steel"}')).rejects.toThrow('its options are wood, white')
    await expect(add('{Back: 1}')).rejects.toThrow('it is true or false')
    await expect(add('{Height: 1}')).rejects.toThrow('there is no option "Height"; there is Width, Boards, Wood, Back')
    expect(store.house).toBe(before)
  })
})
