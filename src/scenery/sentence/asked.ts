/** The questions themselves, and those about taste and colors that a place, a home and a room have in common. */
import { TASTE } from '../../pieces/taste.js'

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

/** `it`: what the sentence is about. */
export const choosing =
  (it: string) =>
  (what: string, criteria: Record<string, string>): ChoiceQuestion => ({
    type: 'choice',
    instructions: `${what}: which fits this ${it} best?`,
    criteria,
  })
export const noul = (instructions: string): NoulQuestion => ({ type: 'noul', instructions })
export const same = (names: readonly string[]) => Object.fromEntries(names.map((name) => [name, name]))

/** The same for each entry, under names that begin with a word of their own. */
export const each = <T>(prefix: string, all: Record<string, T>, ask: (one: T, name: string) => PlaceQuestion) =>
  Object.fromEntries(Object.entries(all).map(([name, one]) => [`${prefix}_${name}`, ask(one, name)]))

type Choosing = ReturnType<typeof choosing>
/** Its answer can't begin with a #. */
export const colorQuestions = (choice: Choosing): Record<string, PlaceQuestion> =>
  each('color', COLORS, ([what, all]) =>
    choice(what, Object.fromEntries(Object.entries(all).map(([hex, word]) => [hex.slice(1), word]))),
  )
export const tasteQuestions = (choice: Choosing): Record<string, PlaceQuestion> =>
  each('taste', TASTE, ({ about, names }) => choice(about, same(names)))

/** The option of a question to which the sentence has nothing to say. */
export const UNSAID = 'unsaid'
