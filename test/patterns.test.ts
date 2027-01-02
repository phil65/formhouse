/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { expect, test } from 'bun:test'
import example from './house.json'
import { drawTool } from '../src/agent/drawing'
import { runTool } from '../src/agent/script'
import { bringOwn, isPattern, ownOf, patternImage, svgOf } from '../src/house/pattern'
import { MyPatterns, onPatternBench, patternBench, withPattern } from '../src/house/patterns'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { Memory } from './memory'

const GERMAN_IDS = { ids: 'mein', unnamed: 'Muster' }
const TILE =
  '<svg viewBox="0 0 20 10"><rect data-name="Grund" width="20" height="10" fill="#f4f1ea"/><g data-name="Punkte" fill="#2f5d8a"><circle cx="5" cy="5" r="2"/></g></svg>'

test('my patterns: kept by name, numbered when the name is taken, replaced on wish', () => {
  const mine = new MyPatterns(new Memory(), GERMAN_IDS)
  const material = { image: patternImage(TILE), size: [0.4, 0.2] as [number, number] }
  const one = mine.add(material, 'Punkte')
  expect(one.id).toBe('mein-punkte')
  expect(mine.add(material, 'Punkte').name).toBe('Punkte 2')
  expect(mine.add({ ...material, size: [1, 0.5] }, 'Punkte', { replace: true }).id).toBe('mein-punkte')
  expect(mine.find('punkte')!.material.size).toEqual([1, 0.5])
  mine.remove('mein-punkte')
  expect(mine.list().map((p) => p.name)).toEqual(['Punkte 2'])
})

test('the drawing tool: one step, the height from the viewBox, colors and a picture back', async () => {
  const store = new HouseStore({ original: patternBench() })
  let named = ''
  const tool = drawTool(
    store,
    { capture: () => Promise.resolve('data:image/png;base64,AAAA') },
    { onName: (n) => (named = n) },
  )
  const result = (await tool.handler({ svg: TILE, size: [0.4], name: 'Punktefliese', roughness: 0.3 })) as any[]
  expect(result[0].text).toContain('40 × 20 cm')
  expect(result[0].text).toContain('#2f5d8a (Punkte)')
  expect(result[1].type).toBe('image')
  expect(named).toBe('Punktefliese')
  const material = onPatternBench(store.house)!
  expect(material.size).toEqual([0.4, 0.2])
  expect(material.roughness).toBe(0.3)
  // Without svg the drawing stays, only the size changes
  await tool.handler({ size: [1, 1] })
  expect(svgOf(onPatternBench(store.house)!.image)).toContain('Punkte')
  expect(onPatternBench(store.house)!.size).toEqual([1, 1])
  store.undo()
  expect(onPatternBench(store.house)!.size).toEqual([0.4, 0.2])
  await expect(tool.handler({ svg: '<svg viewBox="0 0 4 4"><script/></svg>' })).rejects.toThrow('no <script>')
})

test("the house's helper brings one of my patterns into the house by its id", async () => {
  const mine = new MyPatterns(new Memory(), GERMAN_IDS)
  mine.add({ image: patternImage(TILE), size: [0.4, 0.2] }, 'Punkte')
  const store = new HouseStore({ original: example as unknown as House })
  const tool = runTool(
    store,
    {
      current: () => ({ view: 'outside' }),
      selected: () => null,
      show: () => {},
      capture: () => Promise.resolve('data:image/png;base64,AAAA'),
    },
    { patterns: mine },
  )
  const run = async (code: string) => ((await tool.handler({ code })) as any[])[0].text as string
  expect(await run('return house.text("furniture")')).toContain('mein-punkte: Punkte')
  await run('pattern("mein-punkte"); set("living", {walls: "mein-punkte"})')
  expect(isPattern(store.house.materials['mein-punkte']!.image)).toBe(true)
  expect(store.house.floors[0]!.rooms.find((r) => r.id === 'living')!.walls).toBe('mein-punkte')

  // Changed in the workshop since: the house keeps the one it has, and the helper is told how to get the other.
  mine.put({ ...mine.find('mein-punkte')!, material: { image: patternImage(TILE), size: [1, 0.5] } })
  expect(await run('return pattern("mein-punkte").length')).toContain('{own: true}')
  expect(store.house.materials['mein-punkte']!.size).toEqual([0.4, 0.2])
  const text = await run('const name = pattern("mein-punkte", {own: true}); set("living", {walls: name}); return name')
  expect(text).toContain('mein-punkte-2')
  expect(store.house.floors[0]!.rooms.find((r) => r.id === 'living')!.walls).toBe('mein-punkte-2')
  expect(store.house.materials['mein-punkte-2']!.size).toEqual([1, 0.5])
  expect(await run('return pattern("mein-punkte", {own: true})')).toContain('mein-punkte-2')
  await expect(run('pattern("mein-streifen", {own: true})')).rejects.toThrow('no pattern "mein-streifen"')
})

test('a pattern that was changed is laid as it looks now, beside the look the house has', () => {
  const mine = new MyPatterns(new Memory(), GERMAN_IDS)
  const look = (color: string) => ({
    image: patternImage(TILE.replace('#2f5d8a', color)),
    size: [1, 1] as [number, number],
  })
  const red = mine.add(look('red'), 'Tapete')
  const first = bringOwn(example as unknown as House, red)
  expect(first.name).toBe('mein-tapete')
  expect(ownOf(first.house, 'mein-tapete', mine.list())).toEqual({ own: red, now: true })

  const blue = { ...red, material: look('blue') }
  mine.put(blue)
  expect(ownOf(first.house, 'mein-tapete', mine.list())).toEqual({ own: blue, now: false })
  const second = bringOwn(first.house, blue)
  expect(second.name).toBe('mein-tapete-2')
  expect(second.house.materials['mein-tapete']).toEqual(red.material)
  expect(second.house.materials['mein-tapete-2']).toEqual(blue.material)
  expect(ownOf(second.house, 'mein-tapete-2', mine.list())).toEqual({ own: blue, now: true })
  // Laid once more it is the same one.
  expect(bringOwn(second.house, blue)).toEqual(second)

  // Another one that got the name of a removed one
  mine.remove(red.id)
  const green = mine.add(look('green'), 'Tapete')
  expect(green.id).toBe(red.id)
  expect(bringOwn(second.house, green).name).toBe('mein-tapete-3')
  // Two of mine whose ids look like the same one with a number
  const other = mine.add(look('black'), 'Tapete')
  expect(other.id).toBe('mein-tapete-2')
  expect(ownOf(bringOwn(second.house, green).house, 'mein-tapete-3', mine.list())).toEqual({ own: green, now: true })
  expect(ownOf(second.house, 'photo-ab12', mine.list())).toBeUndefined()
})

test('a pattern without a name, and one from a bench of an earlier version', () => {
  const material = { image: patternImage(TILE), size: [0.4, 0.2] as [number, number] }
  expect(new MyPatterns(new Memory()).add(material, ' ')).toMatchObject({ id: 'my-pattern', name: 'Pattern' })
  expect(new MyPatterns(new Memory(), GERMAN_IDS).add(material, '')).toMatchObject({
    id: 'mein-muster',
    name: 'Muster',
  })
  // Its name on the bench was a German one.
  const old = { ...patternBench(), materials: { muster: material } }
  expect(onPatternBench(old)).toEqual(material)
  expect(Object.keys(withPattern(old, material).materials)).toEqual(['pattern'])
})

test('a drawing whose picture fails is drawn all the same, and the helper reads both', async () => {
  const store = new HouseStore({ original: patternBench() })
  const gone = () => {
    throw new Error('The view is gone')
  }
  for (const capture of [async () => gone(), gone]) {
    const result = (await drawTool(store, { capture }).handler({ label: 'Dots', svg: TILE, size: [0.4] })) as any[]
    expect(result).toHaveLength(1)
    expect(result[0].text).toStartWith('Done. One tile is 40 × 20 cm.')
    expect(result[0].text).toEndWith('A picture could not be taken; the pattern is drawn all the same.')
  }
  expect(store.history[0]).toBe('Dots')
})

test('MyPatterns.list() skips corrupt stored materials missing size or with invalid fields', () => {
  const mem = new Memory()
  const mine = new MyPatterns(mem, GERMAN_IDS)
  const good = { image: patternImage(TILE), size: [0.4, 0.2] as [number, number] }
  mine.add(good, 'Good')
  const putRaw = (id: string, material: unknown) =>
    mem.setItem(`formhouse:pattern:${id}`, JSON.stringify({ version: 1, id, name: id, material }))
  putRaw('mein-nosize', { image: good.image })
  putRaw('mein-badsize', { image: good.image, size: [0, 1] })
  putRaw('mein-badrough', { image: good.image, size: [1, 1], roughness: 2 })
  putRaw('mein-badgrain', { image: good.image, size: [1, 1], grain: 'yes' })
  putRaw('mein-badrelief', { image: good.image, size: [1, 1], relief: { image: 'a.png', depth: 0.01 } })
  putRaw('mein-extra', { image: good.image, size: [1, 1], extra: 1 })
  // No surface could name it.
  putRaw('mein:abc', good)
  expect(mine.list().map((p) => p.id)).toEqual(['mein-good'])
})

test('a pattern drawn again keeps its grain, and its relief as long as only colors change', async () => {
  const relief = { image: patternImage(TILE.replace('#2f5d8a', '#ffffff')), depth: 0.004 }
  const before = { image: patternImage(TILE), size: [0.4, 0.2] as [number, number], grain: true, relief }
  const other = TILE.replace('r="2"', 'r="4"')
  const red = TILE.replace('#2f5d8a', 'red').replace('data-name="Grund"', 'data-name="Fond"')

  const store = new HouseStore({ original: patternBench(before) })
  const tool = drawTool(store, { capture: () => Promise.resolve(undefined) })
  await tool.handler({ size: [1, 0.5] })
  expect(onPatternBench(store.house)).toEqual({ ...before, size: [1, 0.5] })
  await tool.handler({ svg: red })
  expect(onPatternBench(store.house)).toEqual({ ...before, size: [1, 0.5], image: patternImage(red) })
  // Its bumps would be in other places than what is drawn.
  await tool.handler({ svg: other })
  expect(onPatternBench(store.house)).toEqual({ image: patternImage(other), size: [1, 0.5], grain: true })

  const house = { ...(example as unknown as House), materials: { dots: before } }
  const inHouse = new HouseStore({ original: house })
  const run = runTool(inHouse, { current: () => ({ view: 'outside' }) } as any)
  await run.handler({ code: `pattern('dots', { svg: pattern('dots'), size: [1, 0.5] })` })
  expect(inHouse.house.materials.dots).toMatchObject({ grain: true, relief, size: [1, 0.5] })
  await run.handler({ code: `pattern('dots', { svg: ${JSON.stringify(other)} })` })
  expect(inHouse.house.materials.dots).toEqual({ image: patternImage(other), size: [1, 0.5], grain: true })
})
