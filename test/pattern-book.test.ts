/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { expect, test } from 'bun:test'
import example from './house.json'
import type { PieceShot } from '../src/agent/cabinet'
import { patternTools } from '../src/agent/pattern-book'
import { createTools } from '../src/agent/tools'
import { objectSize } from '../src/house/catalog'
import { Furniture, thingOf } from '../src/house/furniture'
import { isPattern, patternImage, svgOf } from '../src/house/pattern'
import { MyPatterns } from '../src/house/patterns'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { validateObject } from '../src/house/validate'
import { Memory } from './memory'

const DOTS =
  '<svg viewBox="0 0 20 10"><g data-name="ground" fill="#f4f1ea"><rect width="20" height="10"/></g><g data-name="dots" fill="#b98a6a"><circle cx="10" cy="5" r="2"/></g></svg>'
const RED = DOTS.replace('#b98a6a', '#aa2222')

function setup(patterns = new MyPatterns(new Memory()), picture = 'data:image/png;base64,AAAA') {
  const store = new HouseStore({ original: structuredClone(example) as unknown as House })
  const furniture = new Furniture(new Memory())
  const shots: PieceShot[] = []
  const pictures = (some: PieceShot[]) => (shots.push(...some), Promise.resolve(picture))
  const tools = createTools(store, undefined, { furniture, patterns, pictures, materials: { wood: '' } })
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<any> =>
    tools.find((tool) => tool.name === name)!.handler(args)
  const write = async (args: Record<string, unknown>) => (await call('write_pattern', args))[0].text as string
  return { store, furniture, patterns, shots, tools, call, write }
}

test('a pattern is drawn and kept without touching the house, and read again', async () => {
  const { store, patterns, shots, call, write } = setup()
  const before = store.house
  const rules = await call('read_pattern')
  expect(rules).toContain('Seamless')
  expect(rules).toEndWith('none yet')
  const result = await call('write_pattern', { name: 'Dots', svg: DOTS, size: [0.4], roughness: 1 })
  expect(result.map(({ type }: any) => type)).toEqual(['text', 'image'])
  expect(result[0].text).toStartWith(
    'Kept as "Dots": one tile is 40 x 20 cm. Colors: #f4f1ea (ground), #b98a6a (dots).',
  )
  expect(store.house).toBe(before)
  expect(store.canUndo).toBe(false)
  expect(patterns.find('Dots')!.material).toEqual({ image: patternImage(DOTS), size: [0.4, 0.2], roughness: 1 })
  expect(await call('read_pattern')).toEndWith('- my-dots "Dots": one tile is 40 x 20 cm')
  expect(await call('read_pattern', { name: 'dots' })).toBe(
    `my-dots "Dots": one tile is 40 x 20 cm, roughness 1.\n${svgOf(patternImage(DOTS))}`,
  )
  await expect(call('read_pattern', { name: 'Stripes' })).rejects.toThrow('no own pattern "Stripes"; there is Dots')

  // Photographed as a board of three times three.
  const [{ piece }] = shots as [PieceShot]
  expect(objectSize(piece)).toEqual([1.2, 0.01, 0.6])
  expect(validateObject(thingOf(piece))).toEqual([])
  expect(Object.keys(piece.patterns!)).toEqual([piece.parts![0]!.surface!])

  // Another size, and the drawing stays.
  await write({ name: 'dots', size: [0.8, 0.4] })
  expect(patterns.list()).toHaveLength(1)
  expect(patterns.find('Dots')!.material).toEqual({ image: patternImage(DOTS), size: [0.8, 0.4], roughness: 1 })
})

test('what it keeps is a surface in the house and in own furniture', async () => {
  const { store, furniture, call, write } = setup()
  expect(await write({ name: 'Dots', svg: DOTS, size: [0.4, 0.2] })).toContain('pattern("my-dots", {own: true})')
  const code = `set('sofa', {surface: pattern('my-dots', {own: true})})`
  await call('run', { label: 'x', code })
  expect(store.house.objects.find(({ id }) => id === 'sofa')!.surface).toBe('my-dots')
  expect(isPattern(store.house.materials['my-dots']!.image)).toBe(true)
  const box = 'part("a", {shape: "box", size: [1, 1, 1], at: [0, 0, 0], surface: "my-dots"})'
  expect(await call('write_furniture', { name: 'Cube', code: box })).not.toContain('Check these')
  expect(Object.keys(furniture.find('Cube')!.patterns!)).toEqual(['my-dots'])
})

test('a mistake keeps nothing, and that of somebody else is replaced only on wish', async () => {
  const { patterns, write } = setup()
  await expect(write({ name: ' ', svg: DOTS })).rejects.toThrow('Nothing was kept: name is missing')
  await expect(write({ name: 'Dots' })).rejects.toThrow('Nothing was kept: there is nothing yet')
  await expect(write({ name: 'Dots', svg: '<svg viewBox="0 0 1 1"><script/></svg>' })).rejects.toThrow('no <script>')
  await expect(write({ name: 'Dots', svg: DOTS, size: [500] })).rejects.toThrow('0.01 to 100 metres')
  for (const size of [[0.4, -1], [-1], ['x'], []])
    await expect(write({ name: 'Dots', svg: DOTS, size })).rejects.toThrow('size: [width, height]')
  // With its size in pixels it would be longer than what can be read again.
  const long = DOTS.replace('</svg>', `<!--${'x'.repeat(100_000 - DOTS.length - 7)}--></svg>`)
  await expect(write({ name: 'Dots', svg: long })).rejects.toThrow('at most 100 KB')
  expect(patterns.list()).toEqual([])

  await write({ name: 'Dots', svg: DOTS })
  const other = setup(patterns)
  await expect(other.write({ name: 'dots', svg: RED })).rejects.toThrow('that you did not write')
  expect(svgOf(patterns.find('Dots')!.material.image)).not.toContain('#aa2222')
  await other.write({ name: 'dots', svg: RED, replace: true })
  expect(svgOf(patterns.find('Dots')!.material.image)).toContain('#aa2222')
  expect(patterns.list()).toHaveLength(1)
  // Its own as well, once another one has changed it.
  await expect(write({ name: 'Dots', svg: DOTS })).rejects.toThrow('changed since')
  await write({ name: 'Dots', svg: DOTS, replace: true })
  await write({ name: 'Dots', svg: RED })
})

test('several draw at the same time, and one without a picture is kept as well', async () => {
  const { patterns, call } = setup(undefined, '')
  const names = ['A', 'B', 'C']
  const all = await Promise.all(names.map((name) => call('write_pattern', { name, svg: DOTS })))
  for (const result of all) {
    expect(result).toHaveLength(1)
    expect(result[0].text).toEndWith('There is no picture; it is kept all the same.')
  }
  expect(patterns.list().map(({ name }) => name)).toEqual(names)
})

test('a picture that breaks off at once is no reason to say that nothing was kept', async () => {
  const patterns = new MyPatterns(new Memory())
  const pictures = () => {
    throw new Error('no graphics card')
  }
  const [, write] = patternTools({ patterns, pictures })
  expect(((await write!.handler({ name: 'Dots', svg: DOTS })) as any)[0].text).toContain('it is kept all the same')
  expect(patterns.list()).toHaveLength(1)
})

test('a host whose patterns can only be read has no tool for new ones', () => {
  const store = new HouseStore({ original: example as unknown as House })
  const names = (patterns: MyPatterns | Pick<MyPatterns, 'list' | 'find'>) =>
    createTools(store, undefined, { patterns }).map(({ name }) => name)
  expect(names(new MyPatterns(new Memory()))).toContain('write_pattern')
  expect(names({ list: () => [], find: () => undefined })).not.toContain('write_pattern')
})
