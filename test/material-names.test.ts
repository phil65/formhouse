import { rebuild } from '../src/agent/carpentry'
import { expect, test } from 'bun:test'
import {
  bench,
  checkProp,
  checkRoom,
  checkSuite,
  standardRoom,
  standardSuite,
  freezeHouse,
  packHouse,
  unpackHouse,
  standardPattern,
  checkHouse,
  fillProps,
  onBench,
  propOptions,
  standardPiece,
  standardPieces,
} from '../src/index'

const oak = { from: 'wood', options: { kind: 'oak' } }

test('each color of each standard piece takes a material by name', async () => {
  const house = bench({ type: 'custom', from: 'table' })
  house.materials['my-oak'] = oak
  const base = onBench(house)!
  house.objects = (await standardPieces()).flatMap(({ name: from, options }) =>
    Object.entries(options.properties).flatMap(([key, option]) =>
      'type' in option && option.type === 'string' && !('enum' in option)
        ? [{ ...base, id: from + '-' + key, from, options: { [key]: 'my-oak' } }]
        : [],
    ),
  )
  const { of, problems } = await fillProps(house, {})
  expect(problems).toEqual([])
  expect(checkHouse(house, { props: of, placement: false })).toEqual([])
  for (const object of house.objects) {
    const prop = of(object)!
    expect(prop.parts?.length, object.id).toBeGreaterThan(0)
    expect(
      prop.controls.some(({ value }) => value === 'my-oak'),
      object.id,
    ).toBe(true)
  }
}, 30000)

test('the schema, a look and explicit settings see the same materials, even past 24 names', async () => {
  const house = bench({ type: 'custom', from: 'table' })
  house.materials = Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['board-' + i, { ...oak, seed: 1 }]))
  house.materials['my-oak'] = oak
  const { options, text } = (await standardPiece('table', house.materials))!
  const { schema } = await propOptions(text, house)
  expect(schema).toEqual(options)
  expect(schema!.properties.wood).toMatchObject({
    anyOf: [{ enum: expect.arrayContaining(['walnut', 'my-oak']) }, { format: 'color' }],
  })
  house.look = { values: { wood: 'board-29', soft: 'my-oak' } }
  const table = onBench(house)!
  table.options = { runner: true }
  const before = await fillProps(house, {})
  expect(before.problems).toEqual([])
  expect(new Set(before.of(table)!.parts!.map(({ surface }) => surface))).toEqual(new Set(['board-29', 'my-oak']))
  table.options.wood = 'my-oax'
  const { problems } = await fillProps(house, {}, { before })
  expect(problems[0]!.message).toContain('takes "my-oak",')
  expect(problems[0]!.path).toEqual(['objects', 0, 'options', 'wood'])
  table.options.wood = 'my-oak'
  const after = await fillProps(house, {}, { before })
  expect(after.of(table)!.parts!.every(({ surface }) => surface === 'my-oak')).toBe(true)
  delete house.materials['my-oak']
  expect((await fillProps(house, {}, { before: after })).problems[0]!.severity).toBe('error')
})

test('wood comes from the pattern, is shared, and gives way to a house material', async () => {
  const { text } = (await standardPiece('table'))!
  const kind = (await standardPattern('wood'))!.options.properties.kind!
  if (!('enum' in kind)) throw new Error('wood needs its kinds')
  const house = bench({ type: 'custom', from: 'table' })
  const table = onBench(house)!
  house.objects = kind.enum.flatMap((wood) =>
    ['table', 'shelf'].map((from, i) => ({ ...table, from, id: wood + i, options: { wood } })),
  )
  const before = await fillProps(house, {})
  expect(before.problems).toEqual([])
  expect(Object.keys(before.house.materials)).toEqual([...kind.enum])
  for (const { parts, options } of before.house.objects) {
    expect(parts!.some((p) => p.surface === options!.wood)).toBe(true)
    expect(before.house.materials[String(options!.wood)]!.relief).toBeDefined()
  }
  expect(house.materials).toEqual({})
  const preview = await checkProp(text, { options: { wood: 'walnut' } })
  expect(preview.materials!.walnut).toEqual(before.house.materials.walnut!)
  house.materials.walnut = oak
  const other = await fillProps(house, {}, { before })
  expect(other.house.materials.walnut!.image).not.toBe(before.house.materials.walnut!.image)
  expect(other.house.materials.pine).toBe(before.house.materials.pine!)
  house.materials.walnut = { from: 'wood', options: { kind: 'cherry' } }
  const cherry = await fillProps(house, {}, { before: other })
  expect(cherry.house).toEqual((await fillProps(house, {})).house)
  expect(cherry.house.materials.walnut!.image).not.toBe(other.house.materials.walnut!.image)
  expect((await checkProp(text, { options: { soft: 'walnut' }, materials: {} })).parts).toBeUndefined()
})

test('a preview can supply a house material or show a plain color and say which material is missing', async () => {
  const text = `export const options={legs:{type:'string',format:'color',look:'wood',default:'#ad7945'}}
    export default (_,dice,set)=>({parts:[
      part('one',{shape:'box',size:[1,1,1],surface:'metal:'+set.legs}),
      part('two',{shape:'box',size:[1,1,1],at:[0,0,1],surface:baseColor(set.legs)})]})`
  for (const input of [{ options: { legs: 'my-oak' } }, { look: { values: { wood: 'my-oak' } } }]) {
    const missing = await checkProp(text, input)
    expect(missing.problems[0]).toMatchObject({ severity: 'warning', message: expect.stringContaining('my-oak') })
    expect(missing.parts![0]!.surface).toBe('metal:#ad7945')
    const good = await checkProp(text, { ...input, materials: { 'my-oak': oak } })
    expect(good.problems).toEqual([])
    expect(good.parts!.map((p) => p.surface)).toEqual(['my-oak', '#ad7945'])
  }
  const painted = await checkProp(text, { options: { legs: '#112233' } })
  expect(painted.parts!.map((p) => p.surface)).toEqual(['metal:#112233', '#112233'])
  expect((await checkProp(text, { options: { legs: '#xyz' } })).parts).toBeUndefined()
})

test('a parcel and a partial freeze keep the wood of the pieces they carry', async () => {
  const house = bench({ type: 'custom', from: 'table', options: { wood: 'walnut', runner: true, soft: 'my-oak' } })
  house.materials['my-oak'] = oak
  const partial = await freezeHouse(house, {}, { ids: ['piece'] })
  expect(partial.house.materials['my-oak']).toEqual(oak)
  expect(partial.house.materials.walnut!.image).toBeDefined()
  const frozen = await freezeHouse(house, {})
  expect(frozen.problems).toEqual([])
  const next = unpackHouse(packHouse({ name: 'room', house: frozen.house, original: frozen.house })).house
  expect(checkHouse(next)).toEqual([])
  expect(next.materials).toEqual((await fillProps(house, {})).house.materials)
  expect(onBench(next)!.parts).toEqual(onBench(frozen.house)!.parts)
  const { draft } = await rebuild(onBench(next)!.recipe!, undefined)
  expect(draft.parts).toEqual(onBench(next)!.parts!)
})

test('rooms and suites hear materials and pass the look to their tables and chairs', async () => {
  const house = bench()
  house.materials['my-oak'] = oak
  const room = {
    id: 'room',
    name: 'Room',
    outline: [
      [0, 0],
      [6, 0],
      [6, 5],
      [0, 5],
    ] as [number, number][],
    floor: 'planks',
    walls: 'plaster',
  }
  house.floors[0]!.rooms = [room]
  house.look = { values: { wood: 'my-oak' } }
  const dining = await checkRoom((await standardRoom('dining'))!.text, { house, options: { paint: 'my-oak' } })
  expect(dining.house.floors[0]!.rooms[0]!.walls).toBe('my-oak')
  const suite = await checkSuite((await standardSuite('dining'))!.text, { house })
  for (const result of [dining, suite]) {
    expect(result.problems.filter((p) => p.severity === 'error')).toEqual([])
    for (const from of ['table', 'chair'])
      expect(result.house.objects.find((o) => o.from === from)?.parts?.some((p) => p.surface === 'my-oak')).toBe(true)
    expect(result.house.materials['my-oak']!.image).toBeDefined()
  }
  house.look = { values: { wood: 'walnut' } }
  const kitchen = await checkRoom((await standardRoom('kitchen'))!.text, { house, options: { fronts: 'wood' } })
  expect(kitchen.problems.filter((p) => p.severity === 'error')).toEqual([])
  expect(kitchen.house.objects.some((o) => o.parts?.some((p) => p.surface === 'walnut'))).toBe(true)
  expect(kitchen.house.materials.walnut!.image).toBeDefined()
})

test('a look passes through a put and a suite with color settings', async () => {
  const house = bench({ type: 'custom', from: 'set.prop.ts' })
  house.materials['my-oak'] = oak
  house.look = { values: { wood: 'my-oak' } }
  const files = {
    'set.prop.ts': "export default ()=>({parts:[put('table',{from:'table'})]})",
    'set.suite.ts': `export const options={wood:{type:'string',format:'color',default:'#112233'}}
    export default (_,dice,set)=>({minSize:[1,1],things:[thing('table',{from:'table',options:{wood:set.wood},place:{center:true}})]})`,
  }
  const made = await fillProps(house, files)
  expect(made.problems).toEqual([])
  expect(onBench(made.house)!.parts![0]!.surface).toBe('my-oak')
  house.objects = []
  house.floors[0]!.rooms = [
    {
      id: 'room',
      name: 'Room',
      outline: [
        [0, 0],
        [6, 0],
        [6, 5],
        [0, 5],
      ],
      floor: 'planks',
      walls: 'plaster',
    },
  ]
  const room = await checkRoom("export default ()=>({things:[suite('set.suite.ts',{})]})", { house, files })
  expect(room.problems).toEqual([])
  expect(room.house.objects[0]!.parts![0]!.surface).toBe('my-oak')
})

test('planks keep their joints over a shared drawing, even when frozen', async () => {
  const house = bench({ type: 'custom', from: 'island', options: { wood: 'walnut' } })
  const { house: frozen } = await freezeHouse(house, {})
  expect(checkHouse(frozen)).toEqual([])
  expect(onBench(frozen)!.parts![0]!.surface).toBe('planks:walnut')
  expect(frozen.materials.walnut).toMatchObject({ grain: true })
  expect(Object.keys(frozen.materials)).toEqual(['walnut'])
})

test('a frozen piece remembers a material used only under the boards of another piece', async () => {
  const house = bench({ type: 'custom', from: 'outer.prop.ts' })
  house.materials['my-oak'] = oak
  const files = {
    'outer.prop.ts': "export default ()=>({parts:[put('top',{from:'boards.prop.ts',options:{wood:'my-oak'}})]})",
    'boards.prop.ts': `export const options = {wood:{type:'string',format:'color',default:'#776644'}}
      export default (_, dice, set) => ({parts:[part('board',{shape:'box',size:[1,1,0.1],surface:'planks:'+set.wood})]})`,
  }
  const frozen = await freezeHouse(house, files)
  expect(frozen.problems).toEqual([])
  const piece = onBench(frozen.house)!
  expect(piece.parts![0]!.surface).toBe('planks:my-oak')
  expect((await rebuild(piece.recipe!, undefined)).draft.parts).toEqual(piece.parts!)
})
