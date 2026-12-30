import { expect, test } from 'bun:test'
import { checkProp, fillProps, freezeHouse } from '../src/props/fill'
import { propText } from '../src/props/text'
import { withParts } from '../src/scenery/finish'
import { CATALOG } from '../src/house/catalog'
import { changedHouse, keptBelow } from '../src/house/changes'
import { applyOps } from '../src/house/edit'
import { pieceOf } from '../src/house/furniture'
import { houseSchema } from '../src/house/json-schema'
import { massOf } from '../src/house/mass'
import { DENSITY } from '../src/house/material'
import { quantities } from '../src/house/quantities'
import { type Changes, type House, type HouseObject, MADE_OF, type Part } from '../src/house/schema'
import { shellHouse } from '../src/house/shell'
import { validateHouse, validateObject } from '../src/house/validate'
import { volumesOf } from '../src/house/volumes'

const litres = (part: Part) => volumesOf(part).reduce((sum, { volume }) => sum + volume * 1000, 0)
const custom = (...parts: Part[]) => ({ type: 'custom', parts })
const box = { shape: 'box', size: [0.4, 0.5, 0.02], surface: 'wood' } as const satisfies Part

test('how much there is of a shape', () => {
  const PI = Math.PI
  // Each with what it is by hand, in litres, and how far from that sides instead of a curve may be.
  // prettier-ignore
  const shapes: [string, Part, number, number][] = [
    ['box', { ...box }, 4, 1e-6],
    ['four in the corners', { ...box, at: [1, 1, 0], mirror: 'xy' }, 16, 1e-6],
    ['three rows of five', { ...box, repeat: [{ count: 5, step: [1, 0, 0] }, { count: 3, step: [0, 0, 1] }] }, 60, 1e-6],
    ['narrower above', { shape: 'box', size: [1, 1, 0.3], top: 0.5 }, 175, 1e-6],
    ['cylinder', { shape: 'cylinder', size: [0.2, 0.2, 0.5] }, 5 * PI, 0.01],
    ['with a hole', { ...box, cut: [{ shape: 'box', size: [0.2, 0.2, 0.1], at: [0, 0, -0.04] }] }, 3.2, 1e-3],
    ['board with a hole', { shape: 'outline', thick: 0.02, outline: [[0, 0], [1, 0], [1, 1], [0, 1]], holes: [[[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]]] }, 19.2, 1e-3],
    ['ball', { shape: 'sphere', size: [0.2, 0.2, 0.2] }, (4 / 3) * PI, 0.025],
    ['dome with a wall', { shape: 'sphere', size: [0.4, 0.4, 0.2], half: true, hollow: 0.02 }, (2 / 3) * PI * (8 - 1.8 ** 3), 0.03],
    ['tub', { shape: 'body', square: 1, sharp: true, hollow: 0.05, sections: [[0, 1, 1], [0.5, 1, 1]] }, 500 - 900 * 0.9 * 0.45, 0.12],
    ['rod', { shape: 'tube', path: [[0, 0, 0], [0, 0, 1]], thick: 0.02 }, 0.1 * PI, 1e-6],
    ['leg that thins', { shape: 'tube', path: [[0, 0, 0], [0, 0, 1]], thick: 0.02, top: 0.5 }, (0.1 * PI * 7) / 12, 1e-6],
    ['strip', { shape: 'tube', path: [[0, 0, 0], [2, 0, 0]], thick: [0.1, 0.02] }, 4, 1e-6],
    ['ring', { shape: 'ring', size: [0.42, 0.42, 0.02] }, 0.4 * PI * 0.1 * PI, 0.01],
    ['cloth', { shape: 'sheet', lines: [[[0, 0, 0], [1, 0, 0]], [[0, 0, 2], [1, 0, 2]]] }, 12, 1e-6],
    ['roof', { shape: 'roof', size: [2, 1, 0.5] }, 500, 1e-6],
    ['slopes of a roof', { shape: 'roof', size: [2, 1, 0.5], thick: 0.05 }, 100, 1e-6],
    ['letters', { shape: 'text', size: [1, 0.01, 0.2], text: 'Open' }, 0, 0],
  ]
  for (const [name, part, by, off] of shapes)
    expect([name, Math.abs(litres(part) - by) <= by * off]).toEqual([name, true])
})

test('where the middle of a shape is', () => {
  // A gable: a third of its height, a shed: two thirds of the way back, a cone: a quarter up, a leg half as thick at its end: 11/28
  const size: [number, number, number] = [2, 1, 0.6]
  const shapes: [Part, number[]][] = [
    [{ shape: 'roof', size, at: [1, 0, 0] }, [1, 0, 0.2]],
    [{ shape: 'roof', size, form: 'shed' }, [0, 1 / 6, 0.2]],
    [{ shape: 'cone', size, rotate: [180, 0, 0], at: [0, 0, 1] }, [0, 0, 0.85]],
    [{ shape: 'tube', path: [[0, 0, 0], [0, 0, 1]], thick: 0.1, top: 0.5 }, [0, 0, 11 / 28]], // prettier-ignore
  ]
  for (const [part, middle] of shapes)
    for (const [k, v] of volumesOf(part)[0]!.center.entries()) expect(v).toBeCloseTo(middle[k]!, 4)
})

test('from the parts: their volume and what they are made of', () => {
  // 4 l with 650 kg/m³
  expect(massOf(custom(box))).toEqual({ kg: 2.6, by: 'parts', center: [0, 0, 0.01] })
  expect(massOf(custom({ ...box, surface: 'wood:#ff0000' }))!.kg).toBe(2.6)
  expect(massOf(custom({ ...box, surface: '#ff0000', material: 'oak' }))!.kg).toBe(2.8)
  expect(massOf(custom({ ...box, surface: 'fabric', material: 'foam' }))!.kg).toBe(0.2)
  // Twice as long and half as high again as it is written
  expect(massOf({ ...custom(box), size: [0.8, 0.5, 0.03] })).toMatchObject({ kg: 7.8, center: [0, 0, 0.015] })
  // With an iron foot on the right, below it
  const foot: Part = { shape: 'box', size: [0.1, 0.1, 0.01], at: [0.1, 0, -0.01], surface: 'iron' }
  const { kg, center } = massOf(custom(box, foot))!
  expect(kg).toBeCloseTo(2.6 + 0.785, 2)
  expect(center![0]).toBeCloseTo((0.1 * 0.785) / kg, 2)
  // A wheel is of one material; its tyre and its spokes else of two.
  const wheel: Part = { shape: 'wheel', size: [0.05, 0.6, 0.6], surface: '#222222', accent: 'wood', material: 'wood' }
  expect(massOf(custom(wheel))!.by).toBe('parts')
})

test('a guess where something is assumed, and nothing where too much is', () => {
  // A fridge is no block of steel: its skin of 5.3 m² is 1.5 mm thick.
  const fridge: Part = { shape: 'box', size: [0.6, 0.6, 1.9], surface: 'metal' }
  expect(massOf(custom(fridge))).toMatchObject({ kg: 62.17, by: 'guess' })
  const knob: Part = { shape: 'box', size: [0.1, 0.1, 0.02], at: [0, 0, 0.02], surface: 'gold' }
  expect(massOf(custom(box, knob))).toMatchObject({ kg: 2.73, by: 'parts' })
  for (const surface of ['#aa3333', 'plaster', 'lacquer', 'gold', 'velvet:#aa3333', 'my-picture'])
    expect([surface, massOf(custom({ ...box, surface }))]).toEqual([surface, undefined])
  // As what it is said to be, else as its type, in proportion to its size
  expect(massOf({ type: 'sofa' })).toEqual({ kg: 75, by: 'guess' })
  expect(massOf({ type: 'sofa', size: [4.2, 0.95, 0.85] })!.kg).toBe(150)
  expect(massOf({ ...custom({ ...box, surface: 'red' }), as: 'chair', size: [0.45, 0.5, 0.9] })!.kg).toBe(6)
  // Nothing is known of a piece whose file wasn't read.
  expect(massOf({ type: 'custom', from: 'chair', as: 'chair' })).toBeUndefined()
  const none = Object.keys(CATALOG).filter((type) => !massOf({ type }))
  expect(none).toEqual(['tree', 'conifer', 'bush', 'hedge', 'flowerbed', 'pond', 'custom'])
})

test('what is said goes first, and wrong words are told', () => {
  expect(massOf({ ...custom(box), mass: 3 })).toEqual({ kg: 3, by: 'stated', center: [0, 0, 0.01] })
  const wrong = (fields: object) => validateObject({ ...custom(box), ...fields }).join()
  expect(wrong({ mass: 62 })).toBe('')
  for (const mass of [0, -1, '62 kg', NaN]) expect(wrong({ mass })).toContain('mass must be kilograms, a number from')
  expect(wrong({ weight: 62 })).toContain('did you mean "mass"?')
  const made = (material: unknown) => validateObject(custom({ ...box, material } as Part)).join()
  for (const material of MADE_OF) expect([made(material), DENSITY[material] > 0]).toEqual(['', true])
  expect(made('aluminum')).toContain('did you mean "aluminium"?')
  expect(made('planks')).toContain('"planks" is only a surface; did you mean "pine"?')
  expect(made('wood:#aa3333')).toContain('without a color: how it looks is its surface')
  expect(made('velvet')).toContain('"foam" or "upholstery" for what is under it')
  expect(made(7)).toContain('one of wood, oak')
  const { object, part } = houseSchema().$defs as Record<string, { properties: Record<string, unknown> }>
  expect(object!.properties.mass).toMatchObject({ type: 'number', maximum: 1_000_000 })
  expect(part!.properties.material).toMatchObject({ enum: [...MADE_OF] })
})

test('a mass by set, from the file of a piece, and in the count', async () => {
  const text = (meta: string) => `export const meta = ${meta}
export default () => ({ name: 'Press', parts: [part('body', { shape: 'box', size: [0.4, 0.4, 0.45], surface: '#333333' })] })`
  const files = { 'press.prop.ts': text('{ mass: 80 }') }
  const like = { type: 'custom', from: 'press.prop.ts', rotation: 0, floor: 'ground' }
  const { house } = applyOps(shellHouse('Shop', { size: [6, 4] }), [
    { op: 'add', to: 'objects', item: { ...like, id: 'a', position: [1, 2] } },
    { op: 'add', to: 'objects', item: { ...like, id: 'own', position: [3, 2], mass: 90.5 } },
    { op: 'add', to: 'objects', item: { id: 'chair', type: 'chair', position: [4, 2] } },
    { op: 'add', to: 'objects', item: { id: 'tree', type: 'tree', position: [20, 2] } },
  ])
  expect(validateHouse(house)).toEqual([])
  const masses = (one: House) => one.objects.map((object) => massOf(object)?.kg)
  // What the file says is only known once it was read.
  expect(masses(house)).toEqual([undefined, 90.5, 6, undefined])
  expect(quantities(house).mass).toEqual({ kg: 96.5, guess: 6, missing: ['a', 'tree'] })
  const { house: whole, of } = await fillProps(house, files)
  expect(masses(whole)).toEqual([80, 90.5, 6, undefined])
  const { pieces, mass } = quantities(whole)
  expect(pieces.map((piece) => piece.mass)).toEqual([{ kg: 170.5, by: 'stated' }, { kg: 6, by: 'guess' }, undefined])
  expect(mass).toEqual({ kg: 176.5, guess: 6, missing: ['tree'] })

  // A piece that no longer names its file keeps it, also in the houses of a scenery.
  expect(withParts(house.objects[0]!, of)[0]!.mass).toBe(80)
  expect(withParts(house.objects[1]!, of)[0]!.mass).toBe(90.5)
  expect(masses((await freezeHouse(house, files)).house)).toEqual(masses(whole))
  // A copy has it; another type and another file have another one.
  const own = house.objects[1]!
  expect(pieceOf(own).mass).toBe(90.5)
  const set = (fields: object) => applyOps(house, [{ op: 'set', id: 'own', ...fields }]).house.objects[1]!
  expect(set({ rotation: 90 }).mass).toBe(90.5)
  for (const fields of [{ type: 'sofa' }, { from: 'other.prop.ts' }, { mass: null }])
    expect(set(fields)).not.toHaveProperty('mass')

  const { mass: said, problems } = await checkProp(text(`{\n  mass: '80 kg' }`))
  expect([said, problems.map(({ severity, line }) => [severity, line])]).toEqual([undefined, [['warning', 2]]])
})

test('the same thing written another way weighs the same', () => {
  const metal = { shape: 'box', surface: 'metal' } as const
  const cornice: Part = {
    shape: 'tube', closed: true, bend: 0, thick: [0.6, 0.6], profile: [[0, 0], [1, 0], [0, 1]], surface: 'water',
    path: [[0, 0, 0.3], [1, 0, 0.3], [1, 1, 0.3], [0, 1, 0.3]],
  } // prettier-ignore
  // prettier-ignore
  const things: [string, Parameters<typeof massOf>[0], object][] = [
    // A cube of 1 m: boards of 2.5 cm on 6 m², 650 kg/m³
    ['a cube', custom({ ...box, size: [1, 1, 1] }), { kg: 97.5, by: 'guess' }],
    ['a board made as high', { ...custom({ ...box, size: [1, 1, 0.02] }), size: [1, 1, 1] }, { kg: 97.5, by: 'guess' }],
    // 2 x (0.16 + 0.08 + 0.02) m² of 1.5 mm of steel; turned, it is longer to the back
    ['a turned box', custom({ ...metal, size: [0.8, 0.2, 0.1], rotate: 90 }), { kg: 6.12, by: 'guess' }],
    ['made as long', { ...custom({ ...metal, size: [0.4, 0.2, 0.1], rotate: 90 }), size: [0.2, 0.8, 0.1] }, { kg: 6.12, by: 'guess' }],
    // 2 mm x 20 x 20 cm: its two large sides are the ends of the strip
    ['a plate', custom({ ...metal, size: [0.002, 0.2, 0.2] }), { kg: 0.63, by: 'parts' }],
    ['a short strip', custom({ shape: 'tube', path: [[0, 0, 0], [0.002, 0, 0]], thick: [0.2, 0.2], surface: 'metal' }), { kg: 0.63, by: 'parts' }],
    // 0.18 m² whose middle is 0.1 outside of a square of 1 m: it goes 4.8 m. Lower on its long outer side:
    // 0.3 - 0.018 x 4 / 0.864
    ['a cornice', custom(cornice), { kg: 864, center: [0.5, 0.5, 0.217] }],
    // A chair of 6 kg, 6.5 kg of wood, and a fifth of that wood's volume in a color: 1.3 kg
    ['a chair and two boards', custom({ shape: 'piece', piece: 'chair' }, { ...box, size: [1, 1, 0.01], at: [1, 0, 0] }, { shape: 'box', size: [0.2, 1, 0.01], at: [2, 0, 0], surface: 'red' }), { kg: 13.8, center: [0.659, 0, 0.198] }],
    // 20 kg for both motors, whatever their size
    ['two motors on a board', custom(box, { shape: 'box', size: [0.1, 0.1, 0.1], at: [0.1, 0, 0.02], mirror: 'x', surface: 'red', mass: 20 }), { kg: 22.6, by: 'parts' }],
    ['a chip', custom({ ...box, size: [0.02, 0.02, 0.0077] }), { kg: 0.002 }],
  ]
  for (const [name, thing, is] of things) expect([name, massOf(thing)]).toEqual([name, expect.objectContaining(is)])

  const house = shellHouse('Chips', { size: [6, 4] })
  const chip = custom({ ...box, size: [0.02, 0.02, 0.0077] })
  house.objects = Array.from({ length: 100 }, (_, i) => ({ id: `chip-${i}`, position: [1, 1], rotation: 0, ...chip }))
  expect(quantities(house).mass).toEqual({ kg: 0.2, guess: 0, missing: [] })
})

test('a stated mass goes where its thing goes, and no further', async () => {
  const at = { position: [1, 1], rotation: 0, floor: 'ground' } satisfies Partial<HouseObject>
  const product = { brand: 'Acme' }
  const house = shellHouse('Shop', { size: [6, 4] })
  // Changed by hand in a house of a scenery: another type is another thing, as with `applyOps`.
  house.objects = [{ id: 'car', type: 'car', mass: 1500, product, size: [1.8, 4, 1.5], ...at }]
  const after = (...all: Changes[string][]) =>
    all.reduce((one, change) => changedHouse(one, { car: change }, () => undefined).house, house).objects[0]!
  expect(after({ type: 'chair' })).toEqual({ id: 'car', type: 'chair', ...at })
  expect(after({ type: 'chair', mass: 5 }).mass).toBe(5)
  expect(after({ rotation: 90 })).toMatchObject({ mass: 1500, product })
  expect(keptBelow({ mass: 1500, product, rotation: 90 }, { type: 'chair' })).toEqual({ rotation: 90 })
  expect(keptBelow({ mass: 1500 }, { rotation: 90 })).toEqual({ mass: 1500 })

  // On another piece: 1 m² of boards of 1 cm and what the file of the press says, however little its parts tell.
  const press = `export const meta = { mass: 80, product: { brand: 'Acme' } }
export default () => ({ as: 'stove', parts: [part('body', { shape: 'box', size: [0.2, 0.2, 0.2], surface: '#333', mirror: 'x', at: [0.1, 0, 0] })] })`
  const board = `export default () => ({ parts: [part('board', { shape: 'box', size: [1, 1, 0.01], surface: 'wood' }), put('press', { from: 'press.prop.ts', at: [0.2, 0, 0.01], turn: 30 })] })`
  const files = { 'press.prop.ts': press, 'board.prop.ts': board }
  house.objects = ['board', 'press'].map((id) => ({ id, type: 'custom', from: `${id}.prop.ts`, ...at }))
  const { house: whole } = await fillProps(house, files)
  const { house: frozen } = await freezeHouse(house, files)
  expect(validateHouse(frozen)).toEqual([])
  for (const { objects } of [whole, frozen]) expect(massOf(objects[0]!)).toMatchObject({ kg: 86.5, by: 'parts' })

  // A copy of a thing that names a file goes on following it.
  const [, filled] = whole.objects
  expect(filled).toMatchObject({ mass: 80, product, as: 'stove' })
  expect(pieceOf(filled!)).toEqual({ type: 'custom', from: 'press.prop.ts' })
  expect(pieceOf({ ...filled!, mass: 90 }).mass).toBe(90)

  // Made into a file: what it says is in that, or beside it where the file says something else.
  const thing = { ...custom(box), name: 'Lid', mass: 25, product }
  const { text } = (await propText(thing)) as { text: string }
  const made = await checkProp(text)
  expect([made.problems, made.mass, made.product]).toEqual([[], 25, product])
  const [, copy] = frozen.objects
  expect(await propText(copy!)).toEqual({ text: press, options: {}, seed: 'press' })
  expect(await propText({ ...copy!, mass: 90 })).toMatchObject({ text: press, mass: 90 })
})

test('whoever changes the answer changes nothing', () => {
  const chair: HouseObject = { id: 'chair', position: [1, 1], rotation: 0, ...custom(box) }
  massOf(chair)!.center![2] = 9
  expect(massOf(chair)!.center).toEqual([0, 0, 0.01])
})

test('the pieces that come along weigh what such things do', async () => {
  // prettier-ignore
  const usual: Record<string, [number, number]> = {
    chair: [4, 12], armchair: [18, 40], stool: [3, 8], table: [30, 70], dresser: [40, 80], shelf: [100, 180], wardrobe: [90, 190],
    sofa: [50, 100], bed: [90, 160], rug: [8, 20], fridge: [55, 90], toilet: [20, 45], bathtub: [30, 70], barrel: [40, 75], car: [900, 1800],
  }
  const house = shellHouse('Store', { size: [20, 20] })
  house.objects = Object.keys(usual).map((from) => ({ id: from, type: 'custom', from, position: [1, 1], rotation: 0 }))
  const { house: whole } = await fillProps(house, {})
  for (const { id, ...piece } of whole.objects) {
    const [least, most] = usual[id]!
    const { kg = 0 } = massOf(piece) ?? {}
    expect([id, kg, kg >= least && kg <= most]).toEqual([id, kg, true])
  }
})

test('changedHouse clones the house once across many changes and rolls back rejected ones', () => {
  const house = shellHouse('Room', { size: [6, 4] })
  house.objects = Array.from({ length: 8 }, (_, i) => ({
    id: `c-${i}`,
    type: 'chair',
    floor: 'ground',
    position: [1 + i * 0.5, 1],
    rotation: 0,
  }))
  const changes: Changes = {
    'c-0': { surface: 'oak' },
    'c-1': 'none',
    'c-2': { position: [99, 99] },
    'c-3': { name: 'Third' },
    'c-4': { rotation: 90 },
    missing: { surface: 'red' },
  }
  const clone = globalThis.structuredClone
  let houseClones = 0
  globalThis.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
    if (value && typeof value === 'object' && 'floors' in value) houseClones++
    return clone(value, options)
  }) as typeof structuredClone
  let result: ReturnType<typeof changedHouse>
  try {
    expect(changedHouse(house, {}, () => undefined).house).toBe(house)
    expect(houseClones).toBe(0)
    result = changedHouse(house, changes, (next) =>
      next.objects.some((o) => o.position[0] > 50) ? 'out of bounds' : undefined,
    )
  } finally {
    globalThis.structuredClone = clone
  }
  expect(houseClones).toBe(1)
  expect(result.house.objects.map((o) => o.id)).toEqual(['c-0', 'c-2', 'c-3', 'c-4', 'c-5', 'c-6', 'c-7'])
  expect(result.house.objects.find((o) => o.id === 'c-0')!.surface).toBe('oak')
  expect(result.house.objects.find((o) => o.id === 'c-2')!.position).toEqual([2, 1])
  expect(result.faults.map(({ severity, change }) => [severity, change])).toEqual([
    ['error', ['c-2']],
    ['warning', ['missing']],
  ])
  // Original house is untouched.
  expect(house.objects).toHaveLength(8)
  expect(house.objects[0]!.surface).toBeUndefined()
})
