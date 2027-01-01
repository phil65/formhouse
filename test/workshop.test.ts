/* eslint-disable @typescript-eslint/no-explicit-any -- tool results have no fixed type */
import { expect, test } from 'bun:test'
import { adjusted, type Angle, rebuild, tryControls } from '../src/agent/carpentry'
import { designTool } from '../src/agent/design'
import { runProgram } from '../src/agent/program'
import * as THREE from 'three'
import example from './house.json'
import { MaterialLibrary } from '../src/build/materials'
import { buildObject } from '../src/build/objects'
import { objectSize, partBoxes, partsSize } from '../src/house/catalog'
import { liftOf, topOf } from '../src/house/rests'
import { applyOps } from '../src/house/edit'
import { Furniture, type Piece, pieceOf, placeInSight } from '../src/house/furniture'
import { patternImage } from '../src/house/pattern'
import type { House, HouseObject, Part } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { checkHouse } from '../src/house/check'
import { validateHouse } from '../src/house/validate'
import { bench, designProblems, forBench, layOnBench, named, onBench, rebuilt } from '../src/house/workshop'
import { Memory } from './memory'

function setup(active = () => true) {
  const furniture = new Furniture(new Memory())
  const store = new HouseStore({ original: bench() })
  const taken: [Angle[], string[] | undefined][] = []
  const shown: unknown[] = []
  const names: string[] = []
  const outdoor: (boolean | null)[] = []
  const ideas: string[][] = []
  const tool = designTool(
    store,
    {
      capture: (angles, parts) => {
        taken.push([angles, parts])
        return Promise.resolve('data:image/png;base64,AAAA')
      },
      show: (...args) => void shown.push(args),
    },
    {
      furniture,
      active,
      materials: { wood: '' },
      onName: (n) => names.push(n),
      onOutdoor: (is) => outdoor.push(is),
      onIdeas: (list) => ideas.push(list),
    },
  )
  const run = async (code: string, more = {}) => {
    const content = (await tool.handler({ code, ...more })) as any[]
    return { text: content[0].text as string, pictures: content.filter((c) => c.type === 'image').length }
  }
  const parts = () => onBench(store.house)?.parts ?? []
  return { store, furniture, taken, shown, names, outdoor, ideas, run, parts }
}

const STOOL = `
  const W = "wood:#8a5a3c", h = 0.45
  part("seat", {shape: "box", size: [0.4, 0.3, 0.035], at: [0, 0, h - 0.035], round: 0.01, surface: W})
  part("leg", {shape: "tube", path: [[0.12, -0.1, h - 0.03], [0.17, -0.14, 0]], thick: 0.035, top: 0.75, mirror: "xy", surface: W})
  piece({name: "Hocker"})`

test('a program says what the piece takes, where it belongs and what to remember, without another picture', async () => {
  const { store, taken, outdoor, run } = setup()
  const { text } = await run(`${STOOL}; piece({power: 60, outdoor: true, note: "Aus dem Baumarkt"})`)
  expect(text).toContain('Kept with it: {"power":60,"outdoor":true,"note":"Aus dem Baumarkt"}.')
  expect(outdoor).toEqual([true])
  const first = onBench(store.house)!
  expect([first.power, first.note, first.name]).toEqual([60, 'Aus dem Baumarkt', undefined])
  expect(first).not.toHaveProperty('outdoor')
  expect(validateHouse(store.house)).toEqual([])
  expect(taken).toHaveLength(1)

  // Alone it is no step to run again, and nothing new to look at. Null takes it away.
  expect((await run('piece({power: 2000, note: null})')).pictures).toBe(0)
  const { power, note, recipe } = onBench(store.house)!
  expect([power, note, recipe!.steps.length]).toEqual([2000, undefined, 1])
  store.undo()
  expect(onBench(store.house)!.note).toBe('Aus dem Baumarkt')

  // Its doors are open for a look: that is worth pictures.
  expect(await run('piece({open: true})')).toMatchObject({ pictures: 1 })
  expect(onBench(store.house)!.open).toBe(true)
  await run('piece({open: null})')
  expect(onBench(store.house)!.open).toBeUndefined()

  await expect(run('piece({power: "viel"})')).rejects.toThrow('piece: power must be')
  await expect(run('piece({outdoor: "yes"})')).rejects.toThrow('outdoor must be true or false')
  await expect(run('piece({price: 9})')).rejects.toThrow(
    'piece takes name, lift, power, outdoor, note, open, not "price"',
  )
  // On an empty bench there is nothing it could be kept with.
  expect((await setup().run('piece({power: 5})')).text).not.toContain('Kept')
})

test('what belongs outside is put there, and no house hears of the word', () => {
  const grill: Piece = {
    type: 'custom',
    name: 'Grill',
    outdoor: true,
    power: 2000,
    parts: [{ shape: 'box', size: [1, 1, 1], surface: 'red' }],
  }
  const furniture = new Furniture(new Memory())
  const kept = furniture.add(grill, 'Grill')
  expect(furniture.list()).toEqual([{ ...grill, id: kept.id, name: 'Grill' }])
  const house = example as unknown as House
  const floor = house.floors[0]!
  const sight = {
    view: floor.id,
    point: [0, 0] as [number, number],
    close: false,
    side: 'south' as const,
    selected: null,
  }
  expect(placeInSight(house, grill, sight).floor).toBeUndefined()
  expect(placeInSight(house, { ...grill, outdoor: false }, sight).floor).toBe(floor.id)
  for (const item of [
    { ...grill, position: [-6, -6] },
    { type: kept.id, position: [-6, -6] },
  ]) {
    const next = applyOps(house, [{ op: 'add', to: 'objects', item }], (type) => furniture.find(type)).house
    expect(next.objects.at(-1)).toMatchObject({ power: 2000 })
    expect(next.objects.at(-1)).not.toHaveProperty('outdoor')
    expect(validateHouse(next)).toEqual([])
  }
})

test('a thing of the catalog keeps its watts and its place in the workshop', () => {
  expect(forBench({ type: 'fridge' }).power).toBe(120)
  expect(forBench({ type: 'fridge', power: 90 }).power).toBe(90)
  expect(forBench({ type: 'sofa' })).not.toHaveProperty('power')
  expect(forBench({ type: 'swing' }).outdoor).toBe(true)
  expect(validateHouse(bench(forBench({ type: 'swing' })))).toEqual([])
})

test('a bench is a house like others, only empty', () => {
  expect(validateHouse(bench())).toEqual([])
  expect(onBench(bench())).toBeUndefined()
})

test('a program builds a piece out of named parts', async () => {
  const { store, taken, names, ideas, run, parts } = setup()
  const { text, pictures } = await run(STOOL, { label: 'Hocker', next: ['Mit Kissen', 7] })
  expect(text).toBe('Done: 2 parts, 0.4 wide, 0.315 deep, 0.45 high.\nIt is called "Hocker" now.')
  expect(pictures).toBe(1)
  expect(taken).toEqual([[['angle', 'front', 'left', 'back'], undefined]])
  expect(names).toEqual(['Hocker'])
  expect(ideas).toEqual([['Mit Kissen']])
  expect(parts().map((p) => p.name)).toEqual(['seat', 'leg'])
  expect(store.history).toEqual(['Hocker'])
  expect(validateHouse(store.house)).toEqual([])

  // Only what is said changes; null takes a field away.
  await run(
    'part("seat", {surface: "red", round: null}); move("*", [0, 0, 0]); part("cushion", {shape: "cushion", size: [0.36, 0.26, 0.06], at: [0, 0, box("seat").top - 0.005], surface: "#a33"})',
  )
  expect(parts()[0]).toEqual({ name: 'seat', shape: 'box', size: [0.4, 0.3, 0.035], at: [0, 0, 0.415], surface: 'red' })
  expect(parts()[2]!.at).toEqual([0, 0, 0.445])
  await run('remove("c*")')
  expect(parts()).toHaveLength(2)
  store.undo()
  expect(parts()).toHaveLength(3)
  expect((await run('return parts().map((p) => [p.name, p.top])')).text).toBe(
    '[["seat",0.45],["leg",0.423],["cushion",0.505]]',
  )
})

test('the color of a light may be written as its glow', async () => {
  const { run, parts } = setup()
  const lamp = 'shape: "sphere", size: [0.1, 0.1, 0.1]'
  await run(
    `part("on", {${lamp}, surface: "#eee", glow: "#ff7ad9"}); part("off", {${lamp}, surface: "#eee", glow: false})`,
  )
  expect(parts().map(({ surface, glow }) => [surface, glow])).toEqual([
    ['#ff7ad9', true],
    ['#eee', false],
  ])
  await expect(run(`part("odd", {${lamp}, glow: "very much: so: bright"})`)).rejects.toThrow('surface must be')
})

test('what is wrong with a program that has types is told, not its first type', async () => {
  const typed = `const wide: number = 1\npart('a', { shape: 'box', size: [wide, 1, 1], surface: 'wood' })\n`
  const { run } = setup()
  expect(await run(`${typed}const a = = 1`).catch(String)).toContain('(line 3)')
  expect(await run(`${typed};/^(a+)+$/.test('a')`).catch(String)).toContain('could take too long')
})

test('what goes wrong names the line and the part, and nothing is changed', async () => {
  const { store, run } = setup()
  await run(STOOL)
  const { house } = store
  const why = (code: string) => run(code).then(String, (error: Error) => error.message)
  expect(await why('part("a", {shape: "tube", surface: "red"})')).toContain(
    '(line 1): part "a": shape "tube" needs path',
  )
  expect(await why('\npart("a", {shape: "blob"})')).toContain('(line 2): part "a": shape must be')
  expect(await why('remove("sat")')).toContain('did you mean seat')
  const half = await run(
    'part("a", {shape: "sphere", size: [0.1, 0.1, 0.1], at: [0, 0, 0.45], surface: "red"})\nremove("nothing")',
  )
  expect(half.text).toStartWith('The program stopped (line 2): No part "nothing"')
  expect(half.text).toContain("don't start over")
  store.undo()
  expect(await why('look("behind")')).toContain('a view is one of angle, front')
  expect(await why('part("x", {shape: "piece", piece: "sofaa"})')).toContain('such as sofa')
  expect(store.house).toBe(house)
  await expect(setup(() => false).run('return 1')).rejects.toThrow('another piece')
})

test('notes what no cabinet maker would leave', () => {
  const seat: Part = { name: 'seat', shape: 'box', size: [0.4, 0.4, 0.04], at: [0, 0, 0.4], surface: 'red' }
  const leg: Part = {
    name: 'leg',
    shape: 'box',
    size: [0.04, 0.04, 0.4],
    at: [0.15, 0.15, 0],
    mirror: 'xy',
    surface: 'red',
  }
  expect(designProblems([seat, leg])).toEqual([])
  expect(designProblems([seat])).toEqual(['the whole piece floats 40 cm above the floor'])
  expect(designProblems([seat], true)).toEqual([])
  const back: Part = { ...seat, name: 'back', at: [0, 0.2, 0.6] }
  expect(designProblems([seat, leg, back])[0]).toBe('in the air, touching nothing that stands: back (16 cm above seat)')
  const knob: Part = { name: 'knob', shape: 'box', size: [0.02, 0.02, 0.02], at: [0, -0.214, 0.41], surface: 'red' }
  expect(designProblems([seat, leg, knob])[0]).toContain(': knob (4 mm in front of seat)')
  const aside: Part = { ...knob, at: [0.25, 0, 0.5] }
  expect(designProblems([seat, leg, aside])[0]).toContain(': knob (4 cm right of and 6 cm above seat)')
  expect(designProblems([{ ...leg, at: [0.15, 0.15, -0.1] }])[0]).toBe('below the floor by 10 cm: leg')
  expect(designProblems([{ ...seat, at: [0.5, 0, 0] }])).toEqual([
    'not centred: its middle is 50 cm too far to the right, so its 40 cm count as 140 cm: put x = 0 in the middle of the parts',
  ])
})

test('new shapes know how far they reach', () => {
  const tube: Part = {
    shape: 'tube',
    path: [
      [0.1, 0, 0],
      [0.2, 0.1, 0.5],
    ],
    thick: 0.04,
    mirror: 'x',
  } as Part
  expect(partBoxes(tube)).toHaveLength(2)
  expect(partsSize([tube])).toEqual([0.439, 0.239, 0.505])
  expect(
    partsSize([
      {
        shape: 'outline',
        outline: [
          [-0.3, 0],
          [0.3, 0],
          [0, 0.4],
        ],
        thick: 0.02,
      },
    ]),
  ).toEqual([0.6, 0.02, 0.4])
  expect(
    partsSize([
      {
        shape: 'outline',
        flat: true,
        outline: [
          [-0.3, -0.2],
          [0.3, -0.2],
          [0, 0.2],
        ],
        thick: 0.02,
      },
    ]),
  ).toEqual([0.6, 0.4, 0.02])
  expect(
    partsSize([
      {
        shape: 'body',
        sections: [
          [0, 0.2, 0.1],
          [0.3, 0.4, 0.2],
        ],
      },
    ]),
  ).toEqual([0.4, 0.2, 0.3])
  expect(partsSize([{ shape: 'piece', piece: 'plant' }])).toEqual([0.5, 0.5, 1.1])
})

test('a flat bar takes the room it is drawn in, not that of a round one as thick as it is wide', () => {
  const materials = new MaterialLibrary()
  const paths: Part['path'][] = [
    [[-1, 0, 0.3], [1, 0, 0.3]],
    [[0, -0.6, 0.3], [0, 0.6, 0.5]],
    [[-0.7, -0.4, 0.3], [0.7, 0.4, 0.9]],
  ] // prettier-ignore
  for (const path of paths) {
    const bar: Part = { shape: 'tube', path, thick: [0.8, 0.2], surface: 'wood' }
    const object: HouseObject = { id: 'bar', type: 'custom', position: [0, 0], rotation: 0, parts: [bar] }
    const { min, max } = new THREE.Box3().setFromObject(buildObject(object, materials, bench().scene))
    const [box] = partBoxes(bar)
    const drawn = [[min.x, -max.z, min.y], [max.x, -min.z, max.y]] // prettier-ignore
    for (const [i, side] of [box!.min, box!.max].entries())
      for (const [k, v] of side.entries()) expect(Math.abs(v - drawn[i]![k]!)).toBeLessThan(0.002)
    expect(box!.min[2]).toBeGreaterThan(0)
  }
})

test('everything can go to the bench: own pieces with names for their parts, others as one part', () => {
  const part: Part = { shape: 'box', size: [1, 1, 1], at: [0, 0, 0], surface: 'red' }
  expect(named([part, part, { ...part, name: 'top' }]).map((p) => p.name)).toEqual(['box', 'box-2', 'top'])
  const sofa = forBench({ type: 'sofa', surface: 'red', name: 'Sofa' }, 'Sofa')
  expect(sofa).toEqual({
    type: 'custom',
    name: 'Sofa',
    parts: [{ name: 'Sofa', shape: 'piece', piece: 'sofa', surface: 'red', rest: true }],
  })
  expect(validateHouse(bench(sofa))).toEqual([])
})

test('a piece goes to the bench and back with its patterns', () => {
  const { store } = setup()
  const dots = {
    image: patternImage('<svg viewBox="0 0 4 4"><circle r="1" fill="red"/></svg>'),
    size: [1, 1] as [number, number],
  }
  const parts: Part[] = [{ name: 'seat', shape: 'box', size: [0.5, 0.5, 0.4], surface: 'dots' }]
  layOnBench(store, { type: 'custom', name: 'Hocker', parts, patterns: { dots } })
  expect(store.house.materials).toEqual({ dots })
  expect(pieceOf(onBench(store.house)!, store.house)).toEqual({ type: 'custom', parts, patterns: { dots } })
  // Laying it there is nothing to undo.
  expect(store.canUndo).toBe(false)
})

const TABLE = `
  const W = param("Breite", 1.2, {min: 0.8, max: 2}), n = param("Böden", 1, {min: 0, max: 3})
  const oak = param("Farbe", "#8a5a3c"), top = param("Platte", "wood", {options: ["wood", "marble"]})
  part("top", {shape: "box", size: [W, 0.6, 0.04], at: [0, 0, 0.7], surface: top === "wood" ? "wood:" + oak : top})
  part("leg", {shape: "box", size: [0.05, 0.05, 0.7], at: [W / 2 - 0.05, 0.25, 0], mirror: "xy", surface: oak})
  for (let i = 0; i < n; i++) part("shelf " + (i + 1), {shape: "box", size: [W - 0.05, 0.55, 0.02], at: [0, 0, 0.15 + i * 0.18], surface: oak})
  if (param("Schublade", false)) part("drawer", {shape: "box", size: [0.4, 0.5, 0.1], at: [0, 0, 0.6], surface: oak})`

test('a measure belongs to one slider, including when a later program adds another', async () => {
  const { run } = setup()
  await expect(run('param("Paint", true, {axis: "height"})')).rejects.toThrow('only a number')
  await expect(run('param("Width", 1, {axis: "x"})')).rejects.toThrow('axis must be')
  const width = 'param("Breite", 1, {min: 0.5, max: 2, axis: "width"})'
  await run(`${width}; ${STOOL}`)
  await run(width)
  await expect(run('param("Länge", 1, {axis: "width"})')).rejects.toThrow('"Breite" already has axis "width"')
})

test('a piece can be adjusted without the helper', async () => {
  const { store, run } = setup()
  const { text } = await run(TABLE)
  expect(text).toContain('Breite')
  const piece = () => onBench(store.house)!
  expect(piece().recipe!.controls).toEqual([
    { name: 'Breite', kind: 'number', value: 1.2, initial: 1.2, min: 0.8, max: 2, step: 0.01 },
    { name: 'Böden', kind: 'number', value: 1, initial: 1, min: 0, max: 3, step: 1, whole: true },
    { name: 'Farbe', kind: 'color', value: '#8a5a3c', initial: '#8a5a3c' },
    { name: 'Platte', kind: 'choice', value: 'wood', initial: 'wood', options: ['wood', 'marble'] },
    { name: 'Schublade', kind: 'switch', value: false, initial: false },
  ] as any)
  expect(validateHouse(store.house)).toEqual([])

  const wide = (await adjusted(piece(), { Breite: 1.8, Böden: 2, Schublade: true }, undefined))!
  expect(partsSize(wide.parts)[0]).toBe(1.8)
  expect(wide.parts.map((p) => p.name)).toEqual(['top', 'leg', 'shelf 1', 'shelf 2', 'drawer'])
  // A later program of the helper builds on what the person has set.
  store.edit([{ op: 'set', id: piece().id, item: { ...wide } }])
  await run(
    'part("vase", {shape: "cylinder", size: [0.1, 0.1, 0.2], at: [0, 0, 0.74], surface: "white"}); setParam("Böden", 0)',
  )
  expect(piece().parts!.map((p) => p.name)).toEqual(['top', 'leg', 'drawer', 'vase'])
  expect(partsSize(piece().parts!)[0]).toBe(1.8)
  // Beyond the ends there is nothing.
  const far = (await adjusted(piece(), { Breite: 9 }, undefined))!
  expect(partsSize(far.parts)[0]).toBe(2)
  // Without programs there is nothing to run.
  expect(await adjusted({ parts: piece().parts! }, { Breite: 1 }, undefined)).toBeUndefined()
})

test('a control the helper has set: the piece survives it, and the person can still change it', async () => {
  const { store, run } = setup()
  const piece = () => onBench(store.house)!
  const build = `const W = param("Breite", 1.2, {min: 0.8, max: 2})
    part("top", {shape: "box", size: [W, 0.6, 0.04], surface: "red"})`
  await run(build)
  // Built anew in the same program: then there is no such control yet when it runs again.
  const { text } = await run(`setParam("Breite", 1.5); clear(); ${build}`)
  expect(text).toContain('1.5 wide')
  expect(partsSize(piece().parts!)[0]).toBe(1.5)
  const narrow = (await adjusted(piece(), { Breite: 1 }, undefined))!
  expect(partsSize(narrow.parts)[0]).toBe(1)
  expect(narrow.recipe.controls[0]!.value).toBe(1)
  // The same without starting over
  await run(`setParam("Breite", 1.8); ${build.replace('"top"', '"shelf"')}`)
  const wide = (await adjusted(piece(), { Breite: 0.9 }, undefined))!
  expect(wide.parts.map((part) => partsSize([part])[0])).toEqual([0.9, 0.9])
})

test('what a program took from another own piece stays, also when that one is changed or gone', async () => {
  const { store, furniture, run } = setup()
  const leg: Part = {
    name: 'leg',
    shape: 'box',
    size: [0.05, 0.05, 0.7],
    at: [0.4, 0.2, 0],
    mirror: 'xy',
    surface: 'oak',
  }
  const legs = furniture.add({ type: 'custom', parts: [leg] }, 'Legs')
  const top = `part("top", {shape: "box", size: [param("Width", 1, {min: 0.6, max: 2}), 0.5, 0.03], at: [0, 0, 0.7], surface: "oak"})`
  await run(`${top}
    const own = mine().find((one) => one.name === "Legs")
    for (const {name, ...rest} of mine(own.id)) part(name, rest)`)
  const table = onBench(store.house)!
  const legOf = async (...from: Parameters<typeof adjusted>) => {
    const next = await adjusted(...from)
    return next && [next.parts.length, next.parts.find((part) => part.name === 'leg')?.size]
  }
  expect(await legOf(table, { Width: 1.2 }, furniture)).toEqual([2, leg.size])
  furniture.put({ ...legs, parts: [{ ...leg, size: [0.05, 0.05, 0.4] }] })
  expect(await legOf(table, { Width: 1.2 }, furniture)).toEqual([2, leg.size])
  furniture.remove(legs.id)
  expect(await legOf(table, { Width: 1.2 }, furniture)).toEqual([2, leg.size])
  expect(await legOf(table, { Width: 1.2 }, undefined)).toEqual([2, leg.size])
  // Only what it took goes along, not the names of the others.
  furniture.add({ type: 'custom', parts: [leg] }, 'A secret')
  expect(JSON.stringify(table.recipe)).toContain('Legs')
  expect(JSON.stringify(table.recipe)).not.toContain('secret')

  // Built by a version that didn't write it down: rather nothing than a table without legs.
  const steps = table.recipe!.steps.map((code) => code.slice(code.indexOf('\n') + 1))
  const old = { ...table, recipe: { ...table.recipe!, steps } }
  expect(await adjusted(old, { Width: 1.2 }, furniture)).toBeUndefined()
  furniture.put(legs)
  expect(await legOf(old, { Width: 1.2 }, furniture)).toEqual([2, leg.size])
})

test('a program that stopped at a mistake leaves the controls working', async () => {
  const { store, run } = setup()
  await run(`part("top", {shape: "box", size: [param("Width", 1, {min: 0.6, max: 2}), 0.5, 0.03], surface: "oak"})
    remove("nothing")`)
  const next = await adjusted(onBench(store.house)!, { Width: 1.2 }, undefined)
  expect(partsSize(next!.parts)[0]).toBe(1.2)
})

test('what never ends or leaves nothing is not kept, and no step of a piece stops', async () => {
  const { store, run } = setup()
  const why = (code: string) => run(code).then(String, (error: Error) => error.message)
  await run(STOOL)
  const { house } = store
  const ball = 'part("ball", {shape: "sphere", size: [0.1, 0.1, 0.1], surface: "red"})'
  expect(await why(`${ball}; while (true) {}`)).toContain('timed out')
  expect(await why('clear(); part("bad", {shape: "box", size: [-1, 1, 1], surface: "wood"})')).toContain('size')
  expect(await why('remove("*"); remove("nothing")')).toContain('No part "nothing"')
  expect(store.house).toBe(house)
  // Within a line, a loop or a function: what was built until then comes out of it again.
  await run(
    `for (const x of [1, 2, 3]) { part("ball " + x, {shape: "sphere", size: [0.1, 0.1, 0.1], at: [x, 0, 0], surface: "red"}); if (x > 1) null.x }`,
  )
  const { parts, recipe } = onBench(store.house)!
  expect(parts!.map((part) => part.name)).toEqual(['seat', 'leg', 'ball 1', 'ball 2'])
  const again = await rebuild(recipe!, undefined)
  expect(again).toMatchObject({ stopped: [], draft: { parts } })
}, 15_000)

test('a part copied from the list keeps its shape', async () => {
  const { run, parts, furniture } = setup()
  const { id } = furniture.add(
    { type: 'custom', parts: [{ name: 'foot', shape: 'box', size: [0.1, 0.1, 0.7], top: 0.5, surface: 'oak' }] },
    'Foot',
  )
  await run(`
    part("shelf", {shape: "box", size: [0.8, 0.3, 0.03], at: [0, 0, 1.5], surface: "wood"})
    const [shelf] = parts(), [foot] = mine("${id}")
    if (shelf.top !== 1.53 || foot.top !== 0.7) throw new Error("top is where it ends")
    part("shelf 2", {...shelf, at: [0, 0, 1.8]})
    const {name, ...rest} = foot
    part("foot 1", rest)
    part("foot 2", {...foot, at: [1, 0, 0], top: 0.8})
    part("vase", {shape: "box", size: [0.1, 0.1, 0.2], at: [0, 0, shelf.top], surface: "red"})`)
  expect(parts().map((part) => part.top)).toEqual([undefined, undefined, 0.5, 0.8, undefined])
  expect(parts()[4]!.at).toEqual([0, 0, 1.53])
})

test('parts with the same edges keep their own shape when they are copied', async () => {
  const { run, parts } = setup()
  await run(`
    const box = {shape: "cylinder", size: [0.4, 0.4, 0.5], surface: "wood"}
    part("cone", {...box, top: 0.5})
    part("post", box)
    const [cone, post] = parts()
    part("cone 2", {...cone, at: [1, 0, 0]})
    part("post 2", {...post, at: [2, 0, 0]})`)
  expect(parts().map(({ name, top }) => [name, top])).toEqual([
    ['cone', 0.5],
    ['post', undefined],
    ['cone 2', 0.5],
    ['post 2', undefined],
  ])
})

test('a control of another kind begins with its new value', async () => {
  const { store, run } = setup()
  await run(`param("Style", true); param("Shade", "#aabbcc"); param("Legs", 4, {min: 3, max: 6})
    part("top", {shape: "box", size: [1, 0.5, 0.03], surface: "oak"})`)
  await run('setParam("Style", false); setParam("Legs", 5)')
  const { text } = await run(`return [param("Style", "oak", {options: ["oak", "walnut"]}),
    param("Shade", 0.5, {min: 0.2, max: 1}), param("Legs", "#112233")]`)
  expect(text).toContain('["oak",0.5,"#112233"]')
  expect(onBench(store.house)!.recipe!.controls.map(({ kind }) => kind)).toEqual(['choice', 'number', 'color'])
})

test('a control gets other ends, also without the value it began with', async () => {
  const { store, run } = setup()
  await run('part("top", {shape: "box", size: [param("Width", 1, {min: 0.6, max: 2}), 0.5, 0.03], surface: "oak"})')
  await run('param("Width", 1, {min: 0.8, max: 1.2})')
  const [control] = onBench(store.house)!.recipe!.controls
  expect(control).toMatchObject({ value: 1, initial: 1, min: 0.8, max: 1.2 })
  await run('part("top", {size: [param("Width", 0.38, {min: 0.3, max: 0.5}), 0.5, 0.03]})')
  expect(onBench(store.house)!.recipe!.controls[0]).toMatchObject({ value: 0.38, initial: 0.38, max: 0.5 })
  await expect(run('setParam("Width", NaN)')).rejects.toThrow('Width')
  // Ends and steps that no slider has, and no file could hold.
  for (const wrong of ['{max: Infinity}', '{min: -Infinity}', '{min: "0", max: "5"}', '{min: null}'])
    await expect(run(`param("Depth", 1, ${wrong})`)).rejects.toThrow('needs numbers min < max')
  for (const step of ['0', '-0.1', 'NaN', 'Infinity', '"0.1"'])
    await expect(run(`param("Depth", 1, {step: ${step}})`)).rejects.toThrow('step must be a number above 0')
  // Alone on an empty bench it is nothing yet.
  const empty = setup()
  await empty.run('param("Width", 1)')
  expect(empty.store.canUndo).toBe(false)
})

test('another piece on the bench meanwhile is left alone', async () => {
  const program = `${STOOL}\nlook("front"); look("back"); show("left")`
  // Changed while the controls are tried ...
  let asked = 0
  const early = setup(() => asked++ < 2)
  expect((await early.run(program)).pictures).toBe(0)
  expect([early.names, early.shown]).toEqual([['Hocker'], []])
  // ... or while the first picture is taken.
  const late: ReturnType<typeof setup> = setup(() => !late.taken.length)
  expect((await late.run(program)).pictures).toBe(1)
})

test('a stretched piece stays stretched, and other parts make its programs void', async () => {
  const { store, run } = setup()
  await run(TABLE)
  const { id } = onBench(store.house)!
  store.edit([{ op: 'set', id, item: { size: [2.4, 0.6, 0.74] } }])
  const next = (await adjusted(onBench(store.house)!, { Breite: 0.8 }, undefined))!
  expect(next.size).toEqual([1.6, 0.6, 0.74])
  store.edit([{ op: 'set', id, item: { parts: [{ shape: 'box', size: [1, 1, 1], surface: 'red' }] } }])
  expect(onBench(store.house)!.recipe).toBeUndefined()
})

test('both ends of a slider are tried', async () => {
  const { run } = setup()
  const { text } = await run(`
    const h = param("Höhe", 0.5, {min: 0.3, max: 0.9})
    part("foot", {shape: "box", size: [0.3, 0.3, 0.5], surface: "red"})
    part("top", {shape: "box", size: [0.5, 0.5, 0.05], at: [0, 0, h], surface: "red"})`)
  expect(text).toContain('with Höhe = 0.9')
})

test('one drag of a slider is one step', () => {
  const { store } = setup()
  store.edit([{ op: 'add', to: 'objects', item: { type: 'sofa', position: [0, 0] } }])
  const { id } = store.house.objects[0]!
  for (const width of [2.1, 2.2, 2.3])
    store.edit([{ op: 'set', id, item: { size: [width, 0.9, 0.8] } }], 'Größe', undefined, 'hold-1')
  store.edit([{ op: 'set', id, item: { size: [2.6, 0.9, 0.8] } }], 'Größe', undefined, 'hold-2')
  store.undo()
  expect(store.house.objects[0]!.size).toEqual([2.3, 0.9, 0.8])
  store.undo()
  expect(store.house.objects[0]!.size).toBeUndefined()
})

test('what hangs or stands on a table is where it was after it was rebuilt', () => {
  const { house } = applyOps(example as unknown as House, [
    { op: 'add', to: 'objects', item: { id: 'clock', type: 'clock', room: 'living' } },
    { op: 'add', to: 'objects', item: { id: 'low', type: 'clock', room: 'living', lift: 1.2 } },
    { op: 'add', to: 'objects', item: { id: 'lamp', type: 'pendant', room: 'living' } },
    { op: 'add', to: 'objects', item: { id: 'arch', type: 'candles', on: 'dining-table' } },
  ])
  const get = (from: House, id: string) => from.objects.find((o) => o.id === id)!
  const change = (from: House, id: string, change: (piece: Piece) => Piece = (piece) => piece) => {
    const object = get(from, id)
    // "Rebuild" lays it on the bench, "Done, change it in the house" brings it back.
    const laid = bench(forBench(pieceOf(object, from)))
    const item = rebuilt(from, object, change(pieceOf(onBench(laid)!, laid)))
    const result = applyOps(from, [{ op: 'set', id, item }])
    expect(result.warnings).toEqual([])
    return result.house
  }
  let now = house
  for (const id of ['clock', 'low', 'lamp', 'arch']) now = change(now, id)
  expect(['clock', 'low', 'lamp', 'arch'].map((id) => liftOf(now, get(now, id)))).toEqual([1.8, 1.2, 1.9, 0.75])
  expect(topOf(now, get(now, 'lamp'))).toBeCloseTo(house.floors[0]!.height)
  // Once more, as the piece it is now
  for (const id of ['clock', 'lamp', 'arch']) now = change(now, id)
  expect(['clock', 'lamp', 'arch'].map((id) => liftOf(now, get(now, id)))).toEqual([1.8, 1.9, 0.75])
  // Longer: it hangs lower. The height a piece was given in the workshop wins.
  const longer = change(house, 'lamp', (piece) => ({ ...piece, size: [0.45, 0.45, 1.1] }))
  expect(topOf(longer, get(longer, 'lamp'))).toBeCloseTo(house.floors[0]!.height)
  expect(
    get(
      change(house, 'clock', (piece) => ({ ...piece, lift: 0.5 })),
      'clock',
    ).lift,
  ).toBe(0.5)
  // What stands on the floor has no height
  expect(get(change(house, 'sofa'), 'sofa')).not.toHaveProperty('lift')
  // Kept in "My furniture" it knows its height on the wall
  expect(forBench({ type: 'clock' }).lift).toBe(1.8)
  expect(forBench({ type: 'candles' })).not.toHaveProperty('lift')
})

test('a lamp as a part fills the room its size says, not the one below it', () => {
  const object = { id: 'x', ...forBench({ type: 'pendant' }), position: [0, 0], rotation: 0 } as unknown as HouseObject
  const group = buildObject(object, new MaterialLibrary(), bench().scene)
  const { min, max } = new THREE.Box3().setFromObject(group, true)
  expect(min.y).toBeCloseTo(0, 1)
  expect(max.y).toBeCloseTo(objectSize(object)[2], 1)
})

const boxed = (code: string) => `const w = param("Width", 1, {min: 0.5, max: 2})
  part("slat-1", {shape: "box", size: [w, 1, 1], surface: "red"}); ${code}`
const made = (...codes: string[]) => ({
  parts: [{ name: 'slat-1', shape: 'box', size: [1, 1, 1], surface: 'red' }] as any,
  recipe: {
    base: [],
    steps: codes.map(boxed),
    values: {},
    controls: [{ name: 'Width', kind: 'number', value: 1 }],
  } as any,
})

test('a recipe that is damaged opens, is told about, and its slider throws nothing', async () => {
  const house = (recipe: any): House => ({
    ...bench(),
    objects: [{ id: 'chest', type: 'custom', position: [0, 0], rotation: 0, parts: made().parts, recipe }],
  })
  const about = (recipe: any) =>
    checkHouse(house(recipe)).flatMap(({ message, path }) =>
      message.includes('recipe') ? [[path.slice(3).join('.'), message.split('nothing: ')[1]]] : [],
    )
  const { recipe } = made('')
  const old = [recipe, { ...recipe, base: undefined }, { ...recipe, base: null }, { ...recipe, base: made().parts }]
  for (const fine of old) expect(about(fine)).toEqual([])
  const options = { name: 'Look', kind: 'choice', value: 'a', options: [1] }
  for (const [part, path, text] of [
    [{ base: 'x' }, 'base', 'base must be the parts it began with'],
    [{ base: [null, ...made().parts] }, 'base', 'part 1'],
    [{ base: [{ shape: 'box', name: 7 }] }, 'base', 'name must be a text'],
    [{ values: { Width: [[]], Look: 'a' } }, 'values.Width', '"Width" must be a number, a text'],
    [{ controls: [{ name: 'Width' }] }, '', 'control "Width": kind must be'],
    [{ controls: [{ name: 'Width', kind: 'number', value: null }] }, 'value', 'value must be'],
    [{ controls: [options] }, 'options', 'options must be a list of texts'],
  ] as const) {
    const damaged = { ...recipe, ...part }
    expect(validateHouse(house(damaged)), text).toEqual([])
    expect(about(damaged), text).toEqual([[expect.stringContaining(path), expect.stringContaining(text)]])
    const [object] = new HouseStore({ original: house(damaged) }).house.objects
    const other = await adjusted(object!, { Width: 2 }, undefined)
    expect(other!.parts.at(-1)!.size, text).toEqual([2, 1, 1])
    expect(await adjusted({ ...object!, recipe: { ...damaged, steps: [] } }, {}, undefined), text).toEqual(
      text === 'part 1' ? expect.anything() : undefined,
    )
  }
})

const LONG = '("a".repeat(40) + "b")'
/** Harmless until it meets a text: only the check right before can stop it. */
const LATE = `/${'.*'.repeat(12)}c/`

test('no regular expression in the programs of a piece can hold up the page', async () => {
  for (const code of [
    `/^(a+)+$/.test(${LONG})`,
    `/^(a+)+$/.exec(${LONG})`,
    `${LONG}.match(/^(a+)+$/)`,
    `${LONG}.match("^(a+)+$")`,
    `${LONG}.matchAll(/^(a+)+$/g)`,
    `${LONG}.search("^(a+)+$")`,
    `${LONG}.split(/^(a+)+$/)`,
    `${LONG}.replace(/^(a+)+$/, "")`,
    `${LONG}.replaceAll(/^(a+)+$/g, "")`,
    `new RegExp("^(a|a)*$").test(${LONG})`,
    `/^${'a?'.repeat(40)}${'a'.repeat(40)}$/.test("a".repeat(40))`,
    `/^${'(a|a)'.repeat(40)}c/.test(${LONG})`,
    `/${'.*'.repeat(12)}c/.test(${LONG})`,
    `/^(?:a{1,20}){1,20}$/.test(${LONG})`,
    `/^${'a{999999999}'.repeat(3)}/.test(${LONG})`,
    // Not around the check either
    `const r = ${LATE}; Object.defineProperty(r, "source", {value: "a"}); r.test(${LONG})`,
    `let n = 0; ${LONG}.match({toString: () => (n++ ? "${LATE.slice(1, -1)}" : "(a+)+")})`,
    `let n = 0; ${LATE}.test({toString: () => (n++ ? "a" : ${LONG})})`,
    `try { RegExp.prototype.test = 1 } catch {} try { delete RegExp.prototype.test } catch {} ${LATE}.test(${LONG})`,
    `let n = 0; const {call} = Function.prototype; Function.prototype.call = function (on, ...more) { if (n++ === 0) throw 1; return call.apply(this, [on, ...more]) }; ${LATE}.test(${LONG})`,
    `Object.getOwnPropertyDescriptor(RegExp.prototype, "source").get.call = () => { throw 1 }; ${LATE}.test(${LONG})`,
    `const undefined = "${LATE.slice(1, -1)}"; ${LONG}.match("${LATE.slice(1, -1)}")`,
    `const undefined = "${LATE.slice(1, -1)}"; ${LONG}.search("${LATE.slice(1, -1)}")`,
    `const r = /^[\\q{a|aa}]+$/v; Object.defineProperty(r, "unicodeSets", {value: false}); r.test(${LONG})`,
    `Object.defineProperty(RegExp.prototype, "unicodeSets", {value: false}); Object.defineProperty(RegExp.prototype, "flags", {value: ""}); /^[\\q{a|aa}]+$/v.test(${LONG})`,
    `/()\\1{1000000000,}/.test("")`,
    `"".match("(?<".repeat(200000))`,
    `new RegExp("[\\\\p{L}--\\\\p{N}]".repeat(25000), "v")`,
    `new RegExp("\\\\p{L}".repeat(50000), "u")`,
    `/a/.constructor("\\\\p{L}".repeat(50000), "u")`,
    `/${'(?:|)'.repeat(10)}()\\1{90000}b/.test("")`,
    `/(?<a>)${'(?:|)'.repeat(10)}\\k<a>{90000}b/.test("")`,
    `const R = require("RegExp"); R("a")`,
    `const R = (await import("node:RegExp")).default; R("a")`,
    `/a/.constructor("a")`,
    `/${'\\p{RGI_Emoji}'.repeat(3800)}/iv.test("a")`,
    `/${'\\p{L}'.repeat(3800)}/iu.test("a")`,
    `const Object = 1, String = 2; ${LATE}.test(${LONG})`,
    `function Object() {} function String() {} function RegExp() {} ${LATE}.test(${LONG})`,
  ]) {
    const start = performance.now()
    const { stopped, endless, draft } = await rebuild(made(code).recipe, undefined)
    expect({ code, stopped, endless, parts: draft.parts.length <= 1 }).toEqual({
      code,
      stopped: [0],
      endless: false,
      parts: true,
    })
    expect(performance.now() - start).toBeLessThan(2000)
  }
}, 60_000)

test('the usual regular expressions still work in them', async () => {
  const code = `
    const names = parts().map((p) => p.name).filter((name) => /^slat-(\\d+)$/.test(name))
    const [, kind, side] = "leg-left".match(/^(leg|seat)(?:-(left|right))?$/)
    const { key } = "k: v".match(/(?<key>\\w+):\\s*(\\w+)/).groups
    const all = [names.length, kind, side, key, "a b  c".replace(/\\s+/g, "-"), "a,b;c".split(/[,;]/, 2).join(), "a.b".split(".").length,
      "leg-1".replace(/(\\w+)-(\\d+)/, (_, a, b) => b + a), [..."a1b2".matchAll(/([a-z])(\\d)/g)].map((m) => m[2]).join(), "abc".search("c"),
      ("-".repeat(200) + "2024-01-31").match(/\\d{4}-\\d{2}-\\d{2}/).index,
      "surface: solid oak".match(/^\\s*([^:]+):\\s*(.+)$/)[2], (" ".repeat(150) + "x ").replace(/^\\s+|\\s+$/g, "")]
    if (all.join("|") !== "1|leg|left|k|a-b-c|a,b|2|1leg|1,2|2|200|solid oak|x") throw new Error(all.join("|"))`
  expect((await rebuild(made(code).recipe, undefined)).stopped).toEqual([])
})

test('the helper is told at once when a program of a piece has such an expression', async () => {
  const { run } = setup()
  const told = '(line 3): the regular expression /'
  await expect(run(boxed(`\nif (/^(a+)+$/.test(${LONG})) remove("slat-1")`))).rejects.toThrow(told)
  expect((await run(boxed(`\nif (${LATE}.test(${LONG})) remove("slat-1")`))).text).toContain(told)
})

test('a program of a piece that can not be read is told as it was written', async () => {
  const told = (code: string) =>
    runProgram(code, () => ({}), { foreign: true }).then(
      () => '',
      (error) => String(error),
    )
  for (const code of ['const x = ;', 'const a = 1\nconst b = ;']) {
    expect(await told(code)).not.toContain('defineProperty')
  }
  expect(await told('const a = 1\nconst b = ;')).toContain('  1 | const a = 1\n> 2 | const b = ;')
  expect(await told('return new RegExp("a")')).toContain('between slashes')
  expect(await told('const RegExp = 3')).toBe('')
  await expect(runProgram('  ', () => ({}), { foreign: true })).rejects.toThrow('empty')
})

test('a slider with an end at which the program never stops is told', async () => {
  const code = 'if (w === 2) while (true) {}'
  const recipe = { ...made(code).recipe, controls: [{ name: 'Width', kind: 'number', value: 1, min: 0.5, max: 2 }] }
  expect(await tryControls(recipe, false, undefined)).toEqual(['with Width = 2: the program takes too long'])
}, 20_000)

test('programs without an end take the time of one, however many there are', async () => {
  const start = performance.now()
  expect(
    await adjusted(made(...Array.from({ length: 5 }, () => 'while (true) {}')), { Width: 2 }, undefined),
  ).toBeUndefined()
  expect(performance.now() - start).toBeLessThan(7000)
}, 60_000)

test('more warnings and pictures than fit are said', async () => {
  const { store, run } = setup()
  const { text } = await run(
    'for (let i = 0; i < 14; i++) part("p" + i, {shape: "box", size: [0.1, 0.1, 0.1], at: [i * 0.1 - 0.65, 0, 0], surface: "nix" + i})',
  )
  expect(text.match(/no material/g)).toHaveLength(10)
  expect(text).toEndWith('\n- ... and 4 more: they are told with the next change')
  const { history } = store
  const looks = await run('for (const angle of ["front", "back", "left", "right", "above"]) look(angle)')
  expect(looks.pictures).toBe(3)
  expect(looks.text).toBe('Check these:\n- look(): at most 3 in one program, the others were left out')
  expect(store.history).toEqual(history)
})

test('a control is not set to what it can not be, and the helper reads what it can be', async () => {
  const { store, run } = setup()
  await run(`param("Height", 0.5, {min: 0.3, max: 0.6}); param("Shade", "#aabbcc")
    part("a", {shape: "box", size: [0.4, 0.3, param("Height")], surface: param("Fabric", "wood", {options: ["wood", "wood:#8a5a3c"]})})`)
  const { house } = store
  const { text } = await run('setParam("Fabric", "leather"); setParam("Height", 0.9); setParam("Shade", "red")')
  expect(text.split('\n')).toEqual([
    'Check these:',
    `- setParam: "Fabric" can't be "leather", its options are wood, wood:#8a5a3c; it stays "wood"`,
    `- setParam: "Height" can't be 0.9, it goes from 0.3 to 0.6; it stays 0.5`,
    `- setParam: "Shade" can't be "red", a color is "#rrggbb"; it stays "#aabbcc"`,
  ])
  expect(store.house).toBe(house)
  // The ends themselves are fine, and what else the program does is done.
  const both = await run('setParam("Height", 0.6); setParam("Fabric", "leather")')
  expect(both.text).toContain(
    'Controls: Height = 0.6, Shade = #aabbcc, Fabric = wood.\nCheck these:\n- setParam: "Fabric"',
  )
  expect(store.history).toHaveLength(2)
})

test('a choice offers twelve options and among them its own value; the helper hears which are left out', async () => {
  const { store, run } = setup()
  const names = Array.from({ length: 14 }, (_, i) => `wood:#8a5a${10 + i}`)
  const { text } = await run(
    `part("a", {shape: "box", size: [0.4, 0.3, 0.5], surface: param("Wood", "${names[13]}", {options: ${JSON.stringify(names)}})})`,
  )
  expect(text).toContain(`- param("Wood") offers at most 12 options; left out: ${names[11]}, ${names[12]}`)
  const [control] = onBench(store.house)!.recipe!.controls
  expect(control!.options).toEqual([...names.slice(0, 11), names[13]!])
  expect(control!.value).toBe(names[13]!)
  // Chosen and chosen back.
  const other = (await adjusted(onBench(store.house)!, { Wood: names[0]! }, undefined))!
  expect(other.recipe.controls[0]).toMatchObject({ value: names[0], options: control!.options })
  const back = (await adjusted({ ...onBench(store.house)!, ...other }, { Wood: names[13]! }, undefined))!
  expect(back.parts[0]!.surface).toBe(names[13]!)
})

test('part() validates directly without cloning a house and reports all problems', async () => {
  const { run, parts } = setup()
  const clone = globalThis.structuredClone
  let clones = 0
  const draft = { parts: [] as Part[], controls: [], values: {}, cleared: false }
  const { runStep } = await import('../src/agent/carpentry')
  globalThis.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
    clones++
    return clone(value, options)
  }) as typeof structuredClone
  try {
    await runStep(
      draft,
      'for (let i = 0; i < 10; i++) part("s" + i, { shape: "box", size: [0.1, 0.1, 0.1], at: [i * 0.1, 0, 0], surface: "wood" })',
      undefined,
    )
  } finally {
    globalThis.structuredClone = clone
  }
  expect(clones).toBe(0)
  expect(draft.parts).toHaveLength(10)
  await expect(run('part("bad", { shape: "box" })')).rejects.toThrow(/needs size[\s\S]*needs surface/)
  expect(parts()).toHaveLength(0)
})
