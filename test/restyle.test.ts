import { expect, test } from 'bun:test'
import { rebuild } from '../src/agent/index'
import { runTool } from '../src/agent/script'
import { NO_VIEW } from '../src/agent/tools'
import {
  bench,
  checkHouse,
  EditError,
  fillProps,
  freezeHouse,
  HouseStore,
  onBench,
  PIECE,
  restyleObject,
} from '../src/index'

const color = '#b3261e'
const sofa = () => bench({ type: 'custom', from: 'sofa', seed: 4, options: { pillows: 1 } })

test('restyling writes ordinary settings and returns the actual parts in one edit', async () => {
  const house = sofa()
  const result = await restyleObject(house, PIECE, { color, era: 'classic', material: 'velvet' })
  const one = onBench(result.house)!
  expect(one.options).toEqual({ pillows: 1, fabric: color, era: 'classic', cloth: 'velvet' })
  expect(one.parts).toBeUndefined()
  expect(result.of(one)!.parts!.some((p) => p.surface === 'velvet:' + color)).toBe(true)
  expect(result.changed).toEqual([PIECE])
  const back = await restyleObject(
    result.house,
    PIECE,
    { color: '#6f8a80', era: 'modern', material: 'fabric' },
    { before: result },
  )
  expect(back.house).toEqual(house)
})

test('the file a look chose gives the option its name, even for its default', async () => {
  const house = sofa()
  house.look = { kinds: { sofa: 'other.prop.ts' }, values: { paint: '#fafafa' } }
  const text = `export const options = { paint: {type: 'string', format:'color', means:'color', default:'${color}'} }
    export default (_, dice, set) => ({parts:[part('body', {shape:'box',size:[1,1,1],surface:set.paint})]})`
  const reads: string[] = []
  const read = (name: string) => {
    reads.push(name)
    return name === 'other.prop.ts' ? text : undefined
  }
  const result = await restyleObject(house, PIECE, { color }, { read })
  const one = onBench(result.house)!
  expect(reads.filter((name) => name === 'other.prop.ts')).toHaveLength(1)
  expect(one.options).toEqual({ pillows: 1, paint: color })
  expect(result.of(one)!.parts![0]!.surface).toBe(color)
  expect(house.look.values).toEqual({ paint: '#fafafa' })
  onBench(house)!.changes = { body: { surface: '#004488' } }
  await expect(restyleObject(house, PIECE, { color }, { read })).rejects.toThrow('changed no parts')
})

test('a frozen car still takes colors beside the usual paint', async () => {
  const { house } = await freezeHouse(bench({ type: 'custom', from: 'car' }), {})
  const result = await restyleObject(house, PIECE, { color })
  const one = onBench(result.house)!
  expect(one.recipe!.values.paint).toBe(color)
  expect(one.parts!.some((p) => p.surface?.includes(color))).toBe(true)
  expect(checkHouse(result.house)).toEqual([])
})

test('workshop controls carry their own names', async () => {
  const steps = ['part("a", {shape:"box",size:[1,1,1],surface:param("Finish","#ffffff",{means:"color"})})']
  const { draft } = await rebuild({ steps, values: {} }, undefined)
  const house = bench({ type: 'custom', parts: draft.parts, recipe: { steps, controls: draft.controls, values: {} } })
  const result = await restyleObject(house, PIECE, { color })
  expect(onBench(result.house)!.recipe!.values).toEqual({ Finish: color })
  expect(onBench(result.house)!.parts![0]!.surface).toBe(color)
})

test('older objects keep the other half of a tinted surface', async () => {
  const house = bench({ type: 'table', surface: 'wood:#224466', accent: 'blue' })
  const result = await restyleObject(house, PIECE, { color })
  expect(onBench(result.house)).toMatchObject({ surface: 'wood:' + color, accent: 'blue' })
  const next = await restyleObject(result.house, PIECE, { material: 'marble' })
  expect(onBench(next.house)!.surface).toBe('marble:' + color)
  await expect(restyleObject(next.house, PIECE, { color })).rejects.toThrow('already')
  await expect(restyleObject(house, PIECE, { era: 'classic' })).rejects.toThrow('color or material')
  await expect(restyleObject(house, PIECE, { material: 'mist' })).rejects.toThrow('marble')
})

test('unsupported wishes explain what can be done without changing the piece', async () => {
  const house = sofa()
  await expect(restyleObject(house, PIECE, { material: 'marble', color })).rejects.toThrow(
    'no marble, its cloth can be fabric, velvet, leather, checked or stripes',
  )
  expect(house).toEqual(sofa())
  await expect(restyleObject(house, PIECE, { color: 'red' })).rejects.toThrow('#rrggbb')
  await expect(restyleObject(house, PIECE, { era: 'modern' })).rejects.toThrow('changed no parts')
  await expect(restyleObject(house, 'lost', { color })).rejects.toThrow(EditError)
  await expect(restyleObject(bench({ type: 'custom', from: 'plant' }), PIECE, { color })).rejects.toThrow('green')
  const parts = [{ shape: 'box' as const, size: [1, 1, 1] as [number, number, number], surface: 'wood' }]
  await expect(restyleObject(bench({ type: 'custom', parts }), PIECE, { color })).rejects.toThrow('written by hand')
  const filled = await fillProps(house, {})
  await expect(restyleObject(filled.house as typeof house, PIECE, { color })).rejects.toThrow('filled in')
})

test('the agent sees each change in the same program and a failed request commits nothing', async () => {
  const store = new HouseStore({ original: sofa() })
  const tool = runTool(store, NO_VIEW, { props: () => undefined })
  const run = (code: string) => tool.handler({ code, label: 'style' })
  await expect(run('restyle("piece",{color:"#123456"}); restyle("piece",{material:"marble"})')).rejects.toThrow(
    'no marble',
  )
  expect(store.house).toEqual(sofa())
  await run(
    'restyle("piece",{color:"#123456"}); if (!prop("piece").controls.some(c=>c.means==="color" && c.value==="#123456")) throw Error("missing color"); restyle("piece",{era:"classic"})',
  )
  expect(onBench(store.house)!.options).toEqual({ pillows: 1, fabric: '#123456', era: 'classic' })
  store.undo()
  expect(store.house).toEqual(sofa())
})
