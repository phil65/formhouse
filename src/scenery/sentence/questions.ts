/** What a decision model is asked about a sentence, so that a place can be made of it: see docs/weights.md. */
import { CLIMATES } from '../climate.js'
import { TREE_SEASONS } from '../foliage.js'
import type { Streets } from '../layouts/types.js'
import type { Scenery } from '../schema.js'
import { SHIPPED } from '../styles/index.js'
import { USE_NAMES, USES } from '../uses.js'
import {
  type ChoiceQuestion,
  choosing,
  colorQuestions,
  each,
  noul,
  type PlaceQuestion,
  same,
  tasteQuestions,
} from './asked.js'

type Fields = Pick<Scenery, 'village' | 'city' | 'layout' | 'changes'>
/** What it is, the fields that say so, and those with a site for a landmark where these have none. */
export type Laid = readonly [about: string, plain: Fields, marked?: Fields]

/** A small square in the middle, the street through it, and two short ways that leave it. */
const MAIN_STREET = {
  frontage: 'row',
  square: [[-9, -7], [9, -7], [9, 7], [-9, 7]],
  ways: [
    { name: 'Main Street', is: 'street', wide: 13, line: [[-9, 0], [-88, 0]] },
    { name: 'East Main', is: 'street', wide: 13, line: [[9, 0], [88, 0]] },
    { name: 'Depot Road', wide: 7, line: [[-36, 0], [-36, 44]] },
    { name: 'Mill Lane', wide: 6, line: [[38, 0], [38, 46]] },
  ],
} satisfies Scenery['layout'] // prettier-ignore
/** Beside the square of the main street, with its front to it. */
const MAIN_SITE = { id: 'green', is: 'green', at: [0, -18.5], rotation: 180, half: [10, 10] } satisfies NonNullable<
  Streets['sites']
>[number]
/** How a place can be laid out, and the field that says so. */
export const LAID = {
  village: ['a village: houses around a square and along a few winding ways', { village: { houses: 45 } }],
  city: [
    'a city of blocks between straight streets',
    { city: {} },
    // A park beside the square.
    { city: {}, changes: { 'block-2-1': 'none' } },
  ],
  'main-street': [
    'one long, wide main street with buildings on both sides, and hardly another way',
    { layout: MAIN_STREET },
    { layout: { ...MAIN_STREET, sites: [MAIN_SITE] } },
  ],
  'old-town': ['a dense old town that has grown over centuries around a market', { layout: 'old-town' }],
  canals: ['a town of canals with quays and bridges', { layout: 'canals' }],
  'hill-town': ['a town on a steep hill, with a winding road and stairs', { layout: 'hill-town' }],
  medina: ['a dense maze of narrow lanes and blind alleys between houses', { layout: 'medina' }],
  'garden-suburb': ['a suburb of curved streets with gardens', { layout: 'garden-suburb' }],
} satisfies Record<string, Laid>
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

const choice = choosing('place')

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
  // Asked what fits, every farming village had a windmill.
  landmark: {
    type: 'choice',
    instructions: 'The one large building that the text names or clearly calls for: which is it?',
    criteria: { ...abouts(true), none: 'the text names no such building, as most do' },
  },
  climate: choice('The climate, and so what grows there', same(CLIMATES)),
  ground: choice('What the place lies on', GROUND),
  water: choice('The water beside it', WATER),
  horizon: choice('What one sees far away', HORIZONS),
  season: choice('The season', same(TREE_SEASONS)),
  ...colorQuestions(choice),
  ...each('outside', OUTSIDE, noul),
  ...tasteQuestions(choice),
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
