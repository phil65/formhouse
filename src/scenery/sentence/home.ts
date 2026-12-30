/** A home of a sentence: the wishes for its floor plan and its look. See docs/weights.md. */
import type { Look, Weights } from '../../house/schema.js'
import { KINDS } from '../homes/kinds.js'
import { growPlan, type PlanWishes } from '../plans/index.js'
import { briefOf } from '../plans/wishes.js'
import { Answers, type Decide, type PlaceOptions } from './answers.js'
import { choosing, each, noul, type PlaceQuestion, UNSAID } from './asked.js'
import { lookOf, lookQuestions } from './own.js'

export interface HomeFrom {
  /** For `growPlan`. Another seed is another plan of the same kind, and needs no new answers: `{ ...wishes, seed: 2 }`. */
  wishes: PlanWishes
  /** For the house that comes of it: `{ ...house, look }`. */
  look: Look
  /** Of 100 how well each option fits, the best first, by question. */
  weights: Record<string, Weights>
  /** Questions without an answer one can use. There the home has what is usual. */
  missing: string[]
}

type Rooms = NonNullable<PlanWishes['rooms']>
/** Those a home may have besides where one lives, cooks, sleeps and washes. */
const ROOMS = ['dining', 'study', 'sitting', 'guestroom', 'storeroom'] as const satisfies Rooms
/** Beside a living room the word alone says little. */
const nameOf = (room: (typeof ROOMS)[number]) =>
  KINDS[room].name.toLowerCase() + (room === 'sitting' ? ' beside the living room' : '')

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8 }
const PEOPLE = {
  one: 'one person', two: 'two, such as a couple', three: 'three, such as parents with a child', four: 'four, such as parents with two children',
  five: 'five, such as parents with three children', six: 'six', eight: 'eight or more',
} // prettier-ignore
const BEDROOMS = { one: 'one', two: 'two', three: 'three', four: 'four', five: 'five', six: 'six or more' }
/** How large it is, as a share of what its rooms need. */
const SIZES: Record<string, [about: string, share?: number]> = {
  small: ['small', 0.85], usual: ['neither small nor large'], large: ['large', 1.35], grand: ['a mansion or a villa', 1.8],
} // prettier-ignore
const TYPES = {
  hall: 'rooms around a hall', corridor: 'rooms along a corridor', open: 'one large open space to live, cook and eat in',
  shotgun: 'rooms in a row, one behind the other', flat: 'a flat in a building with others',
} satisfies Record<NonNullable<PlanWishes['type']>, string> // prettier-ignore
const SHAPES = {
  compact: 'a simple block', long: 'long and narrow', L: 'an L, with a wing', courtyard: 'around a courtyard',
} satisfies Record<NonNullable<PlanWishes['shape']>, string> // prettier-ignore
const KITCHENS = { front: 'to the street', back: 'to the garden' } satisfies Partial<
  Record<NonNullable<PlanWishes['kitchen']>, string>
>
const MOST_AREA = 600

/** All about it in one request. They come from what `growPlan` takes. */
export function homeQuestions(): Record<string, PlaceQuestion> {
  const choice = choosing('home')
  const hinted = (what: string, all: Record<string, string>) =>
    choice(what, { ...all, [UNSAID]: 'the text gives no hint' })
  return {
    people: choice('How many people live here', PEOPLE),
    bedrooms: hinted('How many bedrooms it has', BEDROOMS),
    baths: hinted('How many bathrooms it has', { one: 'one', two: 'two', three: 'three or more' }),
    storeys: choice('How many storeys it has', { one: 'all on one level', two: 'two', three: 'three' }),
    size: choice('How large it is', Object.fromEntries(Object.entries(SIZES).map(([name, [about]]) => [name, about]))),
    type: choice('How its rooms lie', TYPES),
    shape: hinted('Its shape, seen from above', SHAPES),
    kitchen: hinted('Where the kitchen lies', KITCHENS),
    ...each('room', Object.fromEntries(ROOMS.map((name) => [name, nameOf(name)])), (name) =>
      noul(`A separate ${name} is among its rooms.`),
    ),
    ...lookQuestions(choice),
  }
}

/** In this order it does without, where not all of it goes together: what the sentence says itself goes last. */
const GIVES_UP = ['storeys', 'type', 'rooms', 'kitchen', 'shape', 'baths', 'bedrooms', 'people'] as const

/** Not everything goes together, such as two storeys in a flat: rather less of it than no home. */
function fit(wishes: PlanWishes): void {
  while (true) {
    const { house, problems } = growPlan(wishes)
    if (house) return
    const [wrong] = problems
    const field = GIVES_UP.find((name) => name === wrong?.path[0] && name !== 'rooms' && wishes[name] !== undefined)
    const less = field ?? GIVES_UP.find((name) => wishes[name] !== undefined)
    if (!less) throw new Error(`what came of the sentence is no home: ${wrong?.message}`)
    if (less === 'rooms' && wishes.rooms!.length > 1) wishes.rooms!.pop()
    else delete wishes[less]
  }
}

/**
 * The wishes for a floor plan and a look from a sentence, as data: `growPlan(wishes)` makes the house, `fillProps` furnishes
 * it. It asks some 30 questions in one request. Of what isn't answered the home has what is usual, and `missing` names it. What
 * doesn't go together is left out. It rejects with whatever `decide` or `signal` rejects with.
 */
export async function homeFrom(sentence: string, decide: Decide, how: PlaceOptions = {}): Promise<HomeFrom> {
  const answers = new Answers(sentence, decide, how, 'home', 'A family house with three children')
  const questions = homeQuestions()
  await answers.ask(questions)

  const number = (word: string | undefined) => (word === undefined ? undefined : NUMBERS[word])
  const [people, baths] = [number(answers.best('people')), number(answers.sure('baths'))]
  const storeys = number(answers.best('storeys'))
  const said = number(answers.sure('bedrooms'))
  const rooms = ROOMS.filter((name) => answers.isSo(`room_${name}`))
  // A guest room is one more to sleep in, unless somebody has counted.
  const guests = rooms.includes('guestroom') ? 1 : 0
  const own = people === undefined ? (guests ? (storeys ?? 1) : undefined) : Math.max(1, people - 1)
  const bedrooms = said === undefined ? own && own + guests : Math.max(guests + 1, said)
  const type = answers.sure('type') as PlanWishes['type']
  const shape = answers.sure('shape') as PlanWishes['shape']
  const kitchen = answers.sure('kitchen') as PlanWishes['kitchen']
  const isRow = type === 'flat' || type === 'shotgun'
  const wishes: PlanWishes = {
    seed: answers.seed,
    ...(people && { people }),
    ...(bedrooms && { bedrooms }),
    ...(baths && { baths }),
    ...(storeys && storeys > 1 && !isRow && { storeys }),
    ...(rooms.length && { rooms }),
    // Also the usual ones: each of the two would choose another where the other one is there alone.
    ...(type && { type }),
    ...(shape && { shape }),
    ...(kitchen && { kitchen }),
  }
  const share = SIZES[answers.best('size') ?? 'usual']![1]
  fit(wishes)
  if (share) {
    wishes.area = Math.min(MOST_AREA, Math.round(briefOf(wishes).area * share))
    if (!growPlan(wishes).house) delete wishes.area
  }
  return { wishes, look: lookOf(answers, questions), weights: answers.all(), missing: answers.missing }
}
