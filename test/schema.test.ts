/* eslint-disable @typescript-eslint/no-explicit-any -- the houses here are broken on purpose */
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { CUTS_GUIDE, PARTS_GUIDE, SHAPES_GUIDE } from '../src/agent/parts'
import { JOINTS_GUIDE } from '../src/agent/joints'
import { exampleHouse } from '../src/example'
import { FORMAT } from '../src/house/format'
import { houseSchema } from '../src/house/json-schema'
import { SHAPES } from '../src/house/shapes'
import { fieldFaults, NEEDED, validateHouse, validateObject } from '../src/house/validate'
import { SPECIES } from '../src/scenery/species'
import { fieldsIn, formatFile, formatText, partsFile, shapesIn } from './format'
import { testHouse } from './house'

const schema: any = houseSchema()

/** As much of JSON Schema as ours has. */
function fits(value: any, rule: any): boolean {
  if (rule.$ref) return fits(value, schema.$defs[rule.$ref.replace('#/$defs/', '')])
  const isList = Array.isArray(value)
  const types: Record<string, boolean> = {
    object: typeof value === 'object' && value !== null && !isList,
    array: isList,
    integer: Number.isInteger(value),
  }
  if (rule.type && !(types[rule.type] ?? typeof value === rule.type)) return false
  if (rule.enum && !rule.enum.includes(value)) return false
  if (rule.anyOf && !rule.anyOf.some((one: any) => fits(value, one))) return false
  if (rule.not && fits(value, rule.not)) return false
  if (typeof value === 'number' && (value < (rule.minimum ?? value) || value > (rule.maximum ?? value))) return false
  if (typeof value === 'string' && rule.pattern && !new RegExp(rule.pattern, 'u').test(value)) return false
  if (typeof value === 'string' && value.length > (rule.maxLength ?? Infinity)) return false
  if (isList) {
    if (value.length < (rule.minItems ?? 0) || value.length > (rule.maxItems ?? Infinity)) return false
    return !rule.items || value.every((one) => fits(one, rule.items))
  }
  if (!types.object) return true
  if (rule.required?.some((key: string) => value[key] === undefined)) return false
  return Object.entries(value).every(([key, one]) => {
    const own = rule.properties?.[key] ?? rule.additionalProperties
    return own === undefined || (own !== false && fits(one, own))
  })
}

test('the text of the format is that of its types', () => {
  const read = (path: string) => readFileSync(`${import.meta.dir}/../src/house/${path}`, 'utf8')
  // Else: bun scripts/format.ts
  expect(read('format.ts')).toBe(formatFile(read('schema.ts')))
  expect(FORMAT).toBe(formatText(read('schema.ts')))
  expect(FORMAT).not.toContain('import type')
  for (const species of SPECIES) expect(FORMAT).toContain(`'${species}'`)
})

test('docs/parts.md has all shapes and fields, from the types and the guides', () => {
  const read = (path: string) => readFileSync(`${import.meta.dir}/../${path}`, 'utf8')
  const schemaText = read('src/house/schema.ts')
  // Else: bun scripts/format.ts
  const guides = { 'Each shape in short': PARTS_GUIDE, 'Unusual shapes': SHAPES_GUIDE, 'Cut out, set back, open': CUTS_GUIDE } // prettier-ignore
  expect(read('docs/parts.md')).toBe(partsFile(schemaText, NEEDED, guides))
  // What is checked, what the types say and what agents are told are the same fields.
  const fields = fieldsIn(schemaText, 'Part')
  expect(fields.map(({ name }) => name).toSorted()).toEqual(Object.keys(SHAPES.part).toSorted())
  expect(fields.filter(({ about }) => !about)).toEqual([])
  const told = [PARTS_GUIDE, SHAPES_GUIDE, CUTS_GUIDE, JOINTS_GUIDE].join('\n')
  const untold = fields.filter(({ name }) => !new RegExp(`\`${name}\\b|\\b${name}: `).test(told))
  expect(untold).toEqual([])
  const shapes = shapesIn(schemaText)
  expect(shapes.map(({ shape }) => shape).toSorted()).toEqual(Object.keys(NEEDED).toSorted())
  for (const { shape, about, own } of shapes) {
    expect(about, shape).toBeTruthy()
    const must = NEEDED[shape as keyof typeof NEEDED].filter((name) => name !== 'size' && name !== 'surface')
    expect(own, shape).toEqual(expect.arrayContaining(must))
  }
})

test('the parts the guides show are fine', () => {
  const parts = [...`${PARTS_GUIDE}\n${SHAPES_GUIDE}`.matchAll(/\{shape: (?:[^{}]|\{[^{}]*\})*\}/g)].map(([text]) => (0, eval)(`(${text})`)) // prettier-ignore
  expect(parts.length).toBe(5)
  for (const part of parts) expect(validateObject({ type: 'custom', parts: [{ surface: 'red', thick: 0.1, ...part }] })).toEqual([]) // prettier-ignore
})

test('every field has a place in it, and most of them say what they mean', () => {
  expect(Object.keys(schema.$defs).toSorted()).toEqual(
    Object.keys(SHAPES)
      .filter((kind) => kind !== 'house')
      .toSorted(),
  )
  expect(schema.properties.floors).toEqual({
    type: 'array',
    items: { $ref: '#/$defs/floor' },
    description: 'From the bottom up.',
  })
  expect(schema.$defs.opening.required).toEqual(['id', 'type', 'at', 'width', 'height', 'sill'])
  expect(schema.$defs.opening.properties.at.description).toContain("from the wall's `from`")
  expect(schema.$defs.object.properties.lift.description).toContain('Lower edge above the floor')
  expect(schema.$defs.object.properties.type.enum).toContain('sofa')
  expect(schema.$defs.wall.properties.from.description).toContain('[east, north]')
  // Plain data
  expect(JSON.parse(JSON.stringify(schema))).toEqual(schema)
})

test('it takes the houses there are', () => {
  for (const house of [testHouse('en'), exampleHouse()]) expect(fits(house, schema)).toBe(true)
})

test('a wrong value is wrong for both, and what the schema refuses the check does, too', () => {
  const house: any = testHouse('en')
  // One of everything
  house.objects = house.objects.slice(0, 1)
  house.floors = [house.floors[0]]
  for (const [thing, lists] of [
    [house, ['roofs']],
    [house.scene, ['zones']],
    [house.floors[0], ['walls', 'rooms']],
  ])
    for (const list of lists) thing[list] = thing[list].slice(0, 1)
  Object.assign(house.scene, { sun: { month: 6, hour: 12 } })
  house.building = { storey: 0, storeys: 3, surface: 'brick' }
  house.materials = { photo: { image: 'a.jpg', size: [1, 1], roughness: 1 } }
  house.circuits = [{ id: 'fuse-1', name: 'Kitchen', fuse: 16, wire: 1.5 }]
  house.lines = [
    {
      id: 'cable',
      type: 'power',
      floor: 'ground',
      path: [
        [1, 1, 0],
        [2, 1, 0],
      ],
      state: 'guessed',
    },
  ]
  house.underlays = [{ id: 'plan', surface: 'photo', position: [0, 0] }]
  const parts = [
    {
      shape: 'tube',
      path: [
        [0, 0, 0],
        [0, 0, 1],
      ],
      thick: [0.1, 0.2],
      surface: 'wood',
      rotate: 3,
    },
    {
      shape: 'body',
      sections: [
        [0, 1, 1],
        [1, 1, 1, 0, 0],
      ],
      surface: 'wood',
    },
    {
      shape: 'box',
      size: [1, 1, 1],
      surface: 'wood',
      cut: [
        { shape: 'box', size: [0.5, 0.5, 0.5], at: [0, 0, 0.7] },
        {
          shape: 'outline',
          flat: true,
          smooth: false,
          thick: 0.2,
          rotate: 3,
          outline: [
            [0, 0],
            [0.2, 0],
            [0, 0.2],
          ],
        },
      ],
    },
  ]
  house.objects.push({ id: 'made', type: 'custom', floor: 'ground', position: [2, 2], rotation: 0, parts })
  expect(validateHouse(house)).toEqual([])
  expect(fits(house, schema)).toBe(true)

  let tried = 0
  const spoil = (item: any, key: string | number) => {
    const before = item[key]
    for (const value of [null, undefined, true, -99_999, 0.123, 'x y!', [], {}, [[]], { x: 1 }]) {
      if (value !== undefined) item[key] = value
      else if (Array.isArray(item)) continue
      else delete item[key]
      const what = `${key}: ${JSON.stringify(value)}`
      const [problem] = fieldFaults(house)
      const taken = fits(house, schema)
      // The catalog is only looked at when all fields are right.
      if (!taken) expect(validateHouse(house).length, what).toBeGreaterThan(0)
      // For a schema a color is any text, and a rectangle any four numbers.
      else if (typeof value !== 'string' && !problem?.message.includes('west < east'))
        expect(problem, what).toBe(undefined)
      tried++
    }
    item[key] = before
  }
  const walk = (item: any) => {
    for (const key of Object.keys(item)) {
      spoil(item, Array.isArray(item) ? Number(key) : key)
      if (typeof item[key] === 'object') walk(item[key])
    }
  }
  walk(house)
  expect(tried).toBeGreaterThan(1000)
})
