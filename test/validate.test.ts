/* eslint-disable @typescript-eslint/no-explicit-any -- the houses here are broken on purpose */
import { expect, test } from 'bun:test'
import example from './house.json'
import { checkHouse } from '../src/house/check'
import { problemsIn } from '../src/house/problem'
import type { House } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { surfaceWarnings, validateHouse } from '../src/house/validate'

const house = () => structuredClone(example) as unknown as House
/** The messages after a change to the example. */
const after = (change: (h: any) => void) => {
  const h = house()
  change(h)
  return validateHouse(h)
}

test('the example house is valid', () => {
  expect(validateHouse(example)).toEqual([])
})

test('things that are no house', () => {
  for (const value of [null, 3, 'house', [], undefined]) expect(validateHouse(value)).toHaveLength(1)
  expect(validateHouse({}).length).toBeGreaterThan(5)
})

test('wrong types and values say what is allowed', () => {
  expect(after((h) => (h.scene.season = 'spring'))).toEqual([
    'scene: season must be one of "summer", "autumn", "winter", got "spring"',
  ])
  const [door] = after((h) => (h.floors[0].walls[0].openings[1].width = '1.2'))
  expect(door).toContain('opening "front-door": width must be a number from 0.2 to 12 (metres), got "1.2"')
  expect(after((h) => (h.objects[0].position = [1]))[0]).toContain('position must be [east, north]')
  expect(after((h) => delete h.objects[0].position)[0]).toContain('got nothing')
  expect(after((h) => (h.objects[0].position = [NaN, 1]))).toHaveLength(1)
  expect(after((h) => (h.roofs[0].rect = [5, 0, 1, 3]))[0]).toContain('west < east')
  expect(after((h) => (h.objects[0] = null))[0]).toContain('must be an object')
})

test('unknown fields are named', () => {
  expect(after((h) => (h.objects[0].color = 'red'))[0]).toBe(
    'object "sofa": unknown field "color", did you mean "surface"?',
  )
  expect(after((h) => (h.objects[0].rotaton = 3))[0]).toContain('did you mean "rotation"')
})

test('ids are unique and not reserved', () => {
  expect(after((h) => (h.objects[1].id = 'front-door'))[0]).toContain('already in use (opening)')
  expect(after((h) => (h.objects[1].id = 'outside'))[0]).toContain('reserved')
  expect(after((h) => (h.objects[1].id = 'my sofa'))[0]).toContain('id must be')
})

test('openings fit into their wall', () => {
  expect(after((h) => (h.floors[0].walls[0].openings[0].at = 0.5))[0]).toContain('at must be from 0.9 to 9.1, got 0.5')
  expect(after((h) => (h.floors[0].walls[0].openings[0].at = 5.5))[0]).toContain('overlaps "front-door"')
  expect(after((h) => (h.floors[0].walls[0].openings[0].sill = 2))[0]).toContain('the wall is 2.6 m high')
  expect(
    after((h) => (h.floors[0].walls[6].openings = [{ ...h.floors[0].walls[0].openings[0], id: 'w', width: 4 }]))[0],
  ).toContain('only 3 m long')
})

test('rooms run counter-clockwise', () => {
  expect(after((h) => h.floors[0].rooms[0].outline.reverse())[0]).toContain('counter-clockwise')
  expect(after((h) => h.floors[0].rooms[0].outline.splice(2))[0]).toContain('at least 3 points')
})

test('objects have a known type and floor', () => {
  expect(after((h) => (h.objects[0].type = 'soffa'))[0]).toContain('did you mean "sofa"')
  expect(after((h) => (h.objects[0].type = 'toString'))[0]).toContain('no type')
  expect(after((h) => (h.objects[0].type = 'custom'))[0]).toContain('needs parts')
  expect(after((h) => (h.objects[0].floor = 'attic'))[0]).toContain('"ground", "upper"')
})

test('surfaces', () => {
  const problems = (surface: unknown) => after((h) => (h.objects[0].surface = surface))
  for (const ok of ['#a33', '#aa3333', 'tomato', 'brick', 'brick:#c8a27a', 'my-photo_2', 'rgb(1, 2, 3)', 'brick:red']) {
    expect(problems(ok)).toEqual([])
  }
  for (const bad of ['', '#ggg', '#12345', 'brick:', 'a:b:c', 7, 'brick:#zz', '#fff:#000']) {
    expect(problems(bad)).toHaveLength(1)
  }
})

test('at most a dozen messages', () => {
  const problems = after((h) => h.objects.forEach((o: any) => (o.type = 7)))
  expect(problems).toHaveLength(12)
  expect(problems.at(-1)).toMatch(/^\.\.\. and \d+ more problems$/)
})

test('unknown materials are a warning', () => {
  const h = house()
  const known = 'grass paving gravel planks plaster parquet tiles concrete rooftiles brick'.split(' ')
  expect(surfaceWarnings(h, known)).toEqual([])
  h.objects[0]!.surface = 'velvett'
  h.objects[1]!.surface = 'tomato'
  h.floors[0]!.rooms[0]!.floor = 'parket'
  expect(surfaceWarnings(h, known)).toHaveLength(2)
  expect(surfaceWarnings(h, known, ['living'])[0]).toContain('no material or color "parket"; try parquet')
  h.materials.velvett = { image: 'x.jpg', size: [1, 1] }
  expect(surfaceWarnings(h, known, ['sofa'])).toEqual([])
})

test('a color in a notation that is not drawn is a warning, not an error', () => {
  const warnings = (surface: string) => {
    const h = house()
    h.objects[0]!.surface = surface
    expect(validateHouse(h)).toEqual([])
    return surfaceWarnings(h, ['brick', 'grass'], ['sofa'])
  }
  for (const fine of ['#f00', 'hsl(0deg 100% 50%)', 'rgb(1.5 2 3 / 50%)', 'brick:rgb(1, 2, 3)'])
    expect(warnings(fine)).toEqual([])
  for (const color of ['oklch(0.63 0.26 29)', 'hwb(0 0% 0%)', 'color(srgb 1 0 0)', 'rgb(a, b, c)']) {
    const text = `sofa: "${color}" is no color that can be drawn; write it as "#rrggbb"`
    expect([warnings(color), warnings(`brick:${color}`)]).toEqual([[text], [text]])
  }
})

test('also that of the building, of the accent of a part and of a color with a tint', () => {
  const h = house()
  const warnings = () => checkHouse(h).filter(({ message }) => /material|color/.test(message))
  h.building = { storey: 0, storeys: 3, surface: 'plastr' }
  h.objects[0] = {
    ...h.objects[0]!,
    type: 'custom',
    parts: [{ shape: 'piece', piece: 'chair', accent: 'velvett' }],
  }
  h.objects[1]!.surface = 'tomato:#ff0000'
  expect(warnings()).toMatchObject([
    {
      message: expect.stringContaining('building: there is no material or color "plastr"'),
      id: 'building',
      path: ['building', 'surface'],
    },
    { message: expect.stringContaining('try velvet'), path: ['objects', 0, 'parts', 0, 'accent'] },
    { message: expect.stringContaining('"tomato" is a color'), path: ['objects', 1, 'surface'] },
  ])
  expect(warnings()[2]!.message).toEndWith('write "#ff0000"')
  for (const tint of ['notacolor', 'oklch(0.63 0.26 29)']) {
    h.objects[1]!.surface = `tomato:${tint}`
    expect(warnings()).toHaveLength(3)
    expect(warnings()[2]!.message).toEndWith('write one color, such as "#rrggbb"')
  }
  h.objects[1]!.surface = 'tomato:#ff0000'
  h.building.surface = 'plaster:tomato'
  h.objects[0]!.parts![0]!.accent = 'multi'
  h.materials.tomato = { image: 'x.jpg', size: [1, 1] }
  expect(warnings()).toEqual([])
})

test('a value too deep for any store is refused, one that is held is not', () => {
  const nested = (depth: number) => JSON.parse('['.repeat(depth) + ']'.repeat(depth))
  const made = (values: unknown) => {
    const h = house()
    const parts = [{ shape: 'box', size: [1, 1, 1], surface: 'red' }]
    Object.assign(h.objects[0]!, { type: 'custom', parts, recipe: { steps: [], controls: [], values } })
    return h
  }
  const held = made({ a: nested(400) })
  expect(validateHouse(held)).toEqual([])
  expect(new HouseStore({ original: held }).house).toEqual(held)
  const circle: Record<string, unknown> = {}
  circle.all = Array.from({ length: 20 }, () => circle)
  for (const values of [{ a: nested(8000) }, { a: nested(8000), b: nested(8000) }, circle]) {
    expect(validateHouse(made(values))).toEqual([
      expect.stringContaining('recipe must be at most 500 lists in each other'),
    ])
    expect(checkHouse(made(values))).toMatchObject([{ severity: 'error', path: ['objects', 0, 'recipe'] }])
  }
})

test('whatever it is given, it answers and never throws', () => {
  const circle: Record<string, unknown> = {}
  circle.self = circle
  for (const odd of [() => 'x', Symbol('x'), 1n, circle, new Date(NaN), NaN]) {
    expect(validateHouse(odd).length).toBeGreaterThan(0)
    expect(validateHouse({ ...house(), name: odd }).join()).toContain('name must be')
    expect(validateHouse({ ...house(), materials: { x: odd } }).length).toBeGreaterThan(0)
  }
  const broken = { image: 'data:image/svg+xml;charset=utf-8,%E0%A4%A', size: [1, 1] }
  expect(validateHouse({ ...house(), materials: { broken } })).toHaveLength(1)
})

test('an arch or round corners where they do not go say what does', () => {
  const opening = (more: object) =>
    after((h) => {
      const { walls } = h.floors[0]
      walls[0].openings = [{ id: 'one', type: 'window', at: 2, width: 1.2, height: 1.4, sill: 0.8, ...more }]
    }).filter((text) => text.includes('one'))
  expect(opening({ arch: 0.6, shutters: '#4f7a5a' })).toEqual([])
  expect(opening({ round: 0.6, height: 1.2 })).toEqual([])
  expect(opening({ arch: 0.6, round: 0.2 }).join()).toContain('not both')
  expect(opening({ arch: 1.5 }).join()).toContain('its arch is 1.5 m high, the whole opening only 1.4')
  expect(opening({ round: 0.7 }).join()).toContain('at most 0.6 with 1.2 x 1.4 m')
  expect(opening({ round: 0.2, shutters: '#4f7a5a' }).join()).toContain('an arch may have them')
  expect(opening({ type: 'garage', sill: 0, arch: 0.2 }).join()).toContain('is a garage door')
  expect(opening({ type: 'glassdoor', sill: 0, width: 2, arch: 0.2 }).join()).toContain('panes: 1 swings')
  expect(opening({ type: 'glassdoor', sill: 0, width: 1.2, panes: 1, arch: 0.2 })).toEqual([])
})

test('round windows may be nearer to each other than their boxes', () => {
  const two = (at: number, sill: number, more: object = { round: 0.5 }) =>
    after((h) => {
      const one = { type: 'window', width: 1, height: 1, sill: 0.2 }
      h.floors[0].walls[0].openings = [
        { ...one, ...more, id: 'one', at: 2 },
        { ...one, ...more, id: 'two', at, sill },
      ]
    }).filter((text) => text.includes('overlaps'))
  expect(two(2.75, 0.95)).toEqual([])
  expect(two(2.75, 0.95, {})).toHaveLength(1)
  expect(two(2.6, 0.8)).toHaveLength(1)
  expect(two(2, 0.2)).toHaveLength(1)
})

test('fields that every object has by itself are unknown ones, too', () => {
  const strange = JSON.parse(`{"toString": "bad", "constructor": 1, ${JSON.stringify(house()).slice(1)}`)
  expect(validateHouse(strange).filter((text) => text.includes('unknown field'))).toHaveLength(2)
})

test('what a file would hold as null is refused before it is in one', () => {
  const custom = (more: object) =>
    after((h) => {
      h.objects[0] = { id: 'x', type: 'custom', position: [3, 3], rotation: 0, floor: 'ground', ...more }
    })
  const parts = [{ shape: 'box', size: [1, 1, 1], surface: 'wood' }]
  const recipe = (high: number) => ({ steps: [], controls: [], values: {}, file: { seed: 1, high } })
  expect(custom({ from: 'chair', options: { width: 0.9, wood: 'oak', arms: true } })).toEqual([])
  expect(custom({ parts, recipe: recipe(2.5) })).toEqual([])
  for (const wrong of [NaN, Infinity]) {
    expect(custom({ from: 'chair', options: { width: wrong } })[0]).toContain('options must be numbers, texts')
    expect(after((h) => (h.floors[0].rooms[0].options = { size: wrong }))[0]).toContain('options must be numbers')
    expect(custom({ parts, recipe: recipe(wrong) })[0]).toContain('recipe must be')
    const h = house()
    const [width, values] = [{ name: 'width', kind: 'number' as const, value: wrong }, { width: wrong }]
    h.objects[0] = {
      ...h.objects[0]!,
      type: 'custom',
      parts,
      recipe: { steps: [], controls: [width], values },
    } as never
    expect(checkHouse(h, { placement: false }).filter(({ message }) => message.includes('recipe'))).toHaveLength(2)
  }
})

test('an option called id is no id of a thing', () => {
  const h = house()
  const values = { id: 'other', width: Infinity }
  const parts = [{ shape: 'box' as const, size: [1, 1, 1] as [number, number, number], surface: 'wood' }]
  h.objects = [
    { ...h.objects[0]!, id: 'made', type: 'custom', parts, recipe: { steps: [], controls: [], values } },
    { ...h.objects[0]!, id: 'other', type: 'custom', from: 'chair.prop.ts', options: { id: 'made', legs: 4 } },
  ]
  const faults = [{ message: 'legs', item: h.objects[1]!.options, key: 'legs' }]
  expect(problemsIn(h, faults, 'error')[0]!.id).toBe('other')
  const [warning] = checkHouse(h, { placement: false }).filter(({ message }) => message.includes('recipe is damaged'))
  expect(warning).toMatchObject({ id: 'made', path: ['objects', 0, 'recipe', 'values', 'width'] })
})
