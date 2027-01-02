import { expect, test } from 'bun:test'
import {
  checkHouse,
  checkPattern,
  fileProblems,
  filesOf,
  fillModels,
  fillProps,
  patternOptions,
  findInStock,
  freezeHouse,
  packHouse,
  standardPattern,
  standardPatterns,
  stockItem,
  svgOf,
  unpackHouse,
  validateHouse,
} from '../src'
import { STOCK } from '../src/scenery'
import { testHouse } from './house'

const file = 'print.pattern.ts'
const text = `export const meta = {about: 'Ink on paper', roles: ['wallpaper'], tags: ['ink']}
export const options = {ink: {type: 'string', format: 'color', default: '#663311'}}
export default function print(where, dice, set) {
  const x = dice.whole('spot', 0, 1000)
  const svg = '<svg viewBox="0 0 1000 1000"><circle fill="' + set.ink + '" cx="' + x + '" r="10"/></svg>'
  return {svg, size:[0.3,0.3], roughness:0.6, relief:{svg:svg.replace(set.ink,'white'),depth:0.001}}
}`
const files = { [file]: text }

test('a pattern names its file and only the filled house has its drawings', async () => {
  const house = testHouse('en')
  house.materials = {
    paper: { from: file, options: { ink: '#123456' } },
    other: { from: file },
    old: { image: 'paper.png', size: [1, 1] },
  }
  expect(validateHouse(house)).toEqual([])
  expect(filesOf(house)[0]).toMatchObject({
    name: file,
    kind: 'pattern',
    uses: [{ path: ['materials', 'paper', 'from'] }, { path: ['materials', 'other', 'from'] }],
  })
  const before = JSON.stringify(house)
  const filled = await fillProps(house, files)
  expect(filled.problems).toEqual([])
  const paper = filled.house.materials.paper!
  expect(svgOf(paper.image!)).toContain('#123456')
  expect(paper).toMatchObject({ size: [0.3, 0.3], roughness: 0.6, relief: { depth: 0.001 } })
  expect(filled.house.materials.old).toBe(house.materials.old!)
  expect(JSON.stringify(house)).toBe(before)
  expect(() => checkHouse(filled.house)).toThrow('filled in')
  expect((await fillProps(house, files, { before: filled })).house.materials.paper).toBe(paper)
  const changed = await fillProps(house, { [file]: text.replace('0.001', '0.002') }, { before: filled })
  expect(changed.house.materials.paper).toMatchObject({ relief: { depth: 0.002 } })
  expect(fillModels(house, files).problems[0]!.message).toContain('fillProps')
  expect((await stockItem(file, text)).item?.level).toBe('pattern')
  expect((await patternOptions(text)).schema?.properties.ink).toMatchObject({ format: 'color' })
  expect(filled.house.materials.other).toEqual((await checkPattern(text, { seed: 'other' })).material!)
})

test('the errors say which file, line or option, and the good drawing stays', async () => {
  const house = testHouse('en')
  house.materials = { a: { from: file }, b: { from: 'bad.pattern.ts' }, c: { from: file, options: { ink: 'oops' } } }
  const bad = { ...files, 'bad.pattern.ts': 'export default function draw(){\n missing()\n}' }
  expect(fileProblems(house, files)[0]).toContain('bad.pattern.ts')
  const { problems, of, house: full } = await fillProps(house, bad)
  expect(problems.map((p) => p.path)).toEqual([
    ['materials', 'b', 'from'],
    ['materials', 'c', 'options', 'ink'],
  ])
  expect(problems[0]!.message).toContain('"bad.pattern.ts", line 2')
  expect(checkHouse(house, { props: of, files: bad, placement: false }).filter((p) => p.severity === 'error')).toEqual(
    problems,
  )
  expect(full.materials.a!.image).toBeDefined()
  expect(full.materials.b!.image).toBeUndefined()
  expect(
    validateHouse({ ...house, materials: { a: { from: file, image: 'paper.png', size: [1, 1] } } }).length,
  ).toBeGreaterThan(0)
})

test('both drawings pass the SVG checks and the measurements must make sense', async () => {
  for (const [field, wrong] of Object.entries({
    svg: '<svg viewBox="0 0 2 2"><script/></svg>',
    relief: { svg: '<svg viewBox="0 0 2 2" onload="bad"></svg>', depth: 0.01 },
    size: [0, 1],
    roughness: 2,
  })) {
    const source = text.replace('depth:0.001}}', `depth:0.001}, ${field}:${JSON.stringify(wrong)}}`)
    const result = await checkPattern(source)
    expect(result.material).toBeUndefined()
    expect(result.problems[0]!.message).toContain(field)
  }
  // Relief depth must meet the same 0.00001 m minimum as validateHouse().
  const tiny = await checkPattern(text.replace('depth:0.001', 'depth:0.000001'))
  expect(tiny.material).toBeUndefined()
  expect(tiny.problems[0]!.message).toContain('relief')
  const minOk = await checkPattern(text.replace('depth:0.001', 'depth:0.00001'))
  expect(minOk.problems).toEqual([])
  expect(minOk.material!.relief!.depth).toBe(0.00001)
})

test('the stock has four patterns and the host can supply a file of the same name', async () => {
  const names = ['gravel', 'tiles', 'wallpaper', 'wood']
  expect(findInStock(STOCK, { level: 'pattern' }).map((item) => item.name)).toEqual(names)
  const house = testHouse('en')
  house.materials = {
    drive: { from: 'gravel', options: { color: '#b9b2a4' }, seed: 3 },
    trim: { from: 'wood', options: { kind: 'oak', knots: 0.3 } },
    paper: { from: 'wallpaper' },
    splash: { from: 'tiles' },
  }
  expect(fileProblems(house, {})).toEqual([])
  const filled = await fillProps(house, {})
  expect(filled.problems).toEqual([])
  for (const [name, material] of Object.entries(filled.house.materials)) {
    if ('from' in material) throw new Error(name)
    expect(Boolean(material.relief)).toBe(name !== 'paper')
    expect(svgOf(material.image).length).toBeLessThan(name === 'drive' ? 50_000 : 20_000)
  }
  expect(svgOf(filled.house.materials.drive!.image!)).toContain('#b9b2a4')
  house.materials = { drive: { from: 'gravel' }, trim: { from: 'wod' } }
  const own = await fillProps(house, { gravel: text }, { before: filled })
  expect(own.problems[0]!.message).toContain('wood')
  expect(fileProblems(house, {})[0]).toContain('wood')
  expect(own.house.materials.drive!.size).toEqual([0.3, 0.3])
  expect(await standardPattern('constructor')).toBeUndefined()
  house.materials = { paper: { from: 'prnt.pattern.ts' } }
  expect((await fillProps(house, files)).problems[0]!.message).toContain(file)
})

test('every wood, layout and motif makes a small drawing and repeats for a seed', async () => {
  for (const {
    text,
    options: { properties },
  } of await standardPatterns()) {
    const [name, choice] = Object.entries(properties).find(([, v]) => 'enum' in v) ?? []
    for (const pick of choice && 'enum' in choice ? choice.enum : ['']) {
      const settings = { seed: 19, options: name ? { [name]: pick } : {} }
      const sample = await checkPattern(text, settings)
      expect(sample.problems).toEqual([])
      expect(await checkPattern(text, settings)).toEqual(sample)
      const { image, relief } = sample.material!
      for (const svg of relief ? [image, relief.image] : [image])
        expect(new TextEncoder().encode(svgOf(svg)).length).toBeLessThan(choice ? 20_000 : 50_000)
    }
  }
})

test('a frozen house keeps the drawings with their relief and fits into a parcel', async () => {
  const house = { ...testHouse('en'), objects: [] }
  house.materials = { drive: { from: 'gravel', seed: 3 }, bad: { from: 'nowhere' } }
  house.floors[0]!.rooms[0]!.floor = 'drive'
  expect(() => packHouse({ name: 'x', house, original: house })).toThrow('freezeHouse')
  const { house: whole } = await fillProps(house, {})
  const { house: frozen, problems } = await freezeHouse(house, {})
  expect(frozen.materials.drive).toEqual(whole.materials.drive!)
  expect(frozen.materials.drive).toMatchObject({ relief: { image: expect.any(String) } })
  expect(problems).toHaveLength(1)
  expect(frozen.materials.bad).toEqual(house.materials.bad!)
  expect(validateHouse(frozen)).toEqual([])
  delete frozen.materials.bad
  expect(unpackHouse(packHouse({ name: 'x', house: frozen, original: frozen })).house).toEqual(frozen)
  frozen.materials.drive = { image: 'a.png', size: [1, 1], relief: { image: 'heights.png', depth: 0.1 } }
  expect(validateHouse(frozen)[0]).toContain('relief')
  const { house: some } = await freezeHouse(house, {}, { ids: ['sofa'] })
  expect(some.materials).toEqual(house.materials)
})
