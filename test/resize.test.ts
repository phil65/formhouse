import { expect, test } from 'bun:test'
import { rebuild, workshopPrompt } from '../src/agent/index'
import { GERMAN_EXAMPLES } from '../src/de'
import {
  bench,
  checkHouse,
  checkProp,
  EditError,
  fillProps,
  HouseStore,
  madeSize,
  onBench,
  partsSize,
  PIECE,
  propOptions,
  propText,
  resizeObject,
  standardPiece,
} from '../src/index'

async function workshop(code: string, values = {}) {
  const steps = [code]
  const { draft, stopped } = await rebuild({ steps, values }, undefined)
  expect(stopped).toEqual([])
  return bench({ type: 'custom', parts: draft.parts, recipe: { controls: draft.controls, steps, values } })
}

test('the stool in the prompt gains seats, keeps its legs, and comes back in one undo step', async () => {
  const prompt = workshopPrompt('', { examples: GERMAN_EXAMPLES })
  const code = prompt.slice(prompt.indexOf('const W = "wood'), prompt.indexOf('\npiece({name:'))
  const house = await workshop(code, { Stoff: 'velvet' })
  const store = new HouseStore({ original: house })
  for (const width of [0.9, 1.241]) {
    const from = store.house
    const result = await resizeObject(from, PIECE, { width })
    store.commit(result.house, 'wider', 'drag', from)
  }
  const piece = onBench(store.house)!
  expect(piece.recipe!.values).toEqual({ Breite: 1.24, Stoff: 'velvet' })
  expect(piece.size).toBeUndefined()
  expect(piece.parts!.filter((p) => p.surface === 'velvet')).toHaveLength(3)
  expect(piece.parts!.find((p) => p.name === 'Bein')).toMatchObject({ thick: 0.035 })
  expect(partsSize(piece.parts!)[0]).toBeCloseTo(1.24, 2)
  const back = await resizeObject(store.house, PIECE, { width: 0.4 })
  expect(back.house).toEqual(house)
  store.undo()
  expect(store.house).toEqual(house)
  const file = await propText(piece)
  if (file.text === undefined) throw new Error(file.problem)
  expect(file.fixed).toBeUndefined()
  expect((await checkProp(file.text)).controls).toContainEqual(
    expect.objectContaining({ name: 'Breite', axis: 'width' }),
  )
})

test('built-ins and finished parts use size, and a recipe without marks stays as written', async () => {
  const old = await workshop('part("a", {shape: "box", size: [param("width", 1), 0.6, 0.4], surface: "wood"})')
  expect(checkHouse(old)).toEqual([])
  for (const house of [
    bench({ type: 'shelf', accent: 'red' }),
    bench({ type: 'custom', parts: onBench(old)!.parts }),
    old,
  ]) {
    const one = onBench(house)!
    const [w, d, h] = madeSize(house, one)
    const result = await resizeObject(house, PIECE, { width: 1.8 })
    expect(result.size).toEqual([1.8, d, h])
    expect(onBench(result.house)).toEqual({ ...one, size: result.size })
    expect((await resizeObject(result.house, PIECE, { width: w })).house).toEqual(house)
  }
})

const file = `export const options = {
  width: {type: 'number', minimum: 0.5, maximum: 2, multipleOf: 0.05, default: 1},
  high: {type: 'number', axis: 'height', minimum: 0.5, maximum: 2, default: 1},
  paint: {type: 'string', format: 'color', default: '#ffffff'}
}
export default (_, dice, set) => ({parts: [
  part('board', {shape: 'box', size: [set.width + 0.05, 0.3, set.high], surface: set.paint}),
  part('trim', {shape: 'box', size: [0.2, 0.4, 0.1], surface: 'wood'})
]})`

test('a file keeps the seed, changes and other options, corrects the overhang and stretches only the depth', async () => {
  const house = bench({
    type: 'custom',
    from: 'board.prop.ts',
    options: { paint: '#334455' },
    seed: 8,
    changes: { trim: { surface: 'red' } },
  })
  let reads = 0
  const read = () => {
    reads++
    return file
  }
  const result = await resizeObject(house, PIECE, { width: 1.38, height: 6, depth: 0.7 }, { read })
  expect(reads).toBe(1)
  expect(result.size).toEqual([1.4, 0.7, 2])
  const one = onBench(result.house)!
  expect(one).toEqual({ ...onBench(house)!, options: { paint: '#334455', width: 1.35, high: 2 }, size: result.size })
  const parts = result.of(one)!.parts!
  expect(partsSize(parts)).toEqual([1.4, 0.4, 2])
  expect(parts.map((p) => p.surface)).toEqual(['#334455', 'red'])
  const back = await resizeObject(result.house, PIECE, { width: 1.05, depth: 0.4, height: 1 }, { read, before: result })
  expect(back.house).toEqual(house)
  expect((await resizeObject(house, PIECE, { width: 0.2 }, { read })).size[0]).toBe(0.55)
})

test('the standard sofa offers the same measure in the catalog and in a house', async () => {
  const { options } = (await standardPiece('sofa'))!
  expect(options.properties.width).toMatchObject({ axis: 'width' })
  const house = bench({ type: 'custom', from: 'sofa' })
  const result = await resizeObject(house, PIECE, { width: 2.7 })
  expect(onBench(result.house)!.options).toEqual({ width: 2.7 })
  expect(result.size).toEqual(partsSize(result.of(onBench(result.house)!)!.parts!))
})

test('a count may give a different size. A correction that overshoots loses', async () => {
  const house = await workshop(`const w = param("W", 1, { min: 1, max: 3, axis: "width" })
    part("a", {shape: "box", size: [Math.round(w * 2) / 2, 0.3, 0.4], surface: "wood"})`)
  const result = await resizeObject(house, PIECE, { width: 1.7 })
  expect(result.size).toEqual([1.5, 0.3, 0.4])
  expect(onBench(result.house)!.recipe!.values).toEqual({ W: 1.7 })
  expect(onBench(result.house)!.size).toBeUndefined()
})

test('duplicate and invalid marks point to the option or saved control', async () => {
  for (const [axis, message] of [
    ['width', 'already has axis'],
    ['across', 'axis must be'],
  ] as const) {
    const { problems } = await propOptions(file.replace("axis: 'height'", `axis: '${axis}'`))
    expect(problems[0]).toMatchObject({ line: 3, message: expect.stringContaining(message) })
  }
  const house = await workshop(
    'param("W", 1, {axis: "width"})\npart("a", {shape: "box", size: [1,1,1], surface: "wood"})',
  )
  const { controls } = onBench(house)!.recipe!
  controls.push({ ...controls[0]!, name: 'other' })
  expect(checkHouse(house)[0]).toMatchObject({
    severity: 'warning',
    path: ['objects', 0, 'recipe', 'controls', 1, 'axis'],
    message: expect.stringContaining('already has axis'),
  })
})

test('a failed program, an invalid measure and a filled house are refused', async () => {
  const house = bench({ type: 'custom', from: 'board.prop.ts' })
  const full = await fillProps(house, { 'board.prop.ts': file })
  await expect(resizeObject(house, PIECE, { width: 1 })).rejects.toThrow(EditError)
  await expect(resizeObject(house, PIECE, { height: NaN })).rejects.toThrow('positive')
  await expect(resizeObject(full.house as typeof house, PIECE, { depth: 1 })).rejects.toThrow('filled in')
})
