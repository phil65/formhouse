/** The fields of a scenery and what may be in them: one table for the checks and for the JSON Schema. */
import { changesFault, lookFault, MOST_OFTEN } from '../house/look.js'
import { integer, isRecord, type JsonSchema, number, test, type Test } from '../house/shapes.js'
import { MOST_OPTIONS } from '../sandbox/options.js'
import { joined } from '../sandbox/words.js'
import { AVENUES, STREETS } from './city/names.js'
import { CLIMATES } from './climate.js'
import { SPECIES, BRUSHES, isSpecies } from './species.js'
import { OF_MANY } from './districts.js'
import { MOST_HOUSES, USUAL, type Wishes } from './schema.js'
import { MOST_TREES, TREE_KINDS, TREE_SEASONS, treeKindFault, treesFault, treeSeasonFault } from './foliage.js'
import { HORIZONS, horizonFault } from './horizon.js'
import { GROUND_KINDS, isTint, kindFault } from './kinds.js'
import { GARDEN, outsideFault, WORDS } from './outside/words.js'
import { SHIPPED } from './styles/index.js'
import { DEEP, WIDE } from './style.js'
import { HOME, MOST_USES, PLOT_CONTEXTS, USE_NAMES } from './uses.js'
import { WATER_WORDS, waterFault, WATERS } from './water/words.js'
import { MOST_WAYS } from './ways.js'

import { schemaOf, type Shape } from './shape.js'
import { layoutTest } from './layouts/fields.js'
export type { Field, Shape } from './shape.js'

/** Metres a side. */
export const LARGEST_SIZE = 400
/** No place has as many houses: each of them can be kept as it is. */
export const MOST_CHANGES = 300
/** Metres the edge of a city may take: further out the ground is only drawn roughly. */
export const WIDEST_OUTSKIRTS = 160
/** Letters in the name of a way. */
export const LONGEST_NAME = 60

/** Styles that are always there. */
export const STYLES: readonly string[] = ['fachwerk', ...Object.keys(SHIPPED)]

/** Those for a single building, to propose for a landmark; any other will do, too. */
const LANDMARKS = Object.keys(SHIPPED).filter((name) => SHIPPED[name]!.meta.roles.includes('landmark'))

function named(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? undefined : 'a name'
}
const seed = test({ type: 'integer', minimum: 0 }, (v) =>
  Number.isSafeInteger(v) && (v as number) >= 0 ? undefined : 'a whole number like 7; another one is another place',
)
const isName = (name: unknown): name is string =>
  typeof name === 'string' && name.trim() !== '' && name.length <= LONGEST_NAME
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
    Array.from(v).every(isName)
      ? undefined
      : `a list of 1 to ${MOST_WAYS} names with up to ${LONGEST_NAME} letters, like [Mill Lane, Church Way]`,
)
/** The ways of a city: their names, or how many. */
const lined = ({ least, most }: { least: number; most: number }, like: string) =>
  test(
    {
      anyOf: [
        { type: 'integer', minimum: least, maximum: most },
        {
          type: 'array',
          items: { type: 'string', pattern: '\\S', maxLength: LONGEST_NAME },
          minItems: least,
          maxItems: most,
        },
      ],
    },
    (v) => {
      const isRight = Array.isArray(v)
        ? v.length >= least && v.length <= most && Array.from(v).every(isName)
        : Number.isInteger(v) && (v as number) >= least && (v as number) <= most
      return isRight
        ? undefined
        : `how many, ${least} to ${most}, or a list of as many names with up to ${LONGEST_NAME} letters, like [${like}]`
    },
  )
const boolean = test({ const: true }, (v) => (v === true ? undefined : 'true, or left out'))
const look = test({ anyOf: [{ type: 'string' }, { type: 'object' }] }, lookFault)
const settings = {
  type: 'object',
  additionalProperties: { type: ['number', 'string', 'boolean'] },
  maxProperties: MOST_OPTIONS,
}
const record = (schema: JsonSchema): Test => test(schema, (v) => (isRecord(v) ? undefined : 'fields of its own'))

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
    unpaved: { must: boolean, text: 'Streets and squares are of earth, not of stone.' },
    horizon: {
      must: test({ type: 'string', enum: [...HORIZONS] }, horizonFault),
      text: 'What is far beyond the edge, only to look at; left out: nothing.',
    },
  },
  needed: [],
}
const namedTree = [...SPECIES, 'none']
const planted = test({ type: 'string', enum: namedTree }, (v) =>
  namedTree.includes(v as string) ? undefined : joined(namedTree),
)
const mix = test(
  {
    anyOf: [
      { type: 'string', enum: [...SPECIES] },
      {
        type: 'object',
        minProperties: 1,
        propertyNames: { enum: [...SPECIES] },
        additionalProperties: { type: 'number', exclusiveMinimum: 0, maximum: 100 },
      },
    ],
  },
  (v) => {
    if (isSpecies(v)) return undefined
    if (
      isRecord(v) &&
      Object.keys(v).length &&
      Object.entries(v).every(
        ([name, weight]) => isSpecies(name) && typeof weight === 'number' && weight > 0 && weight <= 100,
      )
    )
      return undefined
    return `one of ${joined(SPECIES)}, or weights above 0 up to 100 such as { oak: 3, birch: 1 }`
  },
)
export const TREES: Shape = {
  fields: {
    count: { must: integer(0, MOST_TREES), text: 'How many trees and shrubs; left out, as many as suit the ground.' },
    species: {
      must: mix,
      text: 'One species or relative weights, for example { oak: 3, birch: 1 }. Replaces the wild mix.',
    },
    square: { must: planted, text: 'The tree on the square, or none.' },
    orchard: { must: planted, text: 'Rows of this species in a field, or none.' },
    shrubs: { must: number(0, 1, ''), text: 'Share of low shrubs among the wild trees.' },
    brush: {
      must: test({ type: 'string', enum: [...BRUSHES] }, (v) =>
        BRUSHES.some((name) => name === v) ? undefined : joined(BRUSHES),
      ),
      text: 'What the shrubs are.',
    },
    single: { must: number(0, 1, ''), text: 'Chance of keeping a spot outside a wood.' },
    kind: {
      must: test({ type: 'string', enum: [...TREE_KINDS] }, treeKindFault),
      text: 'Use the old shapes where no species is named. Simple trees are balls and cones. Leafy trees have crowns of leaves.',
    },
    season: {
      must: test({ type: 'string', enum: [...TREE_SEASONS] }, treeSeasonFault),
      text: 'Left out: summer. On snow it is winter anyway.',
    },
  },
  needed: [],
}
export const WATER: Shape = { fields: WATER_WORDS, needed: [] }
export const VILLAGE: Shape = {
  fields: {
    houses: {
      must: integer(0, MOST_HOUSES),
      text: 'How many houses; the size and the ways say how many there is room for.',
    },
    ways: { must: names, text: `The names of the ways that lead out from the square; left out: ${USUAL.ways.length}.` },
  },
  needed: ['houses'],
}
export const CITY: Shape = {
  fields: {
    avenues: {
      must: lined(AVENUES, 'Park Avenue, 5th Avenue'),
      text: `The wider ways from south to north, told from the west: how many, or their names; left out: ${AVENUES.usual}.`,
    },
    streets: {
      must: lined(STREETS, 'Pearl Street, 2nd Street'),
      text: `The ways from west to east, told from the south: how many, or their names; left out: ${STREETS.usual}.`,
    },
    houses: {
      must: integer(0, MOST_HOUSES),
      text: `How many houses; left out, one on each plot, up to ${MOST_HOUSES}.`,
    },
    outskirts: {
      must: number(0, WIDEST_OUTSKIRTS, ' (metres; 0 for open land right behind the last ways)'),
      text: 'Metres beyond the last ways in which the city thins out: low houses, sheds, car parks, green.',
      usual: USUAL.outskirts,
    },
  },
  needed: [],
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
const PLACES = [...USE_NAMES, HOME]
const isPlace = (value: unknown) => PLACES.some((one) => one === value)
const useTest = test(
  {
    anyOf: [
      { type: 'string', enum: PLACES },
      { type: 'array', items: { type: 'string', enum: PLACES }, minItems: 1, maxItems: MOST_USES },
    ],
  },
  (v) =>
    isPlace(v) || (Array.isArray(v) && v.length > 0 && v.length <= MOST_USES && Array.from(v).every(isPlace))
      ? undefined
      : `${joined(PLACES)}, or a list of up to ${MOST_USES} of them`,
)
const useWeightsSchema = {
  type: 'object',
  properties: Object.fromEntries(
    USE_NAMES.map((name) => [
      name,
      {
        type: 'number',
        minimum: 0,
        maximum: MOST_OFTEN,
        description: `How often a ${name} is there beside the others.`,
      },
    ]),
  ),
  additionalProperties: false,
}
const contextUsePriorSchema = {
  type: 'object',
  properties: {
    busy: {
      type: 'number',
      minimum: 0,
      maximum: 1,
      description: 'Probability (0 to 1) that a plot in this site context has a shop, cafe, or trade.',
    },
    uses: {
      ...useWeightsSchema,
      description: 'Relative weights over building uses for this site context.',
    },
  },
  required: ['uses'],
  additionalProperties: false,
}
const usePriorsSchema = {
  type: 'object',
  properties: {
    contexts: {
      type: 'object',
      description: 'Building-use weights and commercial rates conditioned on plot site context.',
      properties: Object.fromEntries(
        PLOT_CONTEXTS.map((ctx) => [
          ctx,
          { ...contextUsePriorSchema, description: `Priors for plots in the "${ctx}" site context.` },
        ]),
      ),
      additionalProperties: false,
    },
    fallback: {
      ...useWeightsSchema,
      description: 'Fallback building-use weights when a plot context has no entry.',
    },
  },
  required: ['contexts'],
  additionalProperties: false,
}
const usesTest = test(
  {
    oneOf: [{ const: 'mixed' }, useWeightsSchema, usePriorsSchema],
  },
  (v) =>
    v === 'mixed' || isRecord(v)
      ? undefined
      : `mixed, how often each is there from 0 to ${MOST_OFTEN} as in { cafe: 3, bakery: 1 }, or site-conditioned priors { contexts: { ... } }: ${joined(USE_NAMES)}`,
)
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
    use: {
      must: useTest,
      text: 'What it is for, or for a row of houses each of them from the left; home: only to live in.',
    },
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
/** What it says about all houses along a way or in a block. */
export const DISTRICT: Shape = {
  fields: Object.fromEntries(OF_MANY.map((key) => [key, CHANGE.fields[key]!])),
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
      text: 'Colors and more by names that the style and all things in the house hear, and what stands for a kind of piece: a file, another piece, or a list to choose from; or the name of a file with that.',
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
    climate: {
      must: test({ type: 'string', enum: [...CLIMATES] }, (v) =>
        CLIMATES.some((name) => name === v) ? undefined : joined(CLIMATES),
      ),
      text: 'What grows here, on the square and along the streets, and the colors of the grass. Without it the ground decides.',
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
    layout: { must: layoutTest, text: 'A kind of place or a drawing of its streets.' },
    village: { must: record(schemaOf(VILLAGE)), text: 'The houses and the winding ways between them.' },
    city: {
      must: record(schemaOf(CITY)),
      text: 'Blocks of houses between straight ways that cross, in the place of a village; the block in the middle is the square.',
    },
    uses: {
      must: usesTest,
      text: 'Shops, cafes and more where many come by: how often each is there beside the others, mixed, or site-conditioned UsePriors ({ contexts, fallback? }); left out, only homes.',
    },
    landmark: {
      must: test({ type: 'string', examples: LANDMARKS }, named),
      text: 'A style such as lighthouse or playground for the site a layout keeps, a spot in a village or a free plot in a city park.',
    },
    trees: {
      // Its limits stand at the top, for controls: they are for a number alone.
      must: test({ ...schemaOf(TREES), type: ['integer', 'object'], minimum: 0, maximum: MOST_TREES }, treesFault),
      text: 'How many trees and shrubs, where nothing else is, or fields that also say how they look; left out, as many as suit the ground: 60 on a meadow.',
    },
    outside: {
      // Its fields stand at the top, for controls; the pattern is for a text alone.
      must: test({ ...schemaOf(OUTSIDE), type: ['object', 'string'], pattern: '^none$' }, outsideFault),
      text: 'What stands around the houses, only what is to differ: left out, what suits the ground; none: nothing at all.',
    },
    look: {
      must: look,
      text: 'Colors and more by names that the style and all pieces in the houses hear, and what stands for a kind of piece: a file, another piece, or a list to choose from; or the name of a file with that.',
    },
    changes: {
      must: record({
        type: 'object',
        additionalProperties: { anyOf: [{ const: 'none' }, schemaOf(CHANGE)] },
        maxProperties: MOST_CHANGES,
      }),
      text: 'By the id of a plot, such as mill-lane-l3: what is different about the house there, or none. Or by that of a thing outside, such as fountain or mill-lane-lamp-2: none, or its from, options, seed, look, changes. Or by that of a way or a block, such as mill-lane or block-1-2: from, options, look, seed, garden, wishes and use of all its houses, or none.',
    },
  },
  needed: ['style'],
}

const frozen = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) for (const one of Object.values(value)) frozen(one)
  return Object.freeze(value)
}

/** A scenery as a JSON Schema (draft 2020-12): what every style has in common. `styleOptions` gives the rest. */
export const SCENERY_SCHEMA: Readonly<JsonSchema> = frozen({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Scenery',
  description: 'A settlement from a small file.',
  ...schemaOf(SCENERY),
  oneOf: [{ required: ['layout'] }, { required: ['village'] }, { required: ['city'] }],
})

/** A house that names a style (`StyledHouse`) as a JSON Schema, in the same way. `houseSchema` has that of one written out. */
export const STYLED_HOUSE_SCHEMA: Readonly<JsonSchema> = frozen({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'Styled house',
  description: 'A house in a few lines: the style that makes it, and what is to be different.',
  ...schemaOf(HOUSE),
})
