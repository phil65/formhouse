/** What a decision model is asked about a sentence, so that a place can be made of it: see docs/weights.md. */
import { TASTE } from '../../pieces/taste.js'
import { CLIMATES } from '../climate.js'
import { TREE_SEASONS } from '../foliage.js'
import type { Scenery } from '../schema.js'
import { SHIPPED } from '../styles/index.js'
import { USE_NAMES, USES } from '../uses.js'

/** Which of these is it? Each with what it means. */
export interface ChoiceQuestion {
  type: 'choice'
  instructions: string
  criteria: Record<string, string>
}
/** Is that so? */
export interface NoulQuestion {
  type: 'noul'
  instructions: string
}
export type PlaceQuestion = ChoiceQuestion | NoulQuestion

/** Colors by what one calls them: a model knows words, not numbers. */
const COLORS: Record<string, [string, Record<string, string>]> = {
  wood: [
    'The wood of the furniture',
    {
      '#dcc39a': 'pale ash or birch', '#b8874f': 'honey oak or pine', '#8a5a34': 'warm walnut', '#5a3826': 'dark mahogany',
      '#3b2f2a': 'almost black, smoked or lacquered', '#a39a8c': 'grey and weathered', '#ece6da': 'painted white', '#7f9a8c': 'painted green or blue',
    },
  ],
  fabric: [
    'The cloth on sofas and chairs',
    {
      '#8c3b3b': 'deep red', '#c98a3a': 'mustard or ochre', '#5f7a55': 'moss green', '#3f5f7a': 'sea blue', '#d8cfbd': 'undyed linen',
      '#8a8a86': 'grey', '#c48a8a': 'dusty pink', '#7a5a42': 'brown leather or earth',
    },
  ],
  soft: [
    'Rugs, blankets and curtains',
    { '#ece2cf': 'cream', '#b5533c': 'brick red', '#4f6f8f': 'indigo', '#8a9a72': 'sage', '#c9a14a': 'straw yellow', '#6f6a66': 'charcoal' },
  ],
  accent: [
    'The one strong color, on cushions, awnings and signs',
    { '#c9402f': 'red', '#e0a030': 'golden yellow', '#2f6f73': 'teal', '#35518a': 'royal blue', '#6d8a3a': 'leaf green', '#d9772f': 'orange', '#8f8a80': 'none, all is faded' },
  ],
  metal: [
    'Metal on lamps, handles and rails',
    { '#2f2f31': 'black iron', '#b08d57': 'brass', '#c2c5c8': 'chrome or steel', '#8a5a44': 'copper or rust' },
  ],
} // prettier-ignore

type Laid = Pick<Scenery, 'village' | 'city' | 'layout'>
/** A small square in the middle, the street through it, and two short ways that leave it. */
const MAIN_STREET: Scenery['layout'] = {
  frontage: 'row',
  square: [[-9, -7], [9, -7], [9, 7], [-9, 7]],
  ways: [
    { name: 'Main Street', is: 'street', wide: 13, line: [[-9, 0], [-88, 0]] },
    { name: 'East Main', is: 'street', wide: 13, line: [[9, 0], [88, 0]] },
    { name: 'Depot Road', wide: 7, line: [[-36, 0], [-36, 44]] },
    { name: 'Mill Lane', wide: 6, line: [[38, 0], [38, 46]] },
  ],
} // prettier-ignore
/** How a place can be laid out, and the field that says so. */
export const LAID = {
  village: ['a village: houses around a square and along a few winding ways', { village: { houses: 45 } }],
  city: ['a city of blocks between straight streets', { city: {} }],
  'main-street': [
    'one long, wide main street with buildings on both sides, and hardly another way',
    { layout: MAIN_STREET },
  ],
  'old-town': ['a dense old town that has grown over centuries around a market', { layout: 'old-town' }],
  canals: ['a town of canals with quays and bridges', { layout: 'canals' }],
  'hill-town': ['a town on a steep hill, with a winding road and stairs', { layout: 'hill-town' }],
  medina: ['a dense maze of narrow lanes and blind alleys between houses', { layout: 'medina' }],
  'garden-suburb': ['a suburb of curved streets with gardens', { layout: 'garden-suburb' }],
} satisfies Record<string, [string, Laid]>
const HORIZONS = { mountains: 'mountains', none: 'open land or the sea' }
const WATER = { none: 'no water', river: 'a river', sea: 'the sea', lake: 'a lake' }
const GROUND = { meadow: 'grass', beach: 'sand by the sea', heath: 'heath and moor', desert: 'desert', snow: 'snow' }

/** What stands outside goes by the time and by who is there. */
const OUTSIDE = {
  cars: 'Cars drive in these streets.',
  stalls: 'There is an open-air market with stalls.',
  lamps: 'Its streets are lit by lamps at night.',
  fields: 'Farmers here grow something in fields around the place.',
  unpaved: 'Its streets are of bare earth or sand, without any paving.',
}

const choice = (what: string, criteria: Record<string, string>): ChoiceQuestion => ({
  type: 'choice',
  instructions: `${what}: which fits this place best?`,
  criteria,
})
const noul = (instructions: string): NoulQuestion => ({ type: 'noul', instructions })
const same = (names: readonly string[]) => Object.fromEntries(names.map((name) => [name, name]))

/** The same for each entry, under names that begin with a word of their own. */
const each = <T>(prefix: string, all: Record<string, T>, ask: (one: T, name: string) => PlaceQuestion) =>
  Object.fromEntries(Object.entries(all).map(([name, one]) => [`${prefix}_${name}`, ask(one, name)]))

const isLandmark = ({ meta }: (typeof SHIPPED)[string]) => Boolean(meta.roles?.includes('landmark'))
const abouts = (landmarks: boolean) =>
  Object.fromEntries(
    Object.entries(SHIPPED).flatMap(([name, one]) => (isLandmark(one) === landmarks ? [[name, one.meta.about!]] : [])),
  )

/** About the place, before anything is known. They come from what is there: a new style or use is asked about by itself. */
export const placeQuestions = (): Record<string, PlaceQuestion> => ({
  style: choice('What the houses look like', abouts(false)),
  layout: choice(
    'How it is laid out',
    Object.fromEntries(Object.entries(LAID).map(([name, [about]]) => [name, about])),
  ),
  landmark: choice('The one large building that everybody knows it by', { ...abouts(true), none: 'no such building' }),
  climate: choice('The climate, and so what grows there', same(CLIMATES)),
  ground: choice('What the place lies on', GROUND),
  water: choice('The water beside it', WATER),
  horizon: choice('What one sees far away', HORIZONS),
  season: choice('The season', same(TREE_SEASONS)),
  // Its answer can't begin with a #.
  ...each('color', COLORS, ([what, all]) =>
    choice(what, Object.fromEntries(Object.entries(all).map(([hex, word]) => [hex.slice(1), word]))),
  ),
  ...each('outside', OUTSIDE, noul),
  ...each('taste', TASTE, ({ about, names }) => choice(about, same(names))),
  ...Object.fromEntries(
    USE_NAMES.map((name) => [
      `use_${name}`,
      noul(`In this place there is a ${USES[name].name.toLowerCase()} that is open.`),
    ]),
  ),
})

/** What only this style has to set, in words: in what state its houses are, or how they stand. */
export function styleQuestions(style: string): Record<string, ChoiceQuestion> {
  const options = SHIPPED[style]!.options as Record<string, { enum?: readonly string[]; description?: string }>
  return Object.fromEntries(
    Object.entries(options).flatMap(([key, { enum: words, description = key }]) =>
      words ? [[`option_${key}`, choice(description, same(words))]] : [],
    ),
  )
}
