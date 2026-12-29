/** The fields of a scenery and what may be in them: one table for the checks and for the JSON Schema. */
import { changesFault, lookFault } from '../house/look.js'
import { integer, isRecord, type JsonSchema, number, test, type Test } from '../house/shapes.js'
import { MOST_OPTIONS } from '../sandbox/options.js'
import { joined } from '../sandbox/words.js'
import { USUAL, type Wishes } from './schema.js'
import { GROUND_KINDS, isTint, kindFault } from './kinds.js'
import { GARDEN, outsideFault, WORDS } from './outside/words.js'
import { SHIPPED } from './styles/index.js'
import { DEEP, WIDE } from './style.js'
import { WATER_WORDS, waterFault, WATERS } from './water/words.js'
import { MOST_WAYS } from './ways.js'

export interface Field {
  must: Test
  /** One line for the schema. */
  text: string
  /** What applies when it is left out. */
  usual?: number
}
export interface Shape {
  fields: Record<string, Field>
  needed: readonly string[]
}

/** Metres a side. */
export const LARGEST_SIZE = 400
/** No place has as many plots. */
export const MOST_CHANGES = 200
/** Letters in the name of a way. */
export const LONGEST_NAME = 60

/** Styles that are always there. */
export const STYLES: readonly string[] = ['fachwerk', ...Object.keys(SHIPPED)]

function named(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? undefined : 'a name'
}
const seed = test({ type: 'integer', minimum: 0 }, (v) =>
  Number.isSafeInteger(v) && (v as number) >= 0 ? undefined : 'a whole number like 7; another one is another place',
)
const names = test(
  {
    type: 'array',
    items: { type: 'string', pattern: '\\S', maxLength: LONGEST_NAME },
    minItems: 1,
    maxItems: MOST_WAYS,
  },
  (v) =>
    Array.isArray(v) &&
    v.length >= 1 &&
    v.length <= MOST_WAYS &&
    // Also what a gap in the list is.
    Array.from(v).every((name) => typeof name === 'string' && name.trim() && name.length <= LONGEST_NAME)
      ? undefined
      : `a list of 1 to ${MOST_WAYS} names with up to ${LONGEST_NAME} letters, like [Mill Lane, Church Way]`,
)
const boolean = test({ const: true }, (v) => (v === true ? undefined : 'true, or left out'))
const look = test({ anyOf: [{ type: 'string' }, { type: 'object' }] }, lookFault)
const settings = {
  type: 'object',
  additionalProperties: { type: ['number', 'string', 'boolean'] },
  maxProperties: MOST_OPTIONS,
}
const record = (schema: JsonSchema): Test => test(schema, (v) => (isRecord(v) ? undefined : 'fields of its own'))

function schemaOf({ fields, needed }: Shape): JsonSchema {
  const properties = Object.entries(fields).map(([name, { must, text, usual }]) => [
    name,
    { ...must.schema, ...(usual !== undefined && { default: usual }), description: text },
  ])
  return {
    type: 'object',
    properties: Object.fromEntries(properties),
    ...(needed.length > 0 && { required: [...needed] }),
    additionalProperties: false,
  }
}

export const GROUND: Shape = {
  fields: {
    kind: {
      must: test({ type: 'string', enum: [...GROUND_KINDS] }, kindFault),
      text: 'What it is: surfaces, ways and trees go with it; left out, what the style proposes, else a meadow.',
    },
    color: {
      must: test({ type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, (v) =>
        isTint(v) ? undefined : 'a color like "#d9b98a"',
      ),
      text: "In the place of the kind's own color.",
    },
    size: { must: number(100, LARGEST_SIZE, ' (metres a side)'), text: 'Metres a side.', usual: USUAL.size },
    hills: {
      must: number(0, 30, ' (metres)'),
      text: 'How far the highest point is above the square, in metres.',
      usual: USUAL.hills,
    },
  },
  needed: [],
}
export const WATER: Shape = { fields: WATER_WORDS, needed: [] }
export const VILLAGE: Shape = {
  fields: {
    houses: { must: integer(0, 100), text: 'How many houses; the size and the ways say how many there is room for.' },
    ways: { must: names, text: `The names of the ways that lead out from the square; left out: ${USUAL.ways.length}.` },
  },
  needed: ['houses'],
}
const amount = (most: number) => integer(0, most)
/** What a wish can name besides `bedrooms` and `baths`, which are counted. */
export const ROOMS = [
  'living',
  'kitchen',
  'dining',
  'study',
  'sitting',
  'children',
  'guestroom',
  'storeroom',
] as const satisfies NonNullable<Wishes['rooms']>
const SIDES = ['front', 'back', 'left', 'right'] as const satisfies Wishes['kitchen'][]
export const WISHES: Shape = {
  fields: {
    bedrooms: { must: amount(12), text: 'How many rooms to sleep in, those for children and guests as well.' },
    baths: { must: amount(6), text: 'How many bathrooms; left out, one where the house has enough rooms.' },
    rooms: {
      must: test({ type: 'array', items: { type: 'string', enum: [...ROOMS] }, uniqueItems: true }, (v) =>
        Array.isArray(v) && new Set(v).size === v.length && Array.from(v).every((one) => ROOMS.includes(one))
          ? undefined
          : `a list of ${joined(ROOMS)}, each once; how many bedrooms and baths there are is bedrooms: 3, baths: 2`,
      ),
      text: 'Other rooms there must be; those for children and guests are among the bedrooms.',
    },
    kitchen: {
      must: test({ type: 'string', enum: [...SIDES] }, (v) =>
        SIDES.includes(v as (typeof SIDES)[number]) ? undefined : joined(SIDES.map((side) => `"${side}"`)),
      ),
      text: 'On which side of the house the kitchen lies, seen from the street.',
    },
  },
  needed: [],
}
export const OUTSIDE: Shape = { fields: WORDS, needed: [] }
/** What `changes` says about a plot that is to have a house, or about a thing outside. */
export const CHANGE: Shape = {
  fields: {
    seed: { must: seed, text: 'Another one is another house.' },
    options: { must: record(settings), text: 'Of the style, over those of the scenery, one by one.' },
    from: { must: test({ type: 'string' }, named), text: 'Another style for this house.' },
    look: { must: look, text: 'Laid over that of the scenery, name by name; or the name of a file with one.' },
    name: { must: test({ type: 'string' }, named), text: 'What the house is called.' },
    wishes: { must: record(schemaOf(WISHES)), text: 'What the rooms inside are to be; what has no place is told.' },
    changes: {
      must: test(
        { type: 'object', additionalProperties: { anyOf: [{ const: 'none' }, { type: 'object' }] } },
        changesFault,
      ),
      text: 'By the id of something in the house: none, or the fields that are different.',
    },
    garden: { must: GARDEN.must, text: 'What is around the garden of this house.' },
    house: { must: record({ type: 'object' }), text: 'A finished house, in the place of one of the style.' },
    inPlot: { must: boolean, text: 'Its own coordinates are those of the plot.' },
  },
  needed: [],
}
export const PLOT: Shape = {
  fields: {
    wide: {
      must: number(...WIDE, ' (metres)'),
      text: 'Metres along the street; left out, the most its style asks for.',
    },
    deep: {
      must: number(...DEEP, ' (metres)'),
      text: 'Metres from the street to the back; left out, as its style says.',
    },
  },
  needed: [],
}
const { house: _, inPlot: __, garden: ___, ...IN_BOTH } = CHANGE.fields
/** A house that names a style. */
export const HOUSE: Shape = {
  fields: {
    version: {
      must: test({ type: 'integer', const: 1 }, (v) => (v === 1 ? undefined : '1, or leave it out')),
      text: 'Of the house format.',
    },
    ...IN_BOTH,
    from: {
      must: test({ type: 'string', examples: [...STYLES] }, named),
      text: 'What makes the house: a style that comes along, or a style file by the name its host knows it by.',
    },
    seed: { must: seed, text: 'Another one is another house.', usual: USUAL.seed },
    options: {
      must: record(settings),
      text: 'What the style has to set, by name; only what is to differ from its defaults.',
    },
    look: {
      must: look,
      text: 'Colors and more by names that the style and all things in the house hear, and which file stands for a kind of piece; or the name of a file with that.',
    },
    plot: { must: record(schemaOf(PLOT)), text: 'The room there is for the house and its garden.' },
    inside: {
      must: test({ type: 'boolean' }, (v) => (typeof v === 'boolean' ? undefined : 'true or false')),
      text: 'false: only what one sees from outside, without rooms, stairs and furniture.',
    },
  },
  needed: ['from'],
}
export const SCENERY: Shape = {
  fields: {
    version: {
      must: test({ type: 'integer', const: 0 }, (v) =>
        v === 0 ? undefined : '0, or leave it out: sceneries are still a trial',
      ),
      text: 'Of the format: a trial.',
      usual: 0,
    },
    seed: { must: seed, text: 'Another one is another place.', usual: USUAL.seed },
    style: {
      // Which there are besides ours, only the host knows.
      must: test({ type: 'string', examples: [...STYLES] }, (v) => (typeof v === 'string' ? undefined : 'a name')),
      text: 'What the houses look like: one that comes along, or a style file by the name its host knows it by.',
    },
    options: {
      must: record(settings),
      text: 'What the style has to set, by name; only what is to differ from its defaults.',
    },
    ground: { must: record(schemaOf(GROUND)), text: 'The land the place lies on.' },
    water: {
      must: test(
        {
          ...schemaOf(WATER),
          type: ['object', 'string'],
          pattern: `^(${[...WATERS, 'none'].join('|')})$`,
          minProperties: 1,
        },
        waterFault,
      ),
      text: 'All the water there is, one by its name or some with a side or a name; left out, a beach has a sea and other grounds nothing.',
    },
    village: { must: record(schemaOf(VILLAGE)), text: 'The houses and the ways between them.' },
    trees: {
      must: integer(0, 400),
      text: 'How many trees and shrubs, where nothing else is; left out, as many as suit the ground: 60 on a meadow.',
    },
    outside: {
      // Its fields stand at the top, for controls; the pattern is for a text alone.
      must: test({ ...schemaOf(OUTSIDE), type: ['object', 'string'], pattern: '^none$' }, outsideFault),
      text: 'What stands around the houses, only what is to differ: left out, what suits the ground; none: nothing at all.',
    },
    look: {
      must: look,
      text: 'Colors and more by names that the style and all pieces in the houses hear, and which file stands for a kind of piece; or the name of a file with that.',
    },
    changes: {
      must: record({
        type: 'object',
        additionalProperties: { anyOf: [{ const: 'none' }, schemaOf(CHANGE)] },
        maxProperties: MOST_CHANGES,
      }),
      text: 'By the id of a plot, such as mill-lane-l3: what is different about the house there, or none. Or by that of a thing outside, such as fountain or mill-lane-lamp-2: none, or its from, options, seed, look, changes.',
    },
  },
  needed: ['style', 'village'],
}

const frozen = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) for (const one of Object.values(value)) frozen(one)
  return Object.freeze(value)
}

/** A scenery as a JSON Schema (draft 2020-12): what every style has in common. `styleOptions` gives the rest. */
export const SCENERY_SCHEMA: Readonly<JsonSchema> = frozen({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Scenery',
  description: 'A whole village from a small file.',
  ...schemaOf(SCENERY),
})

/** A house that names a style (`StyledHouse`) as a JSON Schema, in the same way. `houseSchema` has that of one written out. */
export const STYLED_HOUSE_SCHEMA: Readonly<JsonSchema> = frozen({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Styled house',
  description: 'A house in a few lines: the style that makes it, and what is to be different.',
  ...schemaOf(HOUSE),
})
