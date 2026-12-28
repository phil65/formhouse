import { describe, expect, test } from 'bun:test'
import { rebuild } from '../src/agent/carpentry'
import { describeHouse } from '../src/agent/text'
import { systemPrompt } from '../src/agent/prompt'
import { guides } from '../src/agent/guides'
import { createTools } from '../src/agent/tools'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { exampleHouse } from '../src/example'
import {
  applyOps,
  checkHouse,
  checkProp,
  editWithProps,
  embedProps,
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
  paintOps,
  pieceOf,
  placementWarnings,
  planSheet,
  powerOf,
  propText,
  readFiles,
  shapeOf,
  slotsOf,
  switched,
  unpackHouse,
  validateHouse,
  withoutUnused,
} from '../src/index'
import { Memory } from './memory'

const CHAIR = `import type { Surface } from 'formhouse'
const wide: number = param('width', 0.8, { min: 0.6, max: 1.4 })
const fabric: Surface = param('fabric', '#7a8f6a')
piece({ name: 'Armchair' })
part('seat', { shape: 'cushion', size: [wide, 0.9, 0.4], at: [0, 0, 0], surface: \`fabric:\${fabric}\` })
if (param('cushion', true)) part('cushion', { shape: 'cushion', size: [0.4, 0.4, 0.1], at: [0, 0, 0.4], surface: param('cushion color', '#d9a441') })`
const TABLE = `const high = param('height', 0.6, { min: 0.3, max: 1 })
part('top', { shape: 'box', size: [1, 0.7, 0.04], at: [0, 0, high - 0.04], surface: 'wood' })
part('leg', { shape: 'box', size: [0.05, 0.05, high - 0.04], at: [0.4, 0.25, 0], mirror: 'xy', surface: 'wood' })`
const LAMP = `piece({ name: 'Wall lamp', lift: 1.6 })
part('shade', { shape: 'sphere', size: [0.2, 0.2, 0.2], at: [0, 0, 0], glow: true, surface: '#ffd79a' })`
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

  test('a piece names a file, with values', () => {
    expect(problems({ from: 'chair.prop.ts' })).toEqual([])
    expect(problems({ from: 'chair.prop.ts', values: { width: 0.9, cushion: false, fabric: '#aabbcc' } })).toEqual([])
  })

  test('one source for its looks, and only for pieces made of parts', () => {
    const recipe = { steps: [], controls: [], values: {} }
    expect(problems({ from: 'a', parts })[0]).toContain('has from and parts')
    expect(problems({ from: 'a', recipe })[0]).toContain('has from and recipe')
    expect(problems({ from: 'a', type: 'sofa' })[0]).toContain('from is only for type "custom"')
    expect(problems({ parts, values: { width: 1 } })[0]).toContain('name it in from')
    expect(problems({})[0]).toContain('needs parts, or the name of a file in from')
    expect(problems({ from: 'a', values: { width: [1] } as never })[0]).toContain('values must be numbers, texts')
    expect(problems({ from: ' ' })[0]).toContain('from must be a text')
  })

  test('its files are listed with the pictures, and what is missing is told', async () => {
    const house = furnished(chair(), chair({ id: 'other', values: { width: 1 } }))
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
  test('each file runs once for each set of values, and the house stays as it was', async () => {
    const house = furnished(
      chair(),
      chair({ id: 'b', values: { width: 1, fabric: '#aabbcc' } }),
      chair({ id: 'c', values: { fabric: '#aabbcc', width: 1 } }),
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
      ['cushion color', '#d9a441'],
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
    const files = { ...FILES, 'table.prop.ts': TABLE.replace('0.6,', '0.7,') }
    const next = await fillProps(house, files, { before: first })
    expect(next.house.objects[0]!.parts).toBe(first.house.objects[0]!.parts!)
    expect(objectSize(next.house.objects[1]!)[2]).toBe(0.7)
  })

  test('bytes are a text, too', async () => {
    const files = { 'chair.prop.ts': new TextEncoder().encode(`\uFEFF${CHAIR}`) }
    expect(await errorsOf(chair(), files)).toEqual([])
  })

  test('the same values give the same piece: no chance, no clock, nothing from elsewhere', async () => {
    const line = `part('a', { shape: 'box', size: [1, 1, 1], surface: 'wood' })`
    for (const [code, says] of [
      ['Math.random()', 'Math.random is another number each time: compute it'],
      ['Date.now()', 'there is no clock here'],
      ['new Date()', 'there is no clock here'],
      ['crypto.randomUUID()', 'there is no clock here'],
      ["mine('a')", 'mine() is only in the workshop'],
      ["param('w', 1); setParam('w', 2)", 'setParam() is only in the workshop'],
      ['look()', 'look() is only in the workshop'],
      ["show('front')", 'show() is only in the workshop'],
      ["require('fs')", 'nothing can be loaded here'],
      [";/^(a+)+$/.test('aaaa')", 'could take too long'],
    ] as const) {
      const [problem] = (await checkProp(`${line}\n${code}`)).problems
      expect(problem, code).toMatchObject({ severity: 'error', line: 2 })
      expect(problem!.message, code).toContain(says)
    }
  })
})

describe('checked, drawn and read like any piece', () => {
  const house = furnished(
    chair({ position: [2, 2.6], values: { width: 1.2 } }),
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
    const files = { ...FILES, 'broken.prop.ts': `const a = 1\npart('leg', { shape: 'box' })` }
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
    expect((await errorsOf(chair(), files('param("a", 1)')))[0]).toStartWith(says(' makes no parts: ')[0]!)
    expect((await errorsOf(chair(), files('x'.repeat(200_000))))[0]).toContain('is longer than 150,000 letters')
    expect((await errorsOf(chair(), files('export const a = 1')))[0]).toContain("can't run")
    const values = (given: HouseObject['values']) => errorsOf(chair({ values: given }))
    expect(await values({ widht: 1 })).toEqual(says(' has no param "widht"; did you mean "width"?'))
    expect(await values({ width: 9 })).toEqual(says(' has no 9 for "width": it goes from 0.6 to 1.4'))
    expect(await values({ width: 'wide' })).toEqual(says(' has no "wide" for "width": it goes from 0.6 to 1.4'))
    expect(await values({ cushion: 1 })).toEqual(says(' has no 1 for "cushion": it is true or false'))
    expect(await values({ fabric: 'red' })).toEqual(says(' has no "red" for "fabric": a color is "#rrggbb"'))
    // Words of the program that are no param of it.
    for (const name of ['widt', 'size', 'color', 'seat', 'piece', ''])
      expect((await values({ [name]: 1 }))[0], name).toContain(`has no param "${name}"`)
    // The color of a cushion that is taken away for now.
    expect(await values({ cushion: false, 'cushion color': '#112233' })).toEqual([])
  })

  test('values that are none are told by the check, whoever comes first', async () => {
    const house = furnished(chair({ values: null as never }))
    expect((await fillProps(house, FILES)).problems).toEqual([])
    expect((await checkProp(CHAIR, { values: null as never })).problems).toEqual([])
    const ops = [{ op: 'set', id: 'chair', item: { position: [1, 1] } }]
    const { of } = await fillProps(furnished(chair()), FILES)
    expect(() => applyOps(house, ops, undefined, { props: of })).toThrow('values')
    expect(await editWithProps(house, ops, (name) => FILES[name]).catch(String)).toContain('values')
  })

  test('a wrong value is an error at that value', async () => {
    const { problems } = await fillProps(furnished(chair({ values: { width: 9 } })), FILES)
    expect(problems[0]).toMatchObject({ path: ['objects', 0, 'values', 'width'], field: 'width', id: 'chair' })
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
  const ENDLESS = `param('a', 1, { min: 0, max: 9 })\nwhile (true) {}`

  test('one that comes to no end runs once, whatever its values; the others are there', async () => {
    const house = furnished(
      ...[1, 2, 3, 4].map((a) => ({ id: `x${a}`, from: 'endless.prop.ts', values: { a } })),
      chair(),
    )
    const start = performance.now()
    const { house: full, problems } = await fillProps(house, { ...FILES, 'endless.prop.ts': ENDLESS })
    expect(performance.now() - start).toBeLessThan(8000)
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
    expect(laid.objects[1]!.lift).toBe(0.6)
    // What stands on it goes along, also when it gets higher.
    const after = await editWithProps(
      laid,
      [
        { op: 'set', id: 'table', item: { position: [2.5, 1.2] } },
        { op: 'set', id: 'table', item: { values: { height: 0.8 } } },
      ],
      (name) => FILES[name],
    )
    expect(after.house.objects).toEqual([
      { ...house.objects[0]!, position: [2.5, 1.2], values: { height: 0.8 } },
      { ...laid.objects[1]!, position: [2.5, 1.2], lift: 0.8 },
    ])
    expect(after.changed).toEqual(['table', 'candles'])
    expect(after.summary.join()).not.toContain('parts')
  })

  test('a new one stands at the wall with its own depth, and hangs where its file says', async () => {
    const place = { room: 'room', against: 'north' }
    const read: string[] = []
    const ops = [
      { op: 'add', to: 'objects', item: { ...chair({ values: { width: 1.2 } }), type: 'custom', place } },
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
    expect(seat).toMatchObject({ from: 'chair.prop.ts', values: { width: 1.2 } })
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
      expect(added.objects[1]!.lift, from).toBe(0.6)
      const hung = furnished({ id: 'table', from: 'table.prop.ts', position: [3, 1] }, { id: 'lamp', from })
      const put = [{ op: 'set', id: 'lamp', item: { place: { on: 'table' } } }]
      expect((await editWithProps(hung, put, read)).house.objects[1]!.lift, from).toBe(0.6)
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
    expect(await add({ ...chair({ values: { width: 9 } }), type: 'custom', place }).catch(String)).toContain('has no 9')
    expect(await add({ type: 'custom', from: 5, place }).catch(String)).toContain('from must be a text')
    const { house: after } = await editWithProps(house, [{ op: 'set', id: 'gone', item: { position: [1, 1] } }], read)
    expect(after.objects[0]!.position).toEqual([1, 1])
  })

  test('new looks take the place of the old ones', () => {
    const parts = [{ name: 'a', shape: 'box', size: [1, 1, 1], surface: 'wood' }]
    const house = furnished(chair({ values: { width: 1 } }))
    const set = (from: House, item: object) => applyOps(from, [{ op: 'set', id: 'chair', item }]).house
    const own = set(house, { parts })
    expect(own.objects[0]).toMatchObject({ parts })
    expect(own.objects[0]).not.toHaveProperty('from')
    expect(own.objects[0]).not.toHaveProperty('values')
    const named = set(own, { from: 'table.prop.ts' }).objects[0]!
    expect([named.from, named.parts]).toEqual(['table.prop.ts', undefined])
    expect(set(house, { from: 'table.prop.ts' }).objects[0]).not.toHaveProperty('values')
    expect(set(house, { type: 'sofa' }).objects[0]).toEqual({
      id: 'chair',
      type: 'sofa',
      floor: 'ground',
      position: [2, 1.5],
      rotation: 0,
    })
  })

  test('a copy of a thing names its file, too', async () => {
    const { house: full } = await fillProps(furnished(chair({ values: { width: 1 } })), FILES)
    expect(pieceOf(full.objects[0]!)).toEqual({ type: 'custom', from: 'chair.prop.ts', values: { width: 1 } })
  })
})

describe('named and copied', () => {
  test('a copy is complete, looks the same and keeps its sliders', async () => {
    const house = furnished(chair({ values: { width: 1, cushion: false } }), {
      id: 'lamp',
      from: 'lamp.prop.ts',
      name: 'Mine',
    })
    const { house: full } = await fillProps(house, FILES)
    const { house: whole, problems } = await embedProps(house, FILES)
    expect(problems).toEqual([])
    expect(filesOf(whole)).toEqual([])
    expect(checkHouse(JSON.parse(JSON.stringify(whole)), { placement: false })).toEqual([])
    const [seat, lamp] = whole.objects
    expect(seat!.parts).toEqual(full.objects[0]!.parts!)
    expect(seat!.name).toBe('Armchair')
    expect(lamp).toMatchObject({ name: 'Mine', lift: 1.6 })
    // Its program has types in it; the workshop runs it all the same.
    const { draft, stopped } = await rebuild({ ...seat!.recipe!, values: { width: 1.2 } }, undefined)
    expect(stopped).toEqual([])
    expect(draft.parts[0]!.size![0]).toBe(1.2)
    expect(draft.parts).toHaveLength(2)
  })

  test('only some of them, and not what is broken', async () => {
    const house = furnished(chair(), chair({ id: 'b' }), { id: 'gone', from: 'gone.prop.ts' })
    const one = await embedProps(house, FILES, { ids: ['b'] })
    expect(one.house.objects.map(({ from }) => from)).toEqual(['chair.prop.ts', undefined, 'gone.prop.ts'])
    expect(one.problems).toEqual([])
    const all = await embedProps(house, FILES)
    expect(all.problems.map(({ id }) => id)).toEqual(['gone'])
    expect(all.house.objects[2]).toBe(house.objects[2]!)
  })

  test('a house in one file has its props in it', async () => {
    const house = furnished(chair())
    const parcel = (one: House) => ({ name: 'x', house: one, original: one })
    expect(() => packHouse(parcel(house))).toThrow('object "chair" names the file "chair.prop.ts"')
    const { house: whole } = await embedProps(house, FILES)
    expect(unpackHouse(packHouse(parcel(whole))).house.objects[0]!.recipe!.steps).toEqual([CHAIR])
    const text = packHouse(parcel(exampleHouse()))
    const smuggled = { ...JSON.parse(text), house }
    expect(() => unpackHouse(JSON.stringify(smuggled))).toThrow('a prop is not in the file')
    // A photo may be shown by a file only.
    const photo = { image: 'data:image/png;base64,AAAA', size: [1, 1] as [number, number] }
    expect(withoutUnused({ ...house, materials: { photo } }).materials).toEqual({ photo })
  })

  test('a named piece, copied, is the same file again', async () => {
    const { house } = await embedProps(furnished(chair({ values: { width: 1 } })), FILES)
    expect(await propText(house.objects[0]!)).toEqual({ text: `${CHAIR}\n`, values: { width: 1 } })
  })

  test('a piece of the workshop, all its programs together', async () => {
    const steps = [
      `const w = param('width', 0.5, {min: 0.3, max: 0.9})\npart('top', {shape: 'box', size: [w, 0.3, 0.03], at: [0, 0, 0.4], surface: 'wood'})\nlook()`,
      `const w = param('width')\npart('leg', {shape: 'box', size: [0.04, 0.04, 0.4], at: [w / 2 - 0.04, 0.1, 0], mirror: 'xy', surface: 'wood'})\nif (w < 1) setParam('width', 0.8)\nreturn parts()`,
    ]
    const values = { width: 0.8, gone: 3 }
    const { draft } = await rebuild({ steps, values }, undefined)
    const inline = { type: 'custom', parts: draft.parts, recipe: { steps, values, controls: draft.controls } }
    const { text, values: kept } = (await propText(inline)) as { text: string; values: HouseObject['values'] }
    expect(kept).toEqual({ width: 0.8 })
    const files = { 'stool.prop.ts': text }
    const { house, problems } = await fillProps(furnished({ id: 'a', from: 'stool.prop.ts', values: kept }), files)
    expect(problems).toEqual([])
    expect(house.objects[0]!.parts).toEqual(draft.parts)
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
        const check = await checkProp(made.text!, { values: known })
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

  test('or it says why it can be none', async () => {
    const parts: HouseObject['parts'] = [{ name: 'a', shape: 'box', size: [1, 1, 1], surface: 'wood' }]
    const recipe = { steps: [`part('a', {size: [1, 1, 2]})`], controls: [], values: {} }
    const why = async (object: Parameters<typeof propText>[0]) => (await propText(object)).problem
    expect(await why({ type: 'sofa' })).toContain('made of parts')
    expect(await why({ type: 'custom', parts, recipe: { ...recipe, base: parts } })).toContain('was there before')
    expect(await why({ type: 'custom', parts, recipe: { ...recipe, steps: ["mine('x')"] } })).toContain(
      'mine() is only',
    )
    const other = [`part('a', {shape: 'box', size: [1, 1, 2], surface: 'wood'})`]
    expect(await why({ type: 'custom', parts, recipe: { ...recipe, steps: other } })).toContain('something else')
  })
})

test('a prop by itself, for whoever edits its file', async () => {
  const check = await checkProp(CHAIR, { values: { width: 1.2 } })
  expect(check).toMatchObject({ name: 'Armchair', size: [1.2, 0.9, 0.5], problems: [] })
  expect(check.controls.map(({ name }) => name)).toEqual(['width', 'fabric', 'cushion', 'cushion color'])
  const floats = await checkProp(`part('a', {shape: 'box', size: [1, 1, 1], at: [0, 0, 1], surface: 'wood'})`)
  expect(floats.problems).toEqual([{ severity: 'warning', message: 'the whole piece floats 100 cm above the floor' }])
  // What hangs on a wall does not float.
  expect((await checkProp(LAMP)).problems).toEqual([])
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

  test('place one by its name, change its values and read its controls', async () => {
    const { store, reads, run } = setup(furnished())
    const text = await run(`
      const { controls, size } = prop('chair.prop.ts')
      const id = add('custom', {from: 'chair.prop.ts', values: {width: controls[0].max}, room: 'room', against: 'north'})
      const table = add('custom', {id: 'table', from: 'table.prop.ts', at: [3, 0.8], floor: 'ground'})
      add('candles', {on: table})
      return {size, now: house.get(id).size, controls, parts: house.get(id).parts}`)
    const told = JSON.parse(text.split('\n').find((line) => line.startsWith('{'))!)
    expect(told.size).toEqual([0.8, 0.9, 0.5])
    expect(told.now).toEqual([1.4, 0.9, 0.5])
    expect(told.controls[0]).toEqual({ name: 'width', kind: 'number', value: 0.8, min: 0.6, max: 1.4 })
    expect(told.parts).toBeUndefined()
    expect(reads.toSorted()).toEqual(['chair.prop.ts', 'table.prop.ts'])
    const [seat, table, candles] = store.house.objects
    expect(seat).toMatchObject({ from: 'chair.prop.ts', values: { width: 1.4 } })
    expect(seat!.position[1]).toBeCloseTo(2.47, 1)
    expect(candles!.lift).toBe(0.6)
    expect(JSON.stringify(store.house)).not.toContain('shape')
    expect(store.history).toEqual(['x'])

    // What stands on it follows, in a program of its own, too.
    await run(`set('table', {at: [2.8, 1]}); set('${seat!.id}', {values: {width: 0.7}})`)
    expect(store.house.objects.at(-1)!.position).toEqual([2.8, 1])
    expect(store.house.objects[0]!.values).toEqual({ width: 0.7 })
    expect(store.house.objects[1]).toEqual({ ...table!, position: [2.8, 1] })
    expect(await run(`return prop('${seat!.id}').size`)).toContain('[0.7,0.9,0.5]')
  })

  test('hear what is wrong with one, and nothing is changed', async () => {
    const { store, run } = setup(furnished(), { 'a.prop.ts': `part('x', {shape: 'box'})` })
    const add = (from: string) => run(`add('custom', {from: '${from}', room: 'room'})`).catch(String)
    expect(await add('b.prop.ts')).toContain('the file "b.prop.ts" is missing')
    expect(await add('a.prop.ts')).toContain('the file "a.prop.ts", line 1, stopped')
    expect(await run(`return prop('a.prop.ts')`).catch(String)).toContain('stopped')
    expect(await run(`try { prop('b.prop.ts') } catch (e) { return 'caught ' + e.message }`)).toContain(
      'caught the file',
    )
    expect(store.isOriginal).toBe(true)
    // In JavaScript of its own a program may roll dice, but then it never ends.
    const rolls = `add('custom', {from: 'a.prop.ts', values: {a: Math.random()}, room: 'room'})`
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
    const { furniture, call } = setup(furnished(chair({ values: { width: 1 } })))
    await call('save_furniture', { id: 'chair', name: 'My chair' })
    const [kept] = furniture.list()
    expect(kept).toMatchObject({ name: 'My chair', type: 'custom', recipe: { steps: [CHAIR], values: { width: 1 } } })
    expect(kept).not.toHaveProperty('from')
  })

  test('are told of props only where there are some', () => {
    const house = furnished()
    expect(systemPrompt(house)).not.toContain('.prop.ts')
    expect(guides().parts).not.toContain('.prop.ts')
    const [without, more] = [systemPrompt(house), systemPrompt(house, { props: true })]
    expect(more).toContain('prop("armchair.prop.ts")')
    expect(more.length - without.length).toBeLessThan(550)
    expect(guides({ props: true }).parts).toContain('from: "armchair.prop.ts"')
  })
})
