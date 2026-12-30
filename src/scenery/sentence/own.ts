/** What one home and one room have in common: colors, taste, and how somebody lives there. */
import type { Look } from '../../house/schema.js'
import { type Answers, under } from './answers.js'
import { type choosing, colorQuestions, each, type PlaceQuestion, tasteQuestions } from './asked.js'

/** For a home and a room, whose walls have a color of their own. Without one they stay as they are. */
const PAINT = {
  none: 'white or nearly so', 'e8d9b8': 'warm cream or yellow', 'd9b59a': 'terracotta or peach', 'd8c2c0': 'dusty pink', 'b9c7b0': 'soft green',
  'b4c4d0': 'pale blue', 'b8b5ae': 'grey', '5d6b60': 'dark green or blue',
} // prettier-ignore
type Lived = [about: string, value?: number]
/** How the rooms are lived in, and the number for it that most of them take from a look; none where it is as usual. */
const LIVED: Record<string, [string, Record<string, Lived>]> = {
  full: [
    'How much there is in the rooms',
    { bare: ['hardly more than one needs', 0.2], usual: ['as much as in most homes'], full: ['full of things', 1] },
  ],
  tidy: [
    'How tidy it is',
    { messy: ['everything stands about', 0.1], usual: ['as in most homes'], neat: ['very tidy, all in line', 1] },
  ],
}
/** What a look is made of. */
export const lookQuestions = (choice: ReturnType<typeof choosing>): Record<string, PlaceQuestion> => ({
  ...colorQuestions(choice),
  color_paint: choice('The walls', PAINT),
  ...each('lived', LIVED, ([what, all]) =>
    choice(what, Object.fromEntries(Object.entries(all).map(([name, [about]]) => [name, about]))),
  ),
  ...tasteQuestions(choice),
})

/** Of each what fits best, and no weights: in a house by itself nothing is rolled by its seed. */
export function lookOf(answers: Answers, questions: Record<string, PlaceQuestion>): Look {
  const said = (prefix: string, valueOf: (best: string, name: string) => string | number | undefined) =>
    under(questions, prefix).flatMap(([name, key]) => {
      const best = answers.best(key)
      const value = best === undefined ? undefined : valueOf(best, name)
      return value === undefined ? [] : [[name, value] as const]
    })
  return {
    values: Object.fromEntries([
      ...said('taste_', (best) => best),
      ...said('color_', (best) => (best === 'none' ? undefined : `#${best}`)),
      ...said('lived_', (best, name) => LIVED[name]![1][best]![1]),
    ]),
  }
}
