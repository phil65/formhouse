import { describe, expect, test } from 'bun:test'
import {
  checkScenery,
  growScenery,
  type OptionsOf,
  type Scenery,
  SCENERY_SCHEMA,
  STYLES,
  styleLines,
  type StyleOption,
  styleOptions,
} from '../src/scenery/index.js'

/** A box that says in its name what it got. */
const style = (options: string, args = 'plot, dice, set') => `
${options}
export default function house(${args}) {
  const outline = [[1, 1], [9, 1], [9, 7], [1, 7]]
  return {
    version: 1, name: JSON.stringify(arguments[2] ?? 'nothing'), materials: {}, roofs: [], objects: [],
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [0, 0, plot.wide, plot.deep], zones: [] },
    floors: [{
      id: 'ground', name: 'Ground', height: 3,
      walls: outline.map((from, i) => ({ id: 'wall-' + i, from, to: outline[(i + 1) % 4], thickness: 0.3, exterior: true, openings: [] })),
      rooms: [{ id: 'room', name: 'Room', outline, floor: 'planks', walls: '#ffffff' }],
    }],
  }
}`
const OPTIONS = {
  floors: { type: 'integer', minimum: 1, maximum: 4, default: 2, description: 'Storeys of a house' },
  overhang: { type: 'number', minimum: 0, maximum: 1.2, multipleOf: 0.1, default: 0.3 },
  walls: { type: 'string', enum: ['brick', 'plaster'], default: 'brick', title: 'Walls' },
  door: { type: 'string', format: 'color', default: '#7a4a2a' },
  garden: { type: 'boolean', default: true },
} as const
const BOXES = style(`export const options = ${JSON.stringify(OPTIONS)} as const`)
const PLACE: Scenery = { style: 'boxes', ground: { size: 160 }, village: { houses: 3 }, trees: 0 }
const grow = (options?: Scenery['options'], text = BOXES) =>
  growScenery({ ...PLACE, ...(options && { options }) }, { styleOf: () => text })
const got = async (options?: Scenery['options'], text?: string) => {
  const { grown, problems, style: wrong } = await grow(options, text)
  expect({ problems, wrong }).toEqual({ problems: [], wrong: [] })
  return new Set(grown!.houses.map(({ house }) => JSON.parse(house.name)))
}
const usual: OptionsOf<typeof OPTIONS> = { floors: 2, overhang: 0.3, walls: 'brick', door: '#7a4a2a', garden: true }

describe('what a scenery sets', () => {
  test('reaches the style, and else its defaults', async () => {
    expect([...(await got())]).toContainEqual(usual)
    expect([...(await got({ floors: 3, garden: false, overhang: 0.7 }))][0]).toEqual({
      ...usual,
      floors: 3,
      garden: false,
      overhang: 0.7,
    })
    expect([...(await got({ door: '#AABBCC' }))][0]).toEqual({ ...usual, door: '#AABBCC' })
  })

  test('is nothing for a style without options', async () => {
    expect([...(await got(undefined, style('')))]).toEqual(['nothing'])
    expect([...(await got({}, style('', 'plot, dice, more = 1')))]).toEqual(['nothing'])
  })

  test.each([
    [{ floor: 3 }, 'options: the style "boxes" has no option "floor"; did you mean "floors"?'],
    [
      { jetty: 3 },
      'options: the style "boxes" has no option "jetty": leave it out. It has floors, overhang, walls, door, garden',
    ],
    [
      { floors: 7 },
      'options: the style "boxes" takes a whole number from 1 to 4 for floors, got 7; without it, it is 2',
    ],
    [
      { overhang: 0.25 },
      'options: the style "boxes" takes a number from 0 to 1.2 in steps of 0.1 for overhang, got 0.25; without it, it is 0.3',
    ],
    [
      { walls: 'red' },
      'options: the style "boxes" takes "brick" or "plaster" for walls, got "red"; without it, it is "brick"',
    ],
    [
      { door: 'red' },
      'options: the style "boxes" takes a color as #rrggbb, like #c8a27a for door, got "red"; without it, it is "#7a4a2a"',
    ],
    [{ garden: 'yes' }, 'options: the style "boxes" takes true or false for garden, got "yes"; without it, it is true'],
  ])('is told when it is wrong: %p', async (options, message) => {
    const { grown, problems } = await grow(options as Scenery['options'])
    expect(grown).toBeUndefined()
    const [key] = Object.keys(options)
    expect(problems).toEqual([{ message, severity: 'error', path: ['options', key!], field: key! }])
  })

  test("is each plot's own: what a house does to it, the next one never sees", async () => {
    const text = BOXES.replace('const outline', 'set.floors++; set.more = 1; const outline')
    const { grown } = await grow({ floors: 1 }, text)
    expect(grown!.houses.map(({ house }) => JSON.parse(house.name))).toEqual(
      Array(3).fill({ ...usual, floors: 2, more: 1 }),
    )
  })

  test('may have the name of what every object has', async () => {
    const text = style(
      "export const options = { constructor: { type: 'integer', minimum: 1, maximum: 3, default: 2 } }",
    )
    expect([...(await got(undefined, text))][0]).toEqual({ constructor: 2 })
  })

  test('has a step that is right for large and small numbers', async () => {
    const step = (type: string, maximum: number, multipleOf: number, value: number) =>
      grow(
        { n: value },
        style(`export const options = { n: ${JSON.stringify({ type, minimum: 0, maximum, multipleOf, default: 0 })} }`),
      )
    for (const [type, maximum, multipleOf, value] of [
      ['integer', 10_000_000, 2_000_000, 1],
      ['number', 10_000, 1000, 0.0005],
      ['number', 1, 0.1, 0.35],
    ] as const)
      expect((await step(type, maximum, multipleOf, value)).problems).toHaveLength(1)
    for (const [type, maximum, multipleOf, value] of [
      ['integer', 10_000_000, 2_000_000, 4_000_000],
      ['number', 1, 0.1, 0.1 + 0.2],
      ['number', 1_000_000, 0.01, 999_999.99],
    ] as const)
      expect((await step(type, maximum, multipleOf, value)).problems).toEqual([])
  })

  test('is told all at once, also with too many houses', async () => {
    const { problems } = await growScenery(
      { ...PLACE, village: { houses: 90 }, options: { flors: 1, walls: 3 } },
      { styleOf: () => BOXES },
    )
    expect(problems.map(({ path }) => path)).toEqual([
      ['options', 'flors'],
      ['options', 'walls'],
      ['village', 'houses'],
    ])
  })

  test('is told of a style without any', async () => {
    const { problems } = await grow({ floors: 1 }, style(''))
    expect(problems[0]!.message).toBe(
      'options: the style "boxes" has no option "floors": leave it out, it has none at all',
    )
  })

  test('is checked without growing anything: all of it for our own styles, its shape for others', () => {
    const said = (scenery: unknown) => checkScenery(scenery, { styles: ['boxes'] }).map(({ message }) => message)
    expect(said({ ...PLACE, options: { floors: 99 } })).toEqual([])
    expect(said({ ...PLACE, options: 3 })).toEqual(['options must be fields of its own, got 3'])
    expect(said({ ...PLACE, options: { floors: [1] } })).toEqual([
      'options: floors must be a number, a text, true or false, got [1]',
    ])
    expect(said({ ...PLACE, options: { floors: NaN } })).toHaveLength(1)
    const many = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`o${i}`, 1]))
    const unset = Object.fromEntries(Object.keys(many).map((key) => [key, undefined]))
    expect(said({ ...PLACE, options: { ...unset, floors: 1 } })).toEqual([])
    expect(said({ ...PLACE, options: many })).toEqual(['options can set 12 at most, no style has more; got 13'])
    // What is left from another style.
    expect(said({ ...PLACE, style: 'coast', options: { pitch: 50, walls: 'white', shutters: 'pink' } })).toEqual([
      'options: the style "coast" has no option "pitch": leave it out. It has walls, roofs, shutters, pergolas, tiles, wood',
      'options: the style "coast" takes "mixed", "blue", "green", "brown" or a color as #rrggbb for shutters, got "pink"; without it, it is "mixed"',
    ])
  })
})

describe('the options of a style', () => {
  test('are one schema, read from its text', async () => {
    expect(await styleOptions(BOXES)).toEqual({
      schema: { type: 'object', properties: OPTIONS as never, additionalProperties: false },
      problems: [],
    })
    expect((await styleOptions(style(''))).schema!.properties).toEqual({})
  })

  test('are there for those that come along, as copies', async () => {
    for (const name of STYLES) {
      const { schema, problems } = await styleOptions(name)
      expect(problems).toEqual([])
      const all = Object.values(schema!.properties)
      expect(all.length).toBeGreaterThan(1)
      expect(all.every(({ description }) => description)).toBe(true)
      all[0]!.description = 'mine'
      expect(Object.values((await styleOptions(name)).schema!.properties)[0]!.description).not.toBe('mine')
    }
  })

  test('take a color in capital letters, too', async () => {
    const { style: wrong, problems } = await growScenery({ ...PLACE, style: 'harbour', options: { frames: '#AABBCC' } })
    expect({ wrong, problems }).toEqual({ wrong: [], problems: [] })
  })

  test('are none for a name that nobody knows, and a broken text', async () => {
    const [unknown, broken] = [
      await styleOptions('coats.style.ts'),
      await styleOptions('export const options = {\n  a:'),
    ]
    expect(unknown.schema ?? broken.schema).toBeUndefined()
    expect(styleLines(unknown.problems)[0]).toContain('no style that comes along is called "coats.style.ts"')
    expect(styleLines(broken.problems)[0]).toStartWith("The style can't be used: line 2: ")
  })

  test.each([
    ['3', 'must be like {'],
    [
      "{ type: 'number', min: 1, maximum: 2, default: 1 }",
      'no field of a number is called "min"; did you mean "minimum"?',
    ],
    [
      "{ type: 'boolean', minimum: 1, default: true }",
      'no field of a boolean is called "minimum"; there are type, default',
    ],
    ["{ type: 'array', default: [] }", 'type must be "number", "integer", "string" or "boolean", got "array"'],
    ["{ type: 'number', minimum: 1, default: 1 }", 'needs a minimum and a larger maximum, each a number: a slider'],
    [
      "{ type: 'integer', minimum: 0.5, maximum: 2, default: 1 }",
      'needs a minimum and a larger maximum, each a whole number',
    ],
    ["{ type: 'number', minimum: 0, maximum: Infinity, default: 1 }", 'needs a minimum and a larger maximum'],
    [
      "{ type: 'number', minimum: 1, maximum: 2, multipleOf: 0, default: 1 }",
      'multipleOf must be a number above 0, got 0',
    ],
    [
      "{ type: 'number', minimum: 1, maximum: 4, multipleOf: 2, default: 2 }",
      'minimum and maximum must be multiples of 2',
    ],
    ["{ type: 'integer', minimum: 1, maximum: 4, default: 9 }", 'default must be a whole number from 1 to 4, got 9'],
    ["{ type: 'integer', minimum: 1, maximum: 4 }", 'default must be a whole number from 1 to 4, got nothing'],
    ["{ type: 'string', default: 'a' }", 'needs either an enum, the texts one can choose from'],
    ["{ type: 'string', enum: ['a', 'a'], default: 'a' }", 'enum must be 2 to 24 different texts'],
    ["{ type: 'string', format: 'date', default: 'a' }", `format can only be 'color', got "date"`],
    ["{ type: 'string', format: 'color', default: '#abc' }", 'default must be a color as #rrggbb'],
    ["{ type: 'string', enum: ['a'], default: 'a' }", 'enum must be 2 to 24 different texts'],
    [
      "{ type: 'string', enum: ['a', 'b'], format: 'color', default: 'a' }",
      'needs either an enum, the texts one can choose from',
    ],
    [
      "{ type: 'string', anyOf: [{ format: 'color' }, { enum: ['a'] }], default: 'a' }",
      'for texts and colors it needs',
    ],
    ["{ type: 'string', anyOf: [{ enum: [] }, { format: 'color' }], default: 'a' }", 'enum must be 1 to 24'],
    [
      "{ type: 'string', anyOf: [{ enum: ['a'] }, { format: 'color' }], default: 'b' }",
      'default must be "a" or a color as #rrggbb, got "b"',
    ],
    ["{ type: 'boolean', default: true, look: 'dark wood' }", 'look must be a name in the values of a look'],
    ["{ type: 'boolean', default: 1 }", 'default must be true or false, got 1'],
    ["{ type: 'boolean', default: true, title: 3 }", 'title must be a text'],
  ])('%s is wrong, with its line', async (option, message) => {
    const text = style(`export const options = {\n  fine: { type: 'boolean', default: true },\n  floors: ${option},\n}`)
    const { schema, problems } = await styleOptions(text)
    expect(schema).toBeUndefined()
    expect(problems).toEqual([
      { severity: 'error', message: expect.stringContaining(`option "floors": ${message}`), line: 4, plots: [] },
    ])
    // It is the style that can't be used, not the scenery.
    const { grown, style: wrong } = await grow(undefined, text)
    expect([grown, wrong]).toEqual([undefined, problems])
  })

  test.each([
    ['as const', ''],
    ['satisfies StyleOptions', ''],
    ['as const satisfies StyleOptions', ''],
    ['', ': StyleOptions'],
  ])('have the line of a wrong one also with types: %s%s', async (after, before) => {
    const text = style(`import type { StyleOptions } from 'formhouse/scenery'
export const options${before} = {
  fine: { type: 'boolean', default: true },
  'floors': { type: 'integer', minimum: 1, maximum: 4, default: 9 },
} ${after}`)
    expect((await styleOptions(text)).problems.map(({ line }) => line)).toEqual([5])
  })

  test('take a field that is undefined for one that is not there, and no list with gaps', async () => {
    const one = "{ type: 'string', enum: ['brick', 'plaster'], format: undefined, default: 'brick' }"
    const { schema, problems } = await styleOptions(style(`export const options = { walls: ${one} }`))
    expect({ schema: schema?.properties, problems }).toEqual({
      schema: { walls: { type: 'string', enum: ['brick', 'plaster'], default: 'brick' } },
      problems: [],
    })
    const gap = await styleOptions(
      style(`export const options = { walls: ${one.replace("['brick', ", "['brick', , ")} }`),
    )
    expect(gap.problems[0]?.message).toContain('enum must be 2 to 24 different texts')
  })

  test('are told as a whole when they are no list of options', async () => {
    const said = async (options: string) =>
      (await styleOptions(style(`\nexport const options = ${options}`))).problems.map(
        ({ message, line }) => `${line}: ${message}`,
      )
    expect(await said('[1]')).toEqual([expect.stringMatching(/^3: options must be like \{ floors: /)])
    expect(await said("{ type: 'object', properties: {} }")).toEqual([
      expect.stringMatching(/^3: options has only the options by their names, no type and properties around them/),
    ])
    const many = Array.from({ length: 13 }, (_, i) => `o${i}: 1`).join()
    expect(await said(`{ ${many} }`)).toEqual([expect.stringContaining('options has 13, but at most 12')])
    expect(await said("{ 'roof-color': { type: 'boolean', default: true }, b: 1 }")).toEqual([
      expect.stringContaining(`3: option "roof-color": an option's name must be a word like floors or roofColor`),
      expect.stringContaining('3: option "b": must be like'),
    ])
  })
})

describe('the common fields as a schema', () => {
  type Schema = { [key: string]: unknown; properties?: Record<string, Schema>; default?: unknown }
  const { properties } = SCENERY_SCHEMA as Schema
  const wrong = (more: object) => checkScenery({ style: 'fachwerk', village: { houses: 0 }, ...more })

  test('have a line each, and no field is missing', () => {
    const fields = Object.values(properties!).flatMap((one) => [one, ...Object.values(one.properties ?? {})])
    expect(fields.every(({ description }) => description)).toBe(true)
    const [first] = wrong({ none: 1 })
    expect(first!.message).toEndWith(`there are ${Object.keys(properties!).join(', ')}`)
  })

  test('have the ranges the checks have', () => {
    const { ground, village, ...top } = properties!
    let ranges = 0
    for (const [group, fields] of Object.entries({
      '': top,
      ground: ground!.properties!,
      village: village!.properties!,
    }))
      for (const [name, field] of Object.entries(fields)) {
        const errors = (value: unknown) => {
          const item = { ...(group === 'village' && { houses: 0 }), [name]: value }
          return wrong(group ? { [group]: item } : item).filter(({ path }) => path.at(-1) === name && path.length < 3)
        }
        if (field.default !== undefined) expect(errors(field.default)).toEqual([])
        if (typeof field.minimum !== 'number') continue
        ranges++
        expect(errors(field.minimum - 1)).toHaveLength(1)
        expect(errors(field.minimum)).toEqual([])
        if (typeof field.maximum !== 'number') continue
        expect(errors(field.maximum + 1)).toHaveLength(1)
        expect(errors(field.maximum).filter(({ message }) => message.includes('must be'))).toEqual([])
      }
    expect(ranges).toBe(5)
  })

  test('have the defaults that apply', async () => {
    const plain = { style: 'fachwerk', village: { houses: 3 } }
    const { seed, trees, version, ground } = properties!
    const { size, hills } = ground!.properties!
    const full = {
      ...plain,
      version: version!.default,
      seed: seed!.default,
      trees: trees!.default,
      ground: { size: size!.default, hills: hills!.default },
    }
    expect(await growScenery(full)).toEqual(await growScenery(plain))
  })
})

const endsOf = (option: StyleOption): (string | number | boolean)[] => {
  if (option.type === 'boolean') return [true, false]
  if (option.type !== 'string') return [option.minimum, option.maximum]
  if ('enum' in option) return [...option.enum]
  return [...('anyOf' in option ? option.anyOf[0].enum : []), '#000000', '#ffffff']
}

test.each([...STYLES])(
  '%s has a house for every plot at all ends of its options',
  async (name) => {
    const options = Object.entries((await styleOptions(name)).schema!.properties)
    const most = Math.max(...options.map(([, option]) => endsOf(option).length))
    // Each place has another value of every option.
    for (let i = 0; i < most; i++) {
      const set = Object.fromEntries(options.map(([key, one]) => [key, endsOf(one)[i % endsOf(one).length]!]))
      const scenery = { seed: i, style: name, options: set, ground: { size: 200 }, village: { houses: 14 }, trees: 0 }
      const { grown, problems, style: wrong } = await growScenery(scenery, { timeout: 60_000 })
      // Homes that can't be are refused at an option: a terraced house has no carport.
      const others = problems.filter(({ path }) => name !== 'suburb' || path[0] !== 'options')
      expect({ set, problems: others, wrong, houses: grown?.houses.length }).toEqual({
        set,
        problems: [],
        wrong: [],
        houses: 14,
      })
    }
  },
  60_000,
)
