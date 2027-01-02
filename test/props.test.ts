import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { cutAll } from '../src/house/cut-all'
import { boundedFlat, FlatLimitError } from '../src/house/shapes'
import { roomProgramOf } from '../src/props/room'
import { suiteProgramOf } from '../src/props/suite'
import { adjusted, rebuild } from '../src/agent/carpentry'
import { designTool } from '../src/agent/design'
import { describeHouse } from '../src/agent/text'
import { systemPrompt } from '../src/agent/prompt'
import { guides } from '../src/agent/guides'
import { createTools } from '../src/agent/tools'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { exampleHouse, renamed } from '../src/example'
import { liftOf } from '../src/house/rests'
import {
  applyOps,
  bench,
  checkHouse,
  checkProp,
  checkRoom,
  editWithProps,
  freezeHouse,
  fileProblems,
  filesOf,
  fillProps,
  type Files,
  Furniture,
  type House,
  type HouseObject,
  HouseStore,
  objectSize,
  onTop,
  packHouse,
  type Part,
  partBoxes,
  paintOps,
  pieceOf,
  placementWarnings,
  planSheet,
  powerOf,
  propOptions,
  propText,
  readFiles,
  shapeOf,
  slotsOf,
  switched,
  unpackHouse,
  validateHouse,
  withoutUnused,
} from '../src/index'
import { onto } from '../src/props/onto'
import { Memory } from './memory'

const CHAIR = `import type { OptionsOf, Where } from 'formhouse/piece'
export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 1.4, default: 0.8 },
  fabric: { type: 'string', format: 'color', default: '#7a8f6a' },
  cushion: { type: 'boolean', default: true },
  cushionColor: { type: 'string', format: 'color', default: '#d9a441' },
} as const
export default function chair(_: Where, dice: unknown, set: OptionsOf<typeof options>) {
  const seat = part('seat', { shape: 'cushion', size: [set.width, 0.9, 0.4], at: [0, 0, 0], surface: \`fabric:\${set.fabric}\` })
  const cushion = set.cushion && part('cushion', { shape: 'cushion', size: [0.4, 0.4, 0.1], at: [0, 0, 0.4], surface: set.cushionColor })
  return { name: 'Armchair', parts: [seat, [cushion]] }
}`
const TABLE = `export const options = { height: { type: 'number', minimum: 0.3, maximum: 1, default: 0.6 } }
export default (where, dice, { height }) => ({ parts: [
  part('top', { shape: 'box', size: [1, 0.7, 0.04], at: [0, 0, height - 0.04], surface: 'wood' }),
  part('leg', { shape: 'box', size: [0.05, 0.05, height - 0.04], at: [0.4, 0.25, 0], mirror: 'xy', surface: 'wood' }),
] })`
const LAMP = `export default () => ({ name: 'Wall lamp', lift: 1.6, parts: [
  part('shade', { shape: 'sphere', size: [0.2, 0.2, 0.2], at: [0, 0, 0], glow: true, surface: '#ffd79a' })
] })`
/** The file of a piece with these lines in its function; the first of them is line 2. */
const piece = (parts: string, before = '') =>
  `export default (where, dice, set) => {\n${before}\n  return { parts: [${parts}] }\n}`
const BOX = `part('a', { shape: 'box', size: [1, 1, 1], surface: 'wood' })`
const FILES: Files = { 'chair.prop.ts': CHAIR, 'table.prop.ts': TABLE, 'lamp.prop.ts': LAMP }

type Given = Partial<HouseObject> & { id: string }
/** The example house with things that name a prop, in its room. */
function furnished(...things: Given[]): House {
  const house = exampleHouse()
  house.objects = things.map((thing) => ({
    type: 'custom',
    floor: 'ground',
    position: [2, 1.5],
    rotation: 0,
    ...thing,
  }))
  return house
}
const chair = (more: Partial<HouseObject> = {}): Given => ({ id: 'chair', from: 'chair.prop.ts', ...more })
const errorsOf = async (thing: Given, files: Files = FILES) =>
  (await fillProps(furnished(thing), files)).problems.map(({ message }) => message)

describe('in the file of a house', () => {
  const problems = (thing: Partial<HouseObject>) => validateHouse(furnished({ id: 'chair', ...thing }))
  const parts: HouseObject['parts'] = [{ shape: 'box', size: [1, 1, 1], surface: 'wood' }]

  test('a piece names a file, with options and a seed', () => {
    expect(problems({ from: 'chair.prop.ts' })).toEqual([])
    const options = { width: 0.9, cushion: false, fabric: '#aabbcc' }
    for (const seed of [undefined, 0, 7, 'left'])
      expect(problems({ from: 'chair.prop.ts', options, ...(seed !== undefined && { seed }) })).toEqual([])
  })

  test('one source for its looks, and only for pieces made of parts', () => {
    const recipe = { steps: [], controls: [], values: {} }
    expect(problems({ from: 'a', parts })[0]).toContain('has from and parts')
    expect(problems({ from: 'a', recipe })[0]).toContain('has from and recipe')
    expect(problems({ from: 'a', type: 'sofa' })[0]).toContain('from is only for type "custom"')
    expect(problems({ parts, options: { width: 1 } })[0]).toContain(
      'options is for a piece from a file: name it in from',
    )
    expect(problems({ parts, seed: 2 })[0]).toContain('seed is for a piece from a file')
    // What it was called before.
    expect(problems({ from: 'a', values: { width: 1 } } as never)[0]).toBe(
      'object "chair": unknown field "values", did you mean "options"?',
    )
    expect(problems({ from: 'a', seed: -1 })[0]).toContain('seed must be a whole number from 0, or a text')
    expect(problems({})[0]).toContain('needs parts, or the name of a file in from')
    expect(problems({ from: 'a', options: { width: [1] } as never })[0]).toContain('options must be numbers, texts')
    expect(problems({ from: ' ' })[0]).toContain('from must be a text')
  })

  test('its files are listed with the pictures, and what is missing is told', async () => {
    const house = furnished(chair(), chair({ id: 'other', options: { width: 1 } }))
    expect(filesOf(house)).toEqual([
      {
        name: 'chair.prop.ts',
        kind: 'prop',
        uses: [
          { where: 'object "chair"', path: ['objects', '0', 'from'], ids: ['chair'] },
          { where: 'object "other"', path: ['objects', '1', 'from'], ids: ['other'] },
        ],
      },
    ])
    const files = await readFiles(house, (name, kind) => (kind === 'prop' ? FILES[name] : null))
    expect(fileProblems(house, files)).toEqual([])
    const [missing] = checkHouse(house, { files: {}, placement: false })
    expect(missing).toMatchObject({
      message: 'object "chair": the file "chair.prop.ts" is missing',
      severity: 'warning',
      kind: 'file',
      id: 'chair',
      path: ['objects', 0, 'from'],
    })
  })
})

describe('filled in', () => {
  test('each file runs once for each set of options, and the house stays as it was', async () => {
    const house = furnished(
      chair(),
      chair({ id: 'b', options: { width: 1, fabric: '#aabbcc' } }),
      chair({ id: 'c', options: { fabric: '#aabbcc', width: 1 } }),
      chair({ id: 'd', name: 'Mine' }),
    )
    const before = JSON.stringify(house)
    const { house: full, problems, of } = await fillProps(house, FILES)
    expect(problems).toEqual([])
    expect(JSON.stringify(house)).toBe(before)
    const [a, b, c, d] = full.objects
    expect(a!.parts).toBe(d!.parts!)
    expect(b!.parts).toBe(c!.parts!)
    expect(objectSize(b!)).toEqual([1, 0.9, 0.5])
    expect(b!.parts![0]).toMatchObject({ name: 'seat', surface: 'fabric:#aabbcc' })
    expect([a!.name, d!.name]).toEqual(['Armchair', 'Mine'])
    expect(of(b!)!.controls.map(({ name, value }) => [name, value])).toEqual([
      ['width', 1],
      ['fabric', '#aabbcc'],
      ['cushion', true],
      ['cushionColor', '#d9a441'],
    ])
    // All that isn't about props is the same house.
    expect({ ...(full as House), objects: [] }).toEqual({ ...house, objects: [] })
  })

  test('without props it is the same house', async () => {
    const house = exampleHouse()
    expect((await fillProps(house, {})).house as House).toBe(house)
  })

  test('only what is new runs again', async () => {
    const house = furnished(chair(), { id: 'table', from: 'table.prop.ts' })
    const first = await fillProps(house, FILES)
    const files = { ...FILES, 'table.prop.ts': TABLE.replace('0.6 }', '0.7 }') }
    const next = await fillProps(house, files, { before: first })
    expect(next.house.objects[0]!.parts).toBe(first.house.objects[0]!.parts!)
    expect(objectSize(next.house.objects[1]!)[2]).toBe(0.7)
  })

  test('why a file can not be read is told anew each time', async () => {
    const said = async (files: Files, before?: Awaited<ReturnType<typeof fillProps>>) => {
      const filled = await fillProps(furnished(chair()), files, { before })
      return [filled, filled.problems[0]!.message] as const
    }
    const [first, busy] = await said({ 'chair.prop.ts': new Error('disk busy') })
    expect([busy, (await said({}, first))[1]]).toEqual([
      expect.stringContaining("can't be read: disk busy"),
      expect.stringContaining('is missing'),
    ])
  })

  test('bytes are a text, too', async () => {
    const files = { 'chair.prop.ts': new TextEncoder().encode(`\uFEFF${CHAIR}`) }
    expect(await errorsOf(chair(), files)).toEqual([])
  })

  test('the same options and seed give the same piece: no chance but the dice, no clock, nothing from elsewhere', async () => {
    for (const [code, says] of [
      ['Math.random()', 'Math.random is another number each time: take dice.between(name, from, to)'],
      ['Date.now()', 'there is no clock here'],
      ['new Date()', 'there is no clock here'],
      ['crypto.randomUUID()', 'there is no clock here'],
      ["mine('a')", 'mine() is only in the workshop: put(id, { from, at })'],
      ["param('w', 1)", 'param() is only in the workshop: here it is an option, export const options = { width: '],
      ["piece({ name: 'a' })", 'give back { name, lift, parts }'],
      ["setParam('w', 2)", 'setParam() is only in the workshop'],
      ['look()', 'look() is only in the workshop'],
      ["show('front')", 'show() is only in the workshop'],
      ["require('fs')", 'nothing can be loaded here'],
      [";/^(a+)+$/.test('aaaa')", 'could take too long'],
    ] as const) {
      const [problem] = (await checkProp(piece(BOX, code))).problems
      expect(problem, code).toMatchObject({ severity: 'error', line: 2 })
      expect(problem!.message, code).toContain(says)
    }
  })

  test('knows how high the room is', async () => {
    const shelf = piece(`part('a', { shape: 'box', size: [1, 1, where.high - 0.1], surface: 'wood' })`)
    const house = furnished({ id: 'in', from: 'shelf' }, { id: 'out', from: 'shelf' })
    delete house.objects[1]!.floor
    house.floors[0]!.height = 3.1
    const { house: full } = await fillProps(house, { shelf })
    expect(full.objects.map((one) => objectSize(one)[2])).toEqual([3, 2.4])
    expect((await checkProp(shelf, { high: 2.2 })).size![2]).toBe(2.1)
  })
})

describe('as high as the room', () => {
  const SHELF = piece(`part('a', { shape: 'box', size: [1, 1, where.high - 0.1], surface: 'wood' })`)
  const read = () => SHELF
  const high = (height: number, ...objects: Given[]) => {
    const house = furnished(...objects)
    house.floors[0]!.height = height
    return house
  }

  test('one that gets its floor by its place is as high as that one, and so is what stands on it', async () => {
    const ops = [
      { op: 'add', to: 'objects', item: { id: 'shelf', type: 'custom', from: 'shelf', place: { room: 'room' } } },
      { op: 'add', to: 'objects', item: { id: 'candles', type: 'candles', place: { on: 'shelf' } } },
    ]
    const { house } = await editWithProps(high(3.1), ops, read)
    const { house: seen } = await fillProps(house, { shelf: SHELF })
    const candles = seen.objects.find(({ id }) => id === 'candles')!
    expect(liftOf(seen, candles)).toBe(3)
  })

  test('a program that makes the floor higher reads how high it is then', async () => {
    const store = new HouseStore({ original: high(3.1, { id: 'shelf', from: 'shelf' }) })
    const floor = store.house.floors[0]!.id
    const run = createTools(store, undefined, { props: read }).find(({ name }) => name === 'run')!
    const code = `set('${floor}', { height: 4 })\nreturn house.get('shelf').size`
    expect(JSON.stringify(await run.handler({ label: 'higher', code }))).toContain('3.9')
  })
})

describe('chance', () => {
  const DICED = piece(`part('a', { shape: 'box', size: [dice.between('wide', 0.5, 1.5), 1, 1], surface: 'wood' })`)
  const files = { ...FILES, 'diced.prop.ts': DICED }
  const wide = async (...things: Given[]) =>
    (await fillProps(furnished(...things), files)).house.objects.map((one) => objectSize(one)[0])
  const diced = (id: string, seed?: number | string): Given => ({
    id,
    from: 'diced.prop.ts',
    ...(seed !== undefined && { seed }),
  })

  test('two things of one file differ by their ids, and stay as they are', async () => {
    const [a, b] = await wide(diced('a'), diced('b'))
    expect(a).not.toBe(b!)
    expect(await wide(diced('c'), diced('b'), diced('a'))).toEqual([expect.any(Number), b!, a!])
  })

  test('with a seed it is the same whatever its id', async () => {
    const [a, b, c, d] = await wide(diced('a', 2), diced('b', 2), diced('c', 3), diced('d', 'a'))
    expect(b).toBe(a!)
    expect(c).not.toBe(a!)
    expect([d!]).toEqual(await wide(diced('a')))
  })

  test('without dice one run is enough for all', async () => {
    const { house } = await fillProps(furnished(chair(), chair({ id: 'b' }), chair({ id: 'c', seed: 5 })), FILES)
    const [first, ...others] = house.objects.map(({ parts }) => parts)
    for (const parts of others) expect(parts).toBe(first!)
  })
})

describe('checked, drawn and read like any piece', () => {
  const house = furnished(
    chair({ position: [2, 2.6], options: { width: 1.2 } }),
    { id: 'table', from: 'table.prop.ts', position: [3, 1] },
    { id: 'lamp', from: 'lamp.prop.ts', position: [0.4, 1.5], rotation: 90 },
  )

  test('size, room around it, height, light and power', async () => {
    const { house: full, of } = await fillProps(house, FILES)
    const [seat, , lamp] = full.objects
    // 0.9 deep in front of the wall at 3: it is in it. As a box of 0.5 it is not.
    expect(placementWarnings(full, ['chair']).join()).toContain('wall')
    expect(placementWarnings(house, ['chair'])).toEqual([])
    expect(checkHouse(house, { props: of }).map(({ id }) => id)).toContain('chair')
    expect(lamp!.lift).toBe(1.6)
    expect(switched(full, 'lamp')?.kind).toBe('lamp')
    expect(powerOf(full).devices.get('lamp')?.watts).toBe(10)
    expect(describeHouse(full, 'chair')).toContain('1.2x0.9x0.5, from chair.prop.ts')
    expect(describeHouse(full, 'chair')).not.toContain('"shape"')
    expect(planSheet(full, full.floors[0]!, 'Plan')!.svg).toContain('Armchair')
    const materials = new MaterialLibrary()
    const { children } = buildObject(seat!, materials, full.scene)
    expect(children.length).toBeGreaterThan(0)
    expect(shapeOf(seat!).length).toBe(2)
  })

  test('checked as it was written: one that is filled in has other paths than its file', async () => {
    const { house: full, of } = await fillProps(furnished(chair(), chair({ id: 'b', position: [1, 1] })), FILES)
    const says = 'the one that was written'
    expect(() => checkHouse(full)).toThrow(says)
    expect(() => checkHouse(full, { props: of })).toThrow(says)
    // What is no house at all is told as ever.
    for (const none of [null, 5, {}, { objects: 5 }, { objects: [null] }])
      expect(checkHouse(none)[0]!.severity).toBe('error')
  })

  test('a small thing is put on a table from a file, at its height', async () => {
    const small: HouseObject = { id: 'vase', type: 'candles', size: [0.2, 0.2, 0.2], position: [3, 1], rotation: 0 }
    const full = (await fillProps(house, FILES)).house
    const put = onTop(full, { ...small, floor: 'ground' }, () => [3, 1])
    expect(put?.lift).toBe(0.6)
  })

  test('nobody has run it yet: a box of half a metre, and nothing fails', () => {
    expect(objectSize(house.objects[0]!)).toEqual([0.5, 0.5, 0.5])
    expect(checkHouse(house)).toEqual([])
    expect(describeHouse(house)).toContain('0.5x0.5x0.5, from chair.prop.ts')
    expect(planSheet(house, house.floors[0]!, 'Plan')).toBeDefined()
    expect(shapeOf(house.objects[0]!)).toHaveLength(1)
    expect(powerOf(house).devices).toBeDefined()
    expect(switched(house, 'lamp')).toBeUndefined()
    const { children } = buildObject(house.objects[0]!, new MaterialLibrary(), house.scene)
    expect(children).toHaveLength(1)
  })

  test('its colors are in its file: there is nothing to paint', async () => {
    const { house: full } = await fillProps(house, FILES)
    for (const one of [house, full]) expect(slotsOf(one, 'chair')).toEqual([])
    expect(paintOps(full, slotsOf(full, 'room')[0]!, '#ffffff', false)).toHaveLength(1)
    expect(() => applyOps(house, [{ op: 'set', id: 'chair', item: { surface: 'red' } }])).toThrow('set those of its')
  })
})

describe('what is wrong with one', () => {
  test('is an error at the thing that names it, with the line in its file; the rest is there', async () => {
    const files = {
      ...FILES,
      'broken.prop.ts': `export default () => ({ parts: [\n  part('leg', { shape: 'box' })\n] })`,
    }
    const house = furnished(chair(), { id: 'stool', from: 'broken.prop.ts', position: [1, 1] })
    const { house: full, problems, of } = await fillProps(house, files)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatchObject({ severity: 'error', id: 'stool', path: ['objects', 1, 'from'], field: 'from' })
    expect(problems[0]!.message).toStartWith('object "stool": the file "broken.prop.ts", line 2, stopped: ')
    expect(problems[0]!.message).toContain('needs size')
    expect(full.objects[0]!.parts).toHaveLength(2)
    expect(objectSize(full.objects[1]!)).toEqual([0.5, 0.5, 0.5])
    expect(checkHouse(house, { files, props: of })).toEqual(problems)
  })

  test('every kind of it', async () => {
    const says = (text: string) => [`object "chair": the file "chair.prop.ts"${text}`]
    const files = (content: Files[string]) => ({ 'chair.prop.ts': content })
    expect(await errorsOf(chair(), {})).toEqual(says(' is missing'))
    expect(await errorsOf(chair(), files(new Error('no permission')))).toEqual(says(" can't be read: no permission"))
    expect((await errorsOf(chair(), files('const a = 1\nconst = 2')))[0]).toStartWith(says(", line 2, can't run: ")[0]!)
    expect((await errorsOf(chair(), files(piece(''))))[0]).toStartWith(says(' makes no parts: ')[0]!)
    expect((await errorsOf(chair(), files('x'.repeat(200_000))))[0]).toContain('is longer than 150,000 letters')
    // As such files were before.
    expect((await errorsOf(chair(), files("const wide = param('width', 0.8)\npart('a', {})")))[0]).toContain(
      'can\'t run: there is no "export default function (where, dice, set)" that gives back { name, parts: ',
    )
    expect((await errorsOf(chair(), files(`export const options = { width: {} }\n${piece(BOX)}`)))[0]).toStartWith(
      says(`, line 1, can't run: option "width": type must be`)[0]!,
    )
    const options = (given: HouseObject['options']) => errorsOf(chair({ options: given }))
    expect(await options({ widht: 1 })).toEqual(says(' has no option "widht"; did you mean "width"?'))
    expect(await options({ width: 9 })).toEqual(
      says(' takes a number from 0.6 to 1.4 for width, got 9; without it, it is 0.8'),
    )
    expect(await options({ cushion: 1 })).toEqual(
      says(' takes true or false for cushion, got 1; without it, it is true'),
    )
    expect((await options({ fabric: 'red' }))[0]).toContain('takes a color as #rrggbb, like #c8a27a for fabric')
    for (const name of ['size', 'seat', ''])
      expect((await options({ [name]: 1 }))[0], name).toContain(`has no option "${name}"`)
    // The color of a cushion that is taken away for now.
    expect(await options({ cushion: false, cushionColor: '#112233' })).toEqual([])
  })

  test('is told of what is given back, with its line where it has one', async () => {
    const made = `const a = ${BOX}`
    const back = (what: string, before = made) => `export default (where, dice) => {\n${before}\n  return ${what}\n}`
    const said = async (text: string) => {
      const { parts, problems } = await checkProp(text)
      expect(parts).toBeUndefined()
      return problems.map(({ line, message }) => [line, message])
    }
    const like = 'give back { name, parts: [part(…), …] }'
    expect(await said(back('[a]'))).toEqual([[undefined, expect.stringContaining(`: ${like}`)]])
    expect(await said(back('undefined'))).toEqual([[undefined, `gives back null: ${like}`]])
    expect(await said(back('{ parts: [a], colour: 1 }'))).toEqual([
      [undefined, 'gives back "colour", but there is only name, as, lift and parts'],
    ])
    expect(await said(back('{ parts: [a, a] }'))).toEqual([[2, 'gives back "a" twice']])
    expect(await said(back(`{ parts: [{ name: 'b', shape: 'box' }] }`))).toEqual([
      [undefined, expect.stringContaining('gives back something that no part(…) or put(…) made: {"name":"b"')],
    ])
    // Changed after it was made, and wrong since.
    expect(await said(back('{ parts: [{ ...a, size: 3 }] }'))).toEqual([
      [undefined, expect.stringContaining('gives back what is no piece: part "a": size must be')],
    ])
    expect(await said(back('{ lift: "high", parts: [a] }'))).toEqual([
      [undefined, expect.stringContaining('gives back what is no piece: lift must be')],
    ])
    expect(await said(back('{ parts: [] }', `${made}\nconst b = part('a', { shape: 'box' })`))).toEqual([
      [3, 'stopped: there is a "a" already: each has a name of its own'],
    ])
    expect(await said(back('{ parts: [a] }', `${made}\nconst b = part('b')`))).toEqual([
      [3, 'stopped: part("b", { … }): the fields are missing'],
    ])
  })

  test('a part that is not given back is a warning at its line, and the piece is there', async () => {
    const lost = `const leg = (n) =>\n  part('leg ' + n, { shape: 'box', size: [1, 1, 1], surface: 'wood' })\nleg(1); leg(2)`
    const text = piece(BOX, lost)
    const { parts, problems } = await checkProp(text)
    expect(parts!.map(({ name }) => name)).toEqual(['a'])
    expect(problems).toEqual([
      {
        severity: 'warning',
        message:
          'part "leg 1" and 1 more are made but not given back: put what part(…) returns into parts, or make it only when it is needed',
        line: 3,
      },
    ])
    // In a house it is no fault of the thing that names it.
    const house = furnished({ id: 'a', from: 'a.prop.ts' })
    const { problems: found, of } = await fillProps(house, { 'a.prop.ts': text })
    expect(found).toEqual([])
    expect(checkHouse(house, { props: of, placement: false })).toEqual([])
  })

  test('options that are none are told by the check, whoever comes first', async () => {
    const house = furnished(chair({ options: null as never }))
    expect((await fillProps(house, FILES)).problems).toEqual([])
    expect((await checkProp(CHAIR, { options: null as never })).problems).toEqual([])
    const ops = [{ op: 'set', id: 'chair', item: { position: [1, 1] } }]
    const { of } = await fillProps(furnished(chair()), FILES)
    expect(() => applyOps(house, ops, undefined, { props: of })).toThrow('options')
    expect(await editWithProps(house, ops, (name) => FILES[name]).catch(String)).toContain('options')
  })

  test('a wrong option is an error at that option', async () => {
    const { problems } = await fillProps(furnished(chair({ options: { width: 9 } })), FILES)
    expect(problems[0]).toMatchObject({ path: ['objects', 0, 'options', 'width'], field: 'width', id: 'chair' })
  })

  test('a file that is missing is told once', async () => {
    const house = furnished(chair())
    const { of } = await fillProps(house, {})
    expect(checkHouse(house, { files: {}, props: of, placement: false })).toHaveLength(1)
  })

  test('a material there is not is told at the name of the file', async () => {
    const files = { 'chair.prop.ts': CHAIR.replace('`fabric:', '`fabrik:') }
    const house = furnished(chair(), chair({ id: 'b', position: [1, 1] }))
    const { of } = await fillProps(house, files)
    const found = checkHouse(house, { props: of, placement: false })
    expect(found.map(({ id, path, severity }) => [id, path, severity])).toEqual([
      ['chair', ['objects', 0, 'from'], 'warning'],
      ['b', ['objects', 1, 'from'], 'warning'],
    ])
  })
})

describe('time', () => {
  const ENDLESS = `export const options = { a: { type: 'integer', minimum: 0, maximum: 9, default: 1 } }\nexport default () => {\n  while (true) {}\n}`

  test('one that comes to no end runs once, whatever its options; the others are there', async () => {
    const house = furnished(
      ...[1, 2, 3, 4].map((a) => ({ id: `x${a}`, from: 'endless.prop.ts', options: { a } })),
      chair(),
    )
    // Four runs of 3 s would not fit into this.
    const files = { ...FILES, 'endless.prop.ts': ENDLESS }
    const { house: full, problems } = await fillProps(house, files, { timeout: 8000 })
    expect(problems.map(({ message }) => message)).toEqual(
      [1, 2, 3, 4].map((a) => `object "x${a}": the file "endless.prop.ts" comes to no end: a run may take 3 s`),
    )
    expect(full.objects.at(-1)!.parts).toHaveLength(2)
  }, 15_000)

  test('all together have an end, and the next time those that were late may be there', async () => {
    const house = furnished({ id: 'x', from: 'endless.prop.ts' }, chair())
    const files = { ...FILES, 'endless.prop.ts': ENDLESS }
    const late = await fillProps(house, files, { timeout: 200 })
    expect(late.problems).toHaveLength(2)
    expect(late.problems[1]!.message).toContain('had no time left: all props of a house may take 0.2 s')
    const next = await fillProps(furnished(chair()), files, { before: late })
    expect(next.problems).toEqual([])
  })

  test('its options, or its sliders in a copy: that is told, too', async () => {
    const before = `while (true) {}\n${piece(BOX)}`
    expect((await propOptions(before, { timeout: 200 })).problems).toMatchObject([{ severity: 'error', endless: true }])
    const recipe = { steps: [before], controls: [], values: {}, file: { seed: 1, high: 2.5 } }
    expect(await rebuild(recipe, undefined, Date.now() + 200)).toMatchObject({ stopped: [0], endless: true })
  })

  test('a caller can stop it', async () => {
    const files = { 'chair.prop.ts': ENDLESS }
    const stop = new AbortController()
    setTimeout(() => stop.abort(new Error('closed')), 50)
    expect(await fillProps(furnished(chair()), files, { signal: stop.signal }).catch(String)).toContain('closed')
    expect(await fillProps(furnished(chair()), files, { signal: stop.signal }).catch(String)).toContain('closed')
  })
})

describe('what is filled in never gets into a file', () => {
  test('the types say so, and what has none is refused', async () => {
    const written = furnished(chair())
    const { house: full } = await fillProps(written, FILES)
    const store = new HouseStore({ original: written })
    const says = 'the one that was written'
    // @ts-expect-error a filled house
    expect(() => applyOps(full, [{ op: 'remove', id: 'chair' }])).toThrow(says)
    // @ts-expect-error a filled house
    expect(() => store.commit(full, 'x')).toThrow(says)
    // @ts-expect-error a filled house
    expect(() => store.replace(full)).toThrow(says)
    // @ts-expect-error a filled house
    expect(() => packHouse({ name: 'x', house: full, original: written })).toThrow(says)
    // @ts-expect-error a filled house
    expect(await fillProps(full, FILES).catch(String)).toContain(says)
    // @ts-expect-error a filled house
    expect(() => new HouseStore({ original: full })).toThrow(says)
    // A copy would no longer be known as one.
    // @ts-expect-error a filled house
    expect(() => renamed(full, {})).toThrow(says)
    expect(store.house).toBe(written)
  })

  test('a file that was written from one says what is wrong with it', async () => {
    const { house: full } = await fillProps(furnished(chair()), FILES)
    expect(validateHouse(JSON.parse(JSON.stringify(full)))[0]).toContain('has from and parts')
  })
})

describe('changing a house with props', () => {
  test('ops leave the names, and place things by their real size', async () => {
    const house = furnished({ id: 'table', from: 'table.prop.ts', position: [3, 1] })
    const { of } = await fillProps(house, FILES)
    const add = { op: 'add', to: 'objects', item: { id: 'candles', type: 'candles', place: { on: 'table' } } }
    const { house: laid } = applyOps(house, [add], undefined, { props: of })
    expect(laid.objects[0]).toEqual(house.objects[0]!)
    expect(laid.objects[1]!).toMatchObject({ stands: 'table' })
    const { house: seen } = await fillProps(laid, FILES)
    expect(liftOf(seen, seen.objects[1]!)).toBe(0.6)
    // What stands on it goes along, also when it gets higher.
    const after = await editWithProps(
      laid,
      [
        { op: 'set', id: 'table', item: { position: [2.5, 1.2] } },
        { op: 'set', id: 'table', item: { options: { height: 0.8 } } },
      ],
      (name) => FILES[name],
    )
    expect(after.house.objects).toEqual([
      { ...house.objects[0]!, position: [2.5, 1.2], options: { height: 0.8 } },
      { ...laid.objects[1]!, position: [2.5, 1.2] },
    ])
    expect(after.changed).toEqual(['table', 'candles'])
    expect(after.summary.join()).not.toContain('parts')
  })

  test('a new one stands at the wall with its own depth, and hangs where its file says', async () => {
    const place = { room: 'room', against: 'north' }
    const read: string[] = []
    const ops = [
      { op: 'add', to: 'objects', item: { ...chair({ options: { width: 1.2 } }), type: 'custom', place } },
      {
        op: 'add',
        to: 'objects',
        item: { id: 'lamp', type: 'custom', from: 'lamp.prop.ts', place: { above: 'chair' } },
      },
    ]
    const house = furnished()
    const { house: after, of } = await editWithProps(house, ops, (name) => (read.push(name), FILES[name]))
    const [seat, lamp] = after.objects
    // The wall is 0.16 thick around y = 3.
    expect(seat!.position[1]).toBeCloseTo(3 - 0.08 - 0.45, 1)
    expect(seat).toMatchObject({ from: 'chair.prop.ts', options: { width: 1.2 } })
    expect(Object.keys(seat!)).not.toContain('parts')
    expect(of(lamp!)?.lift).toBe(1.6)
    expect(read.toSorted()).toEqual(['chair.prop.ts', 'lamp.prop.ts'])
    expect(validateHouse(after)).toEqual([])
  })

  test('one that hangs by itself stands on what it is put on, and stays there when its file changes', async () => {
    const files = { ...FILES, 'low.prop.ts': LAMP.replace('1.6', '0.6') }
    const house = furnished({ id: 'table', from: 'table.prop.ts', position: [3, 1] })
    const read = (name: string) => (files as Files)[name]
    const item = (from: string) => ({ id: 'lamp', type: 'custom', from, place: { on: 'table' } })
    for (const from of ['lamp.prop.ts', 'low.prop.ts']) {
      const { house: added } = await editWithProps(house, [{ op: 'add', to: 'objects', item: item(from) }], read)
      expect(added.objects[1]!, from).toMatchObject({ stands: 'table' })
      expect(added.objects[1]!.lift, from).toBeUndefined()
      const hung = furnished({ id: 'table', from: 'table.prop.ts', position: [3, 1] }, { id: 'lamp', from })
      const put = [{ op: 'set', id: 'lamp', item: { place: { on: 'table' } } }]
      expect((await editWithProps(hung, put, read)).house.objects[1]!.stands, from).toBe('table')
      // Elsewhere in the room it hangs as high as its file says, and that is not written.
      const moved = [{ op: 'set', id: 'lamp', item: { place: { room: 'room', against: 'west' } } }]
      expect((await editWithProps(hung, moved, read)).house.objects[1]).not.toHaveProperty('lift')
    }
  })

  test('naming one that is broken is refused; one that is broken already is in nobody’s way', async () => {
    const read = (name: string) => FILES[name]
    const house = furnished({ id: 'gone', from: 'gone.prop.ts' })
    const add = (item: object) => editWithProps(house, [{ op: 'add', to: 'objects', item }], read)
    const place = { room: 'room' }
    expect(await add({ type: 'custom', from: 'no.prop.ts', place }).catch(String)).toContain(
      'the file "no.prop.ts" is missing',
    )
    expect(await add({ ...chair({ options: { width: 9 } }), type: 'custom', place }).catch(String)).toContain(
      'for width, got 9',
    )
    expect(await add({ type: 'custom', from: 5, place }).catch(String)).toContain('from must be a text')
    const { house: after } = await editWithProps(house, [{ op: 'set', id: 'gone', item: { position: [1, 1] } }], read)
    expect(after.objects[0]!.position).toEqual([1, 1])
    // Changing house.look or room.look to point a kind at a missing file is refused, without blaming `gone`.
    const withChair = furnished(
      { id: 'gone', from: 'gone.prop.ts' },
      { id: 'seat', from: 'armchair', position: [1, 1] },
    )
    const breakLook = { look: { kinds: { armchair: 'missing.prop.ts' } } }
    for (const id of ['house', 'room']) {
      const err = await editWithProps(withChair, [{ op: 'set', id, changes: breakLook }], read).catch(String)
      expect(err).toContain('object "seat": the file "missing.prop.ts" is missing')
      expect(err).not.toContain('gone.prop.ts')
    }
  })

  test('new looks take the place of the old ones', () => {
    const parts = [{ name: 'a', shape: 'box', size: [1, 1, 1], surface: 'wood' }]
    const house = furnished(chair({ options: { width: 1 } }))
    const set = (from: House, item: object) => applyOps(from, [{ op: 'set', id: 'chair', item }]).house
    const own = set(house, { parts })
    expect(own.objects[0]).toMatchObject({ parts })
    expect(own.objects[0]).not.toHaveProperty('from')
    expect(own.objects[0]).not.toHaveProperty('options')
    const named = set(own, { from: 'table.prop.ts' }).objects[0]!
    expect([named.from, named.parts]).toEqual(['table.prop.ts', undefined])
    expect(set(house, { from: 'table.prop.ts' }).objects[0]).not.toHaveProperty('options')
    expect(set(house, { type: 'sofa' }).objects[0]).toEqual({
      id: 'chair',
      type: 'sofa',
      floor: 'ground',
      position: [2, 1.5],
      rotation: 0,
    })
  })

  test('a copy of a thing names its file, too', async () => {
    const { house: full } = await fillProps(furnished(chair({ options: { width: 1 } })), FILES)
    expect(pieceOf(full.objects[0]!)).toEqual({ type: 'custom', from: 'chair.prop.ts', options: { width: 1 } })
  })
})

const fileOf = async (object: Parameters<typeof propText>[0]) => {
  const made = await propText(object)
  if (made.text === undefined) throw new Error(made.problem)
  return made
}

describe('named and copied', () => {
  test('a copy is complete, looks the same and keeps its sliders', async () => {
    const house = furnished(chair({ options: { width: 1, cushion: false } }), {
      id: 'lamp',
      from: 'lamp.prop.ts',
      name: 'Mine',
    })
    const { house: full } = await fillProps(house, FILES)
    const { house: whole, problems } = await freezeHouse(house, FILES)
    expect(problems).toEqual([])
    expect(filesOf(whole)).toEqual([])
    expect(checkHouse(JSON.parse(JSON.stringify(whole)), { placement: false })).toEqual([])
    const [seat, lamp] = whole.objects
    expect(seat!.parts).toEqual(full.objects[0]!.parts!)
    expect(seat!.name).toBe('Armchair')
    expect(lamp).toMatchObject({ name: 'Mine', lift: 1.6 })
    // What it has no option for is left out, as with every recipe.
    const { draft, stopped } = await rebuild(
      { ...seat!.recipe!, values: { width: 1.2, gone: 3, fabric: 'red' } },
      undefined,
    )
    expect(stopped).toEqual([])
    expect(draft.parts[0]!.size![0]).toBe(1.2)
    expect(draft.parts).toHaveLength(2)
  })

  test('only some of them, and not what is broken', async () => {
    const house = furnished(chair(), chair({ id: 'b' }), { id: 'gone', from: 'gone.prop.ts' })
    const one = await freezeHouse(house, FILES, { ids: ['b'] })
    expect(one.house.objects.map(({ from }) => from)).toEqual(['chair.prop.ts', undefined, 'gone.prop.ts'])
    expect(one.problems).toEqual([])
    const all = await freezeHouse(house, FILES)
    expect(all.problems.map(({ id }) => id)).toEqual(['gone'])
    expect(all.house.objects[2]).toBe(house.objects[2]!)
  })

  test('a house in one file has its props in it', async () => {
    const house = furnished(chair())
    const parcel = (one: House) => ({ name: 'x', house: one, original: one })
    expect(() => packHouse(parcel(house))).toThrow('object "chair" names the file "chair.prop.ts"')
    const { house: whole } = await freezeHouse(house, FILES)
    expect(unpackHouse(packHouse(parcel(whole))).house.objects[0]!.recipe!.steps).toEqual([CHAIR])
    const text = packHouse(parcel(exampleHouse()))
    const smuggled = { ...JSON.parse(text), house }
    expect(() => unpackHouse(JSON.stringify(smuggled))).toThrow('a prop is not in the file')
    // A photo may be shown by a file only.
    const photo = { image: 'data:image/png;base64,AAAA', size: [1, 1] as [number, number] }
    expect(withoutUnused({ ...house, materials: { photo } }).materials).toEqual({ photo })
  })

  test('a named piece, copied, is the same file again', async () => {
    const { house } = await freezeHouse(furnished(chair({ options: { width: 1 } })), FILES)
    expect(await propText(house.objects[0]!)).toEqual({ text: CHAIR, options: { width: 1 }, seed: 'chair' })
  })

  test('a piece of the workshop, all its programs together', async () => {
    const steps = [
      `const w = param('width', 0.5, {min: 0.3, max: 0.9})\npart('top', {shape: 'box', size: [w, 0.3, 0.03], at: [0, 0, 0.4], surface: 'wood'})\nlook()`,
      `const w = param('width')\npart('leg', {shape: 'box', size: [0.04, 0.04, 0.4], at: [w / 2 - 0.04, 0.1, 0], mirror: 'xy', surface: 'wood'})\nif (w < 1) setParam('width', 0.8)\nreturn parts()`,
    ]
    const values = { width: 0.8, gone: 3 }
    const { draft } = await rebuild({ steps, values }, undefined)
    const inline = { type: 'custom', parts: draft.parts, recipe: { steps, values, controls: draft.controls } }
    const { text, options, fixed } = await fileOf(inline)
    expect([options, fixed]).toEqual([{ width: 0.8 }, undefined])
    expect((await propOptions(text)).schema!.properties).toEqual({
      width: { type: 'number', axis: 'width', minimum: 0.3, maximum: 0.9, multipleOf: 0.01, default: 0.5 },
    })
    const files = { 'stool.prop.ts': text }
    const { house, problems } = await fillProps(furnished({ id: 'a', from: 'stool.prop.ts', options }), files)
    expect(problems).toEqual([])
    expect(objectSize(house.objects[0]!)).toEqual(objectSize(inline))
    expect(house.objects[0]!.parts![1]).toEqual({ ...draft.parts[1]!, at: [0.36, 0.1, 0] })
  })

  test('what only the workshop does is nothing in a file, wherever it stands', async () => {
    const box = (name: string, wide: string) =>
      `part('${name}', { shape: 'box', size: [${wide}, 1, 1], surface: 'wood' })`
    const steps = [
      `import type { Surface } from 'formhouse'\nconst wide = param('wide', true)\nif (wide)\n  setParam('high', 1)\n${box('a', '1')}\n;\nif (!wide)\n  look()\nelse\n  ${box('b', '1')}`,
      `import type { Surface } from 'formhouse'\nconst w: number = param('w', 1, { min: 0.5, max: 2 })\nconst show = (name: string) => ${box('c', 'w')}\nshow('c')\nconst seen = look()`,
    ]
    for (const some of [steps, steps.slice(0, 1), steps.slice(1)]) {
      const pieceOf = async (values: Record<string, boolean | number>) => {
        const { draft, stopped } = await rebuild({ steps: some, values }, undefined)
        expect(stopped).toEqual([])
        return draft
      }
      const { parts, controls } = await pieceOf({})
      const made = await propText({ type: 'custom', parts, recipe: { steps: some, values: {}, controls } })
      expect(made.problem).toBeUndefined()
      // Also with values it was never tried with.
      for (const values of [{}, { wide: false }, { w: 2 }]) {
        const known = Object.fromEntries(
          Object.entries(values).filter(([name]) => controls.some((one) => one.name === name)),
        )
        const check = await checkProp(made.text!, { options: known })
        expect(check.parts).toEqual((await pieceOf(known)).parts)
      }
    }
  })

  test('parts alone are a file without sliders', async () => {
    const parts: HouseObject['parts'] = [
      { shape: 'box', size: [1, 1, 0.5], surface: 'wood', at: [0, 0, 0] },
      { shape: 'text', text: 'say "size": hi', size: [1, 0.01, 0.2], at: [0, 0, 0.5], surface: '#112233' },
    ]
    const { text } = await propText({ type: 'custom', name: 'Sign', parts })
    const check = await checkProp(text!)
    expect(check).toMatchObject({ name: 'Sign', controls: [], problems: [] })
    expect(check.parts!.map(({ name: _, ...part }) => part)).toEqual(parts)
  })

  test('parts that are changed, copied, moved and taken away, and what was there before the programs', async () => {
    const box = (more = '') => `{ shape: 'box', size: [1, 1, high], surface: 'wood'${more} }`
    const recipe = {
      base: [{ name: 'foot', shape: 'box', size: [1, 1, 0.1], surface: 'brick' }] as HouseObject['parts'],
      steps: [
        `piece({ name: 'Boxes', lift: null })\nconst high = param('how high', 0.5, { min: 0.2, max: 1 })\nfor (const id of ['a 1', 'a 2', 'b']) part(id, ${box()})`,
        `remove('a*')\nmove('b', [0, 0, 0.1])\npart('b', { round: 0.02, mirror: null })`,
        `for (const p of parts()) if (p.surface === 'wood') part(p.name, { surface: 'wood:#aa7744' })\nproblems()`,
      ],
      controls: [],
      values: { 'how high': 0.7 },
    }
    const { draft } = await rebuild(recipe, undefined)
    const made = await fileOf({ type: 'custom', parts: draft.parts, recipe })
    expect([made.options, made.fixed]).toEqual([{ howHigh: 0.7 }, undefined])
    const check = await checkProp(made.text, { options: made.options })
    expect(check.parts).toEqual(draft.parts)
    expect(check).toMatchObject({ name: 'Boxes', controls: [{ name: 'howHigh', value: 0.7, initial: 0.5 }] })
    expect((await propOptions(made.text)).schema!.properties.howHigh).toMatchObject({ title: 'how high' })
  })

  test('an arc of the workshop is the same in a file', async () => {
    const steps = [
      `const r = param('radius', 1, { min: 0.5, max: 3 })
part('rail', { shape: 'tube', ...arc({ radius: r, from: 0, to: 200, z: 0.5 }), thick: 0.04, surface: 'wood' })
part('hoop', { shape: 'tube', ...arc({ center: [0.1, 0], radius: r / 3 }), thick: 0.04, surface: 'wood' })`,
    ]
    const { draft } = await rebuild({ steps, values: {} }, undefined)
    const made = await fileOf({ type: 'custom', parts: draft.parts, recipe: { steps, values: {}, controls: [] } })
    expect(made.fixed).toBeUndefined()
    const wide = await rebuild({ steps, values: { radius: 2 } }, undefined)
    // A file has its numbers to a tenth of a millimetre.
    const parts = JSON.parse(JSON.stringify(wide.draft.parts, (_, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v))) // prettier-ignore
    expect((await checkProp(made.text, { options: { radius: 2 } })).parts).toEqual(parts)
  })

  test('what no file can do is one with the parts as they are, and it says why', async () => {
    const parts: HouseObject['parts'] = [{ name: 'a', shape: 'box', size: [1, 1, 1], surface: 'wood' }]
    const made = async (steps: string[]) => {
      const { text, fixed, options } = await fileOf({
        type: 'custom',
        parts,
        recipe: { steps, controls: [], values: {} },
      })
      expect([(await checkProp(text)).parts, options]).toEqual([parts, {}])
      return fixed
    }
    expect(await made([`${BOX}\nmine()`])).toBe('its programs use mine(), which only the workshop has')
    expect(await made([`part('a', {shape: 'box', size: [1, 1, 2], surface: 'wood'})`])).toContain('something else')
    expect(await made([BOX])).toBeUndefined()
    // Workshop recipes using box(), arcPoints() and offset() convert cleanly to files.
    const helperSteps = [
      `const w = param('width', 0.6, { min: 0.4, max: 1 })
const outer = [[-w / 2, 0], [w / 2, 0], ...arcPoints({ center: [0, 0.5], radius: w / 2, from: 0, to: 180 })]
part('frame', { shape: 'outline', outline: outer, holes: [offset(outer, -0.04)], thick: 0.03, surface: 'wood' })
const { top } = box('frame')
part('cap', { shape: 'box', size: [0.1, 0.04, 0.04], at: [0, 0, top], surface: 'wood' })`,
    ]
    const rebuilt = await rebuild({ steps: helperSteps, values: {} }, undefined)
    const exported = await fileOf({
      type: 'custom',
      parts: rebuilt.draft.parts,
      recipe: { steps: helperSteps, values: {}, controls: [] },
    })
    expect(exported.fixed).toBeUndefined()
    expect((await checkProp(exported.text, { options: { width: 0.8 } })).parts).toEqual(
      (await rebuild({ steps: helperSteps, values: { width: 0.8 } }, undefined)).draft.parts.map((p) =>
        JSON.parse(JSON.stringify(p, (_, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 + 0 : v))),
      ),
    )
    // Painted by hand since.
    const { house } = await freezeHouse(furnished(chair()), FILES)
    const object = house.objects[0]!
    const painted = { ...object, recipe: { ...object.recipe!, steps: [CHAIR, 'const nothing = 1'] } }
    expect((await fileOf(painted)).fixed).toBe('it was changed since it was copied from its file')
    expect((await propText({ type: 'sofa' })).problem).toContain('made of parts')
  })

  test('the workshop goes on with a copy: what is built there comes after its file', async () => {
    const { house } = await freezeHouse(furnished(chair({ options: { width: 1 } })), FILES)
    const { recipe } = house.objects[0]!
    const store = new HouseStore({ original: bench(pieceOf(house.objects[0]!)) })
    const tool = designTool(store, { capture: async () => '', show: () => {} })
    await tool.handler({
      label: 'x',
      code: `const wide = param('width')\npart('foot', { shape: 'box', size: [wide, 0.1, 0.1], surface: 'wood' })\nsetParam('cushion', false)`,
    })
    const made = store.house.objects[0]!
    expect(made.recipe).toMatchObject({ file: recipe!.file!, values: { width: 1, cushion: false } })
    expect(made.recipe!.steps[0]).toBe(CHAIR)
    expect(made.parts!.map(({ name, size }) => [name, size![0]])).toEqual([
      ['seat', 1],
      ['foot', 1],
    ])
    const { parts } = (await adjusted(made, { width: 1.3 }, undefined))!
    expect(parts.map(({ size }) => size![0])).toEqual([1.3, 1.3])
  })
})

describe('things on a piece', () => {
  const TRAY = `export const options = { cups: { type: 'integer', minimum: 0, maximum: 9, default: 2 } }
export default (where, dice, set) => ({ name: 'Tray', parts: [
  part('tray', { shape: 'box', size: [0.4, 0.3, 0.02], surface: 'wood' }),
  Array.from({ length: set.cups }, (_, i) =>
    put(\`cup-\${i + 1}\`, { from: 'cup.prop.ts', options: { high: 0.1 }, at: [0.1 * i, 0, 0.02], turn: 90 })),
] })`
  const CUP = `export const options = { high: { type: 'number', minimum: 0.05, maximum: 0.2, default: 0.08 } }
export default (where, dice, { high }) => ({ parts: [
  part('cup', { shape: 'cylinder', size: [0.06, 0.06, high], surface: dice.pick('glaze', ['#112233', '#223344', '#334455', '#445566', '#556677']) }),
  part('handle', { shape: 'box', size: [0.02, 0.01, 0.04], at: [0.04, 0, 0.02], surface: 'wood' }),
] })`
  const DISK: Files = { 'tray.prop.ts': TRAY, 'cup.prop.ts': CUP }
  const tray = (more: Partial<HouseObject> = {}): Given => ({ id: 'tray', from: 'tray.prop.ts', ...more })
  const only = { 'tray.prop.ts': TRAY }

  test('are parts of it, where they are put and with names of their own', async () => {
    const { house, problems, puts, of } = await fillProps(furnished(tray()), DISK)
    expect([problems, puts]).toEqual([[], ['cup.prop.ts']])
    const [piece] = house.objects
    expect(piece!.parts!.map(({ name, at }) => [name, at])).toEqual([
      ['tray', undefined],
      ['cup-1.cup', [0, 0, 0.02]],
      ['cup-1.handle', [0, 0.04, 0.04]],
      ['cup-2.cup', [0.1, 0, 0.02]],
      ['cup-2.handle', [0.1, 0.04, 0.04]],
    ])
    expect(piece!.name).toBe('Tray')
    expect(objectSize(piece!)[2]).toBe(0.12)
    expect(of(house.objects[0]!)!.puts).toEqual(['cup.prop.ts'])
  })

  test('have a seed that follows from that of the piece', async () => {
    const glazes = async (seed: number, text = TRAY) => {
      const { parts } = await checkProp(text, { seed, options: { cups: 9 }, files: DISK })
      return parts!.filter(({ name }) => name!.endsWith('.cup')).map(({ surface }) => surface)
    }
    expect(await glazes(1)).toEqual(await glazes(1))
    expect(await glazes(1)).not.toEqual(await glazes(2))
    expect(new Set(await glazes(1)).size).toBeGreaterThan(1)
    expect(new Set(await glazes(1, TRAY.replace('turn: 90', 'turn: 90, seed: 5'))).size).toBe(1)
  })

  test('are read when somebody asks for them, each once; or named for who reads', async () => {
    const reads: string[] = []
    const read = (name: string) => (reads.push(name), DISK[name])
    const house = furnished(tray(), tray({ id: 'b', options: { cups: 1 } }))
    const { problems, puts, of } = await fillProps(house, only, { read })
    expect([problems, reads]).toEqual([[], ['cup.prop.ts']])
    // Another cup: the tray is made again, though its own file is the same.
    const other = await fillProps(house, only, { before: { of }, read: () => CUP.replace('0.06, 0.06', '0.09, 0.09') })
    expect(other.house.objects[0]!.parts![1]!.size![0]).toBe(0.09)
    const without = await fillProps(furnished(tray({ options: { cups: 1 } })), only)
    expect(without.puts).toEqual(puts)
    expect(without.problems.map(({ message }) => message)).toEqual([
      'object "tray": the file "tray.prop.ts", line 5, put "cup-1": the file "cup.prop.ts" is missing',
    ])
    expect(without.house.objects[0]!.parts).toHaveLength(1)
  })

  test('that fail are left out, and it is told whose fault it is', async () => {
    const said = async (cup: string, text = TRAY) => {
      const { parts, problems } = await checkProp(text, { options: { cups: 1 }, files: { 'cup.prop.ts': cup } })
      expect(parts!.map(({ name }) => name)).toEqual(['tray'])
      return problems.map(({ line, message, severity }) => [line, message, severity])
    }
    expect(await said(CUP.replace('[0.02, 0.01, 0.04]', '3'))).toEqual([
      [
        5,
        expect.stringContaining('put "cup-1": the file "cup.prop.ts", line 4, stopped: part "handle": size'),
        'error',
      ],
    ])
    expect(await said(CUP, TRAY.replace('high: 0.1', 'hihgh: 0.1'))).toEqual([
      [5, 'put "cup-1": the file "cup.prop.ts" has no option "hihgh"; did you mean "high"?', 'error'],
    ])
    const stopped = async (fields: string) => {
      const text = TRAY.replace(
        "{ from: 'cup.prop.ts', options: { high: 0.1 }, at: [0.1 * i, 0, 0.02], turn: 90 }",
        fields,
      )
      const { parts, problems } = await checkProp(text, { files: DISK })
      expect(parts).toBeUndefined()
      return problems[0]!.message
    }
    expect(await stopped('{ at: [0, 0, 0] }')).toContain('put "cup-1" needs from, the name of a file')
    expect(await stopped("{ from: 'cup.prop.ts', on: 'tray' }")).toContain(
      'has no field "on": there are from, at, turn',
    )
    expect(await stopped("{ from: 'cup.prop.ts', at: [0, 0] }")).toContain('at must be [x, y, z] in metres')
    expect(await stopped("{ from: 'cup.prop.ts', options: 3 }")).toContain('put "cup-1": options must be')
  })

  test('have an end: none on itself, not too deep, not too many', async () => {
    const on = (from: string) => `export default () => ({ parts: [${BOX}, put('x', { from: '${from}' })] })`
    const said = async (files: Record<string, string>, first: string) => {
      const { house, problems } = await fillProps(furnished({ id: 'a', from: first }), files)
      return [problems.map(({ message }) => message), house.objects[0]!.parts?.length]
    }
    expect(await said({ a: on('b'), b: on('a') }, 'a')).toEqual([
      ['object "a": the file "a", line 1, put "x": the file "b", line 1, put "x": the file "a" would stand on itself'],
      2,
    ])
    const deep = { a: on('b'), b: on('c'), c: on('d'), d: on('e'), e: piece(BOX) }
    expect(await said(deep, 'b')).toEqual([[], 4])
    const [[message], parts] = (await said(deep, 'a')) as [string[], number]
    expect([message, parts]).toEqual([expect.stringContaining('at most 3 pieces can stand on each other'), 4])
    // What was cut off there is whole where it stands by itself, in the same house.
    const both = await fillProps(furnished({ id: 'a', from: 'a' }, { id: 'd', from: 'd' }), deep)
    expect(both.house.objects.map((one) => one.parts!.length)).toEqual([4, 2])

    // Nor does it matter what was made before it, in this house or the last time.
    const after = await fillProps(furnished({ id: 'd', from: 'd' }, { id: 'a', from: 'a' }), deep)
    expect(after.house.objects.map((one) => one.parts!.length)).toEqual([2, 4])
    const later = await fillProps(furnished({ id: 'a', from: 'a' }), deep, { before: after })
    expect(later.problems[0]!.message).toBe(after.problems[0]!.message)
    const ring = { a: on('b'), b: on('c'), c: on('a') }
    const two = await fillProps(furnished({ id: 'b', from: 'b' }, { id: 'a', from: 'a' }), ring)
    expect(two.house.objects.map((one) => one.parts!.length)).toEqual([3, 3])
    expect(two.problems[1]!.message).toContain('the file "a" would stand on itself')

    const many = (count: number, from: string) =>
      `export default () => ({ parts: Array.from({ length: ${count} }, (_, i) => put('p' + i, { from: '${from}' })) })`
    const files = { few: many(20, 'one'), all: many(20, 'few'), one: piece(BOX) }
    expect((await said(files, 'few'))[1]).toBe(20)
    const [[tooMany], some] = (await said(files, 'all')) as [string[], number]
    expect(tooMany).toContain('at most 100 things can stand on a piece, with those on them')
    expect(some).toBeLessThanOrEqual(100)
  })

  test('go along with a copy, and its sliders move them', async () => {
    const reads: string[] = []
    const read = (name: string) => (reads.push(name), DISK[name])
    const { house, problems } = await freezeHouse(furnished(tray({ seed: 4 })), only, { read })
    expect([problems, reads]).toEqual([[], ['cup.prop.ts']])
    const [object] = house.objects
    expect(object!.recipe!.file).toEqual({ seed: 4, high: 2.3, files: { 'cup.prop.ts': CUP } })
    expect(object!.parts).toHaveLength(5)
    expect((await adjusted(object!, { cups: 1 }, undefined))!.parts).toEqual(object!.parts!.slice(0, 3))
    expect(await fileOf(object!)).toEqual({ text: TRAY, options: {}, seed: 4, files: { 'cup.prop.ts': CUP } })
    const parcel = { name: 'x', house, original: house }
    expect(unpackHouse(packHouse(parcel)).house.objects[0]!.recipe).toEqual(object!.recipe!)
  })

  test('are known to an edit and to the program of an agent', async () => {
    const add = { op: 'add', to: 'objects', item: { ...tray(), type: 'custom', place: { room: 'room' } } }
    const { house, of } = await editWithProps(furnished(), [add], (name) => DISK[name])
    expect(of(house.objects[0]!)!.parts).toHaveLength(5)
    const broken = editWithProps(furnished(), [add], (name) => (only as Files)[name])
    expect(await broken.catch(String)).toContain('put "cup-1": the file "cup.prop.ts" is missing')
  })

  test('are turned as a whole: back to straight, and round and round', () => {
    const turned = (rotate: Part['rotate'], turn: number, more: Partial<Part> = {}) =>
      onto([{ shape: 'box', size: [1, 1, 1], rotate, ...more }], { id: 'x', at: [0, 0, 0], turn }).map(
        (part) => part.rotate ?? 0,
      )
    expect(turned(90, -90)).toEqual([0])
    expect(turned(30, 30, { mirror: 'x' })).toEqual([60, 0])
    expect(turned(3500, 200)).toEqual([100])
    expect(turned([10, 0, 0], 4000)).toEqual([[10, 0, 40]])
  })

  test('are nowhere where no part can be', async () => {
    const far = (from: string) =>
      `export default () => ({ parts: [${BOX}, put('x', { from: '${from}', at: [300, 0, 0] })] })`
    const { parts, problems } = await checkProp(far('b'), { files: { b: far('c'), c: piece(BOX) } })
    expect(parts).toBeUndefined()
    expect(problems[0]!.message).toContain('is no piece with all that is on it: part "x.x.')
  })

  test('a mirrored part is a part for each side, and fills the same', () => {
    const parts: HouseObject['parts'] = [
      { name: 'a', shape: 'box', size: [0.2, 0.1, 0.3], at: [0.3, 0.2, 0], rotate: 30, mirror: 'xy' },
      { name: 'b', shape: 'box', size: [0.2, 0.1, 0.3], at: [0.3, 0.2, 0], rotate: [10, 20, 30], mirror: 'x' },
      { name: 'c', shape: 'tube', path: [[0.1, 0, 0], [0.2, 0.3, 0.4], [0.5, 0.3, 0.6]], thick: 0.02, rotate: [5, 0, 9], mirror: 'y' }, // prettier-ignore
      { name: 'd', shape: 'outline', outline: [[0, 0], [0.4, 0], [0.1, 0.5]], thick: 0.1, at: [0.1, 0.2, 0], rotate: 15, mirror: 'xy' }, // prettier-ignore
      { name: 'e', shape: 'outline', outline: [[0, 0], [0.4, 0], [0.1, 0.5]], flat: true, at: [0.1, 0.2, 0], mirror: 'xy' }, // prettier-ignore
      { name: 'f', shape: 'body', sections: [[0, 0.1, 0.1], [0.4, 0.2, 0.1, 0.1, 0.2]], at: [0.3, 0, 0], mirror: 'xy' }, // prettier-ignore
    ]
    const boxes = (list: Part[]) =>
      list
        .flatMap(partBoxes)
        .map((box) => [...box.min, ...box.max].map((n) => Math.round(n * 1000) / 1000 + 0).join())
        .sort()
    for (const part of parts) {
      const [as, alone] = [[part], onto([part], { id: 'x', at: [0, 0, 0], turn: 0 })]
      expect(boxes(alone), part.name).toEqual(boxes(as))
      expect(alone.every(({ mirror }) => mirror === undefined)).toBe(true)
      // Half a turn, then half a turn: where it was.
      const twice = onto(onto([part], { id: 'x', at: [1, 2, 0], turn: 180 }), { id: 'y', at: [1, 2, 0], turn: 180 })
      expect(boxes(twice), part.name).toEqual(boxes(as))
    }
  })
})

test('the file in docs/props.md is one', async () => {
  const [, text = ''] = /```ts\n(.*?)^```/ms.exec(readFileSync(`${import.meta.dir}/../docs/props.md`, 'utf8'))!
  expect(await checkProp(text)).toMatchObject({ name: 'Armchair', problems: [], controls: { length: 3 } })
})

test('the options of a file are read without making the piece', async () => {
  const options = `{ width: { type: 'number', minimum: 1, maximum: 2, default: 1, description: 'Metres' } }`
  const text = `export const options = ${options}\nexport default () => {\n  throw new Error('made')\n}`
  expect(await propOptions(text)).toEqual({
    schema: {
      type: 'object',
      properties: {
        width: { type: 'number', axis: 'width', minimum: 1, maximum: 2, default: 1, description: 'Metres' },
      },
      additionalProperties: false,
    },
    problems: [],
  })
  expect(
    (await propOptions(`export const options = {\n  a: 3 }\n${text.split('\n').slice(1).join('\n')}`)).problems,
  ).toEqual([
    { severity: 'error', message: expect.stringContaining('can\'t run: option "a": must be like {'), line: 2 },
  ])
})

test('a prop by itself, for whoever edits its file', async () => {
  const check = await checkProp(CHAIR, { options: { width: 1.2 } })
  expect(check).toMatchObject({ name: 'Armchair', size: [1.2, 0.9, 0.5], problems: [] })
  expect(check.controls.map(({ name }) => name)).toEqual(['width', 'fabric', 'cushion', 'cushionColor'])
  const floats = await checkProp(piece(`part('a', {shape: 'box', size: [1, 1, 1], at: [0, 0, 1], surface: 'wood'})`))
  expect(floats.problems).toEqual([{ severity: 'warning', message: 'the whole piece floats 100 cm above the floor' }])
  // What hangs on a wall does not float.
  expect((await checkProp(LAMP)).problems).toEqual([])
  // Meta warnings still show when default() fails, and broken files report once.
  const failing = `export const meta = {\n  weird: 1\n}\nexport default () => { throw new Error('boom') }`
  expect((await checkProp(failing)).problems).toEqual([
    { severity: 'error', message: expect.stringContaining('boom'), line: 4 },
    { severity: 'warning', message: expect.stringContaining('weird'), line: 2 },
  ])
  expect((await checkProp('export default () => { const x = = 1 }')).problems).toHaveLength(1)
  // Also behind a byte order mark, and whoever changes what they got changes nothing for the next one.
  const odd = `\uFEFFexport const meta = { weird: 1 }\n${LAMP}`
  const weird = { severity: 'warning' as const, message: expect.stringContaining('weird') as string, line: 1 }
  const { problems } = await checkProp(odd)
  expect(problems).toEqual([weird])
  problems[0]!.severity = 'error'
  expect((await checkProp(odd)).problems).toEqual([weird])
  const room = '\uFEFFexport const meta = { weird: 1 }\nexport default () => []'
  expect((await checkRoom(room)).problems).toContainEqual(weird)
})

describe('the tools of an agent', () => {
  function setup(house: House, disk: Files = FILES) {
    const furniture = new Furniture(new Memory())
    const store = new HouseStore({ original: house })
    const reads: string[] = []
    const tools = createTools(store, undefined, {
      furniture,
      props: (name) => (reads.push(name), disk[name]),
    })
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await tools.find((tool) => tool.name === name)!.handler(args)
      return typeof result === 'string' ? result : (result[0] as { text: string }).text
    }
    return { store, furniture, reads, call, run: (code: string) => call('run', { label: 'x', code }) }
  }

  test('place one by its name, change its options and read its controls', async () => {
    const { store, reads, run } = setup(furnished())
    const text = await run(`
      const { controls, size } = prop('chair.prop.ts')
      const id = add('custom', {from: 'chair.prop.ts', options: {width: controls[0].max}, room: 'room', against: 'north'})
      const table = add('custom', {id: 'table', from: 'table.prop.ts', at: [3, 0.8], floor: 'ground'})
      add('candles', {on: table})
      return {size, now: house.get(id).size, controls, parts: house.get(id).parts}`)
    const told = JSON.parse(text.split('\n').find((line) => line.startsWith('{'))!)
    expect(told.size).toEqual([0.8, 0.9, 0.5])
    expect(told.now).toEqual([1.4, 0.9, 0.5])
    expect(told.controls[0]).toEqual({ name: 'width', kind: 'number', axis: 'width', value: 0.8, min: 0.6, max: 1.4 })
    expect(told.parts).toBeUndefined()
    expect(reads.toSorted()).toEqual(['chair.prop.ts', 'table.prop.ts'])
    const [seat, table, candles] = store.house.objects
    expect(seat).toMatchObject({ from: 'chair.prop.ts', options: { width: 1.4 } })
    expect(seat!.position[1]).toBeCloseTo(2.47, 1)
    expect(candles!.stands).toBe('table')
    expect(JSON.stringify(store.house)).not.toContain('shape')
    expect(store.history).toEqual(['x'])

    // What stands on it follows, in a program of its own, too.
    await run(`set('table', {at: [2.8, 1]}); set('${seat!.id}', {options: {width: 0.7}})`)
    expect(store.house.objects.at(-1)!.position).toEqual([2.8, 1])
    expect(store.house.objects[0]!.options).toEqual({ width: 0.7 })
    expect(store.house.objects[1]).toEqual({ ...table!, position: [2.8, 1] })
    expect(await run(`return prop('${seat!.id}').size`)).toContain('[0.7,0.9,0.5]')
  })

  test('hear what is wrong with one, and nothing is changed', async () => {
    const { store, run } = setup(furnished(), { 'a.prop.ts': piece(`part('x', {shape: 'box'})`) })
    const add = (from: string) => run(`add('custom', {from: '${from}', room: 'room'})`).catch(String)
    expect(await add('b.prop.ts')).toContain('the file "b.prop.ts" is missing')
    expect(await add('a.prop.ts')).toContain('the file "a.prop.ts", line 3, stopped')
    expect(await run(`return prop('a.prop.ts')`).catch(String)).toContain('stopped')
    expect(await run(`try { prop('b.prop.ts') } catch (e) { return 'caught ' + e.message }`)).toContain(
      'caught the file',
    )
    expect(store.isOriginal).toBe(true)
    // Also for a room, in a house that has a piece from a file: the reason, not that it is another one each time.
    const wrong = 'export default function () { throw new Error("no rooms in files") }'
    const other = setup(furnished(chair()), { ...FILES, living: wrong })
    expect(await other.run(`set('room', {from: 'living'})`).catch(String)).toContain('no rooms in files')
    // In JavaScript of its own a program may roll dice, but then it never ends.
    const rolls = `add('custom', {from: 'a.prop.ts', options: {a: Math.random()}, room: 'room'})`
    expect(await run(rolls).catch(String)).toContain('each time it runs')
  })

  test('one that is in the house and is no prop is no name of a file', async () => {
    const { reads, run } = setup(furnished({ id: 'sofa', type: 'sofa' }))
    for (const id of ['sofa', 'room']) {
      expect(await run(`return prop('${id}')`).catch(String)).toContain(`"${id}" is in the house, but not from a file`)
    }
    expect(reads).toEqual([])
  })

  test('a file that has changed is read again', async () => {
    const disk: Record<string, string> = { ...(FILES as Record<string, string>) }
    const { run } = setup(furnished(chair()), disk)
    expect(await run(`return house.get('chair').size`)).toContain('[0.8,0.9,0.5]')
    disk['chair.prop.ts'] = CHAIR.replace('0.9, 0.4]', '0.7, 0.4]')
    expect(await run(`return house.get('chair').size`)).toContain('[0.8,0.7,0.5]')
  })

  test('kept in the furniture of the person it is a copy', async () => {
    const { furniture, call } = setup(furnished(chair({ options: { width: 1 } })))
    await call('save_furniture', { id: 'chair', name: 'My chair' })
    const [kept] = furniture.list()
    expect(kept).toMatchObject({
      name: 'My chair',
      type: 'custom',
      recipe: { steps: [CHAIR], values: { width: 1 }, file: { seed: 'chair' } },
    })
    expect(kept).not.toHaveProperty('from')
  })

  test('are told of props only where there are some', () => {
    const house = furnished()
    expect(systemPrompt(house)).not.toContain('.prop.ts')
    expect(guides().parts).not.toContain('.prop.ts')
    const [without, more] = [systemPrompt(house), systemPrompt(house, { props: true })]
    expect(more).toContain('prop("armchair.prop.ts")')
    // The names of all standard pieces are in it.
    expect(more.length - without.length).toBeLessThan(1200)
    expect(guides({ props: true }).parts).toContain('from: "armchair.prop.ts"')
  })
})

describe('box, group, arc, arcPoints and offset in .prop.ts', () => {
  test('box() measures parts including curved sheets and refuses puts', async () => {
    const file = `export default function () {
      const base = part('base', { shape: 'box', size: [0.3, 0.3, 0.35], surface: 'wood' })
      const seat = part('seat', {
        shape: 'sheet', thick: 0.02, surface: 'wood',
        lines: [[[-0.2, -0.2, 0.4], [0, -0.2, 0.35], [0.2, -0.2, 0.4]], [[-0.2, 0.2, 0.4], [0, 0.2, 0.35], [0.2, 0.2, 0.4]]],
      })
      const { top, size } = box([seat, false])
      const cushion = part('cushion', { shape: 'box', size: [size[0], size[1], 0.05], at: [0, 0, top], surface: 'fabric' })
      return { parts: [base, seat, cushion] }
    }`
    const res = await checkProp(file)
    expect(res.problems).toEqual([])
    const [, seat, cushion] = res.parts!
    const seatTop = Math.max(...partBoxes(seat!).map((b) => b.max[2]))
    expect(cushion!.at![2]).toBeCloseTo(seatTop, 3)

    const onPut = `export default function () {
      const cup = put('cup', { from: 'cup.prop.ts' })
      box(cup)
      return { parts: [cup] }
    }`
    const bad = await checkProp(onPut)
    expect(bad.problems[0]!.message).toContain("can't measure put")
  })

  test('group() moves, turns, mirrors, nests and handles joints and puts', async () => {
    const file = `export default function () {
      const unit = (i: number) => group('unit ' + i, {
        rotate: i * 90,
        at: [i, 0, 0],
        parts: [
          part('body', { shape: 'box', size: [0.4, 0.4, 0.5], at: [0, 0, 0], surface: 'wood' }),
          part('door', {
            shape: 'box', size: [0.4, 0.02, 0.5], at: [0, -0.21, 0], surface: 'wood',
            joint: { name: 'door', at: [-0.2, -0.21, 0], turn: -90 },
          }),
          part('drawer', {
            shape: 'box', size: [0.36, 0.36, 0.1], at: [0, 0, 0.05], surface: 'wood',
            joint: { name: 'drawer', by: [0, -0.3, 0] },
          }),
        ],
      })
      const mirrored = group('wings', {
        mirror: 'x',
        at: [0, 0, 0.5],
        parts: [part('wing', { shape: 'box', size: [0.2, 0.1, 0.05], at: [0.3, 0, 0], surface: 'wood' })],
      })
      return { parts: [unit(0), unit(1), mirrored] }
    }`
    const res = await checkProp(file)
    expect(res.problems.filter((p) => p.severity === 'error')).toEqual([])
    const names = res.parts!.map((p) => p.name)
    expect(names).toEqual([
      'unit 0 body',
      'unit 0 door',
      'unit 0 drawer',
      'unit 1 body',
      'unit 1 door',
      'unit 1 drawer',
      'wings wing 1',
      'wings wing 2',
    ])
    const door1 = res.parts!.find((p) => p.name === 'unit 1 door')!
    expect(door1.joint).toEqual({ name: 'unit 1 door', at: [1.21, -0.2, 0], turn: -90 })
    const drawer1 = res.parts!.find((p) => p.name === 'unit 1 drawer')!
    expect(drawer1.joint).toEqual({ name: 'unit 1 drawer', by: [0.3, 0, 0] })
    const wings = res.parts!.filter((p) => p.name!.startsWith('wings '))
    expect(wings.map((p) => p.at![0]).sort((a, b) => a - b)).toEqual([-0.3, 0.3])
    expect(wings.every((p) => p.at![2] === 0.5)).toBe(true)
  })

  test('group() splits mirrored parts shifted off-axis, supports upright puts, and rejects invalid uses', async () => {
    const shiftedMirror = `export default function () {
      const legs = part('leg', { shape: 'box', size: [0.05, 0.05, 0.4], at: [0.2, 0, 0], mirror: 'x', surface: 'wood' })
      return { parts: group('chair', { parts: [legs], at: [1, 0, 0] }) }
    }`
    const res = await checkProp(shiftedMirror)
    expect(res.problems.filter((p) => p.severity === 'error')).toEqual([])
    expect(res.parts!.map((p) => p.at![0]).sort((a, b) => a - b)).toEqual([0.8, 1.2])
    expect(res.parts!.every((p) => !p.mirror)).toBe(true)

    const withPut = `export default function () {
      return {
        parts: group('tray', {
          rotate: 90,
          at: [0, 0, 0],
          parts: [
            part('base', { shape: 'box', size: [0.4, 0.3, 0.02], surface: 'wood' }),
            put('cup', { from: 'cup.prop.ts', at: [0.1, 0, 0.02], turn: 15 }),
          ],
        }),
      }
    }`
    const cup = `export default () => ({ parts: [part('body', { shape: 'cylinder', size: [0.08, 0.08, 0.1], surface: 'white' })] })`
    const putRes = await checkProp(withPut, { files: { 'cup.prop.ts': cup } })
    expect(putRes.problems).toEqual([])
    const cupBody = putRes.parts!.find((p) => p.name === 'tray cup.body')!
    expect(cupBody.at).toEqual([0, 0.1, 0.02])
    expect(cupBody.rotate).toBe(105)

    // Tilted put is refused.
    const tiltedPut = `export default () => ({
      parts: group('tilt', { rotate: [0, 20, 0], parts: [put('cup', { from: 'cup.prop.ts' })] }),
    })`
    expect((await checkProp(tiltedPut)).problems[0]!.message).toContain('vertical axis')

    // Oblique hinge is refused.
    const obliqueJoint = `export default () => ({
      parts: group('tilt', {
        rotate: [0, 30, 0],
        parts: [part('lid', { shape: 'box', size: [0.4, 0.4, 0.02], surface: 'wood', joint: { name: 'lid', at: [0, 0.2, 0], axis: 'x', turn: -80 } })],
      }),
    })`
    expect((await checkProp(obliqueJoint)).problems[0]!.message).toContain('along x, y or z')

    // Dropped group warns; consumed parts inside a returned group do not warn.
    const dropped = `export default function () {
      const a = part('a', { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' })
      group('unused', { parts: [part('b', { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' })] })
      return { parts: [a] }
    }`
    const warn = await checkProp(dropped)
    expect(warn.problems).toHaveLength(1)
    expect(warn.problems[0]!.message).toContain('unused b')
  })

  test('arc, arcPoints and offset work directly in .prop.ts', async () => {
    const file = `export default function () {
      const rim = arcPoints({ radius: 0.4, steps: 12 })
      return {
        parts: [
          part('rail', { shape: 'tube', ...arc({ radius: 0.4, from: 0, to: 180, z: 0.03 }), thick: 0.03, surface: 'wood' }),
          part('ring', { shape: 'outline', flat: true, outline: rim, holes: [offset(rim, -0.05)], thick: 0.02, surface: 'wood' }),
        ],
      }
    }`
    const res = await checkProp(file)
    expect(res.problems).toEqual([])
    expect(res.parts).toHaveLength(2)
  })
})

describe('helpers that came later', () => {
  const box = "part('b', { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' })"
  const file = (body: string, top = '') => `${top}\nexport default function () {\n${body}\n}`

  test.each([
    ['const box = (name) => part(name, { shape: "box", size: [1, 1, 1], surface: "wood" })', 'box("a")'],
    ['function group() { return part("a", { shape: "box", size: [1, 1, 1], surface: "wood" }) }', 'group()'],
  ])('a file keeps a name of its own: %s', async (top, call) => {
    const { problems, parts } = await checkProp(file(`return { parts: [${call}] }`, top))
    expect(problems).toEqual([])
    expect(parts?.map(({ name }) => name)).toEqual(['a'])
  })

  test('but part is what it is', async () => {
    const { problems } = await checkProp(file('return { parts: [] }', 'const part = 1'))
    expect(problems[0]!.message).toContain('part is there already')
  })

  test('a part that was changed since is checked again', async () => {
    const measured = await checkProp(
      file(`const b = ${box}; box({ ...b, shape: 'tube', path: 5 }); return { parts: [b] }`),
    )
    expect(measured.problems[0]!.message).toContain('path')
    expect(measured.problems[0]!.message).not.toContain('TypeError')
    const grouped = await checkProp(
      file(`const b = ${box}; return { parts: group('g', { parts: [{ ...b, cut: 5 }], rotate: 30 }) }`),
    )
    expect(grouped.problems[0]!.message).toContain('cut')
    expect(grouped.problems[0]!.message).not.toContain('TypeError')
  })

  test('a group that would become thousands of parts is refused', async () => {
    const many = `part('b', { shape: 'box', size: [0.1, 0.1, 0.1], at: [0.1, 0, 0], mirror: 'xy', surface: 'wood', repeat: { count: 1000, step: [0.001, 0, 0] } })`
    const { problems } = await checkProp(
      file(`return { parts: group('g', { parts: [${many}], rotate: [10, 20, 30] }) }`),
    )
    expect(problems[0]!.message).toContain('more than 2000 parts')
  })

  test('deeply nested or excessive lists fail fast across box, group, cutAll, piece, room and suite', async () => {
    const deep = `let a = [false]; for (let i = 0; i < 20; i++) a = [a];`
    const wide = `const a = Array.from({ length: 9000 }, () => false);`
    const cut = `{ shape: 'box', size: [0.1, 0.1, 0.1], at: [0, 0, 0.1] }`
    for (const [label, body] of [
      ['box-deep', `${deep} const b = ${box}; box([a, b]); return { parts: [b] }`],
      ['box-wide', `${wide} const b = ${box}; box([a, b]); return { parts: [b] }`],
      ['group-deep', `${deep} const b = ${box}; return { parts: group('g', { parts: [a, b] }) }`],
      ['group-wide', `${wide} const b = ${box}; return { parts: group('g', { parts: [a, b] }) }`],
      ['cutAll-deep', `${deep} const b = ${box}; return { parts: cutAll([a, b], [${cut}]) }`],
      ['cutAll-wide', `${wide} const b = ${box}; return { parts: cutAll([a, b], [${cut}]) }`],
      ['parts-deep', `let a = [${box}]; for (let i = 0; i < 20; i++) a = [a]; return { parts: a }`],
    ] as const) {
      const start = performance.now()
      const { problems } = await checkProp(file(body), { timeout: 2000 })
      expect(performance.now() - start, label).toBeLessThan(2000)
      expect(problems[0]!.message, label).toMatch(/nested|too many items/)
    }

    // Shared-reference exponential DAG fails immediately on boundedFlat() and cutAll() without expanding 2^22 entries.
    let dag: unknown = [false]
    for (let i = 0; i < 22; i++) dag = [dag, dag]
    const dagStart = performance.now()
    expect(() => boundedFlat(dag)).toThrow(FlatLimitError)
    expect(() =>
      cutAll(
        [dag, { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' }],
        [{ shape: 'box', size: [0.1, 0.1, 0.1], at: [0, 0, 0.1] }],
      ),
    ).toThrow(FlatLimitError)
    expect(performance.now() - dagStart).toBeLessThan(50)

    // Shallow wide DAG (depth 10, 4^10 = 1,048,576 leaves) hits maxVisited immediately too.
    let shallow: unknown = [false]
    for (let i = 0; i < 10; i++) shallow = [shallow, shallow, shallow, shallow]
    expect(() => boundedFlat(shallow)).toThrow(/too many items/)

    // Room and suite programs reject deeply nested thing lists cleanly.
    const roomProg = await roomProgramOf(
      `export default () => { let a = [thing('t', { type: 'chair', place: { center: true } })]; for (let i = 0; i < 20; i++) a = [a]; return { things: a } }`,
    )
    if (Array.isArray(roomProg)) throw new Error('expected room program')
    const roomRun = await roomProg.run(
      { name: 'r', high: 2.6, area: 12, zones: [], doors: [], windows: [], things: [] },
      () => 0.5,
      {},
      {},
    )
    expect(roomRun.faults[0]!.message).toMatch(/nested|too many items/)

    const suiteProg = await suiteProgramOf(
      `export default () => { let a = [thing('t', { type: 'chair', place: { center: true } })]; for (let i = 0; i < 20; i++) a = [a]; return { minSize: [1, 1], things: a } }`,
    )
    if (Array.isArray(suiteProg)) throw new Error('expected suite program')
    const suiteRun = await suiteProg.run({ size: [3, 3], high: 2.6, walls: [], corners: [] }, () => 0.5, {}, {})
    expect(suiteRun.faults[0]!.message).toMatch(/nested|too many items/)
  })

  test('group() leaves earlier parts and names untouched when a later item fails', async () => {
    const res = await checkProp(
      file(`
        const a = part('a', { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' })
        try { group('g', { parts: [a, { bogus: true }] }) } catch {}
        return { parts: [a] }
      `),
    )
    expect(res.problems).toEqual([])
    expect(res.parts?.map((p) => p.name)).toEqual(['a'])

    // If the un-grouped part is NOT returned after the failed group(), it still warns about "a" (not "g a").
    const unused = await checkProp(
      file(`
        const a = part('a', { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' })
        const b = part('b', { shape: 'box', size: [0.2, 0.2, 0.2], surface: 'wood' })
        try { group('g', { parts: [a, { bogus: true }] }) } catch {}
        return { parts: [b] }
      `),
    )
    expect(unused.problems).toHaveLength(1)
    expect(unused.problems[0]!.message).toContain('part "a" is made but not given back')
  })
})

describe('what the function of a room or a suite changes after thing()', () => {
  const ROOM = { name: 'r', high: 2.6, area: 12, zones: [], doors: [], windows: [], things: [] }
  const SUITE = { size: [3, 3] as [number, number], high: 2.6, walls: [], corners: [] }
  const runs = {
    room: async (body: string) => {
      const program = await roomProgramOf(`export default () => {\n${body}\n}`)
      if (Array.isArray(program)) throw new Error(program[0]!.message)
      return program.run(ROOM, () => 0.5, {}, {})
    },
    suite: async (body: string) => {
      const program = await suiteProgramOf(
        `export default () => {\n${body.replace('{ things', '{ minSize: [1, 1], things')}\n}`,
      )
      if (Array.isArray(program)) throw new Error(program[0]!.message)
      return program.run(SUITE, () => 0.5, {}, {})
    },
  }
  const chair = `const t = thing('t', { type: 'chair', place: { center: true } })\n`

  test.each(['room', 'suite'] as const)('counts in a %s', async (kind) => {
    const { arrangements, faults } = await runs[kind](
      `${chair}t.surface = 'oak'; t.place.turn = 90; t.extra = undefined
      return { things: [t, { ...t, id: 'other', type: 'sofa' }] }`,
    )
    expect(faults).toEqual([])
    const place = { center: true, turn: 90 }
    expect(arrangements).toEqual([
      [
        { type: 'chair', place, surface: 'oak', id: 't', line: 2 },
        { type: 'sofa', place, surface: 'oak', id: 'other', line: 2 },
      ],
    ] as never)
  })

  test.each(['room', 'suite'] as const)('is an error with its line in a %s when it is wrong', async (kind) => {
    for (const [change, message] of [
      ['delete t.place', 'needs a place'],
      ["t.colour = 'red'", 'has no field "colour"'],
      ['t.size = [1, 1]', 'size must be'],
      ['delete t.id', 'its name must be'],
      ["t.suite = 'seating'", 'has no field "suite"'],
    ] as const) {
      const { arrangements, faults } = await runs[kind](`${chair}${change}\nreturn { things: [t] }`)
      expect(arrangements).toEqual([])
      expect(faults[0]).toMatchObject({ line: 2, severity: 'error' })
      expect(faults[0]!.message).toContain('changed after the call')
      expect(faults[0]!.message).toContain(message)
    }
    const { faults } = await runs[kind](`${chair}delete t.call\nreturn { things: [t] }`)
    expect(faults[0]!.message).toContain('no thing(…) made')
  })

  test('goes for a suite in a room, too', async () => {
    const call = `const s = suite('seating', { place: { against: 'north' } })\n`
    const { arrangements } = await runs.room(`${call}s.suite = 'desk'; s.prefix = 'work'\nreturn { things: [s] }`)
    expect(arrangements).toEqual([[{ place: { against: 'north' }, prefix: 'work', suite: 'desk', line: 2 }]] as never)
    for (const [change, message] of [
      ["s.prefix = 'a b'", 'prefix must be'],
      ['s.suite = null', 'the name of a suite is missing'],
    ] as const) {
      const { faults } = await runs.room(`${call}${change}\nreturn { things: [s] }`)
      expect(faults[0]).toMatchObject({ line: 2, message: expect.stringContaining(message) })
    }
  })
})
