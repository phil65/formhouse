/** A room of a sentence: which of the standard rooms it is, what is set there, and its look. See docs/weights.md. */
import type { OptionValues } from 'madmanscript/options'
import type { Look, Room, Weights } from '../../house/schema.js'
import { STANDARD_ROOM } from '../../rooms/index.js'
import type { Option, Options } from '../../sandbox/options.js'
import { Answers, type Decide, type PlaceOptions, under } from './answers.js'
import { choosing, type PlaceQuestion, same, UNSAID } from './asked.js'
import { lookOf, lookQuestions } from './own.js'

export interface RoomFrom {
  /** For a room of a house: `{ ...room, ...made }`; its options take the place of all there were. Or or for `checkRoom` with the text of `standardRoom(from)`. */
  room: Required<Pick<Room, 'from' | 'seed'>> & { options: OptionValues; look: Look }
  /** Of 100 how well each option fits, the best first, by question. */
  weights: Record<string, Weights>
  /** Questions without an answer one can use. There the room has what is usual. */
  missing: string[]
}

const choice = choosing('room')

/** Before anything is known: a new kind of room is asked about by itself. */
export const roomQuestions = (): Record<string, PlaceQuestion> => ({
  kind: choice(
    'What kind of room it is',
    Object.fromEntries(Object.entries(STANDARD_ROOM).map(([name, { meta }]) => [name, meta.about])),
  ),
  ...lookQuestions(choice),
})

/** So many numbers to choose from: a model knows a few from many, not seven from eight. */
const FEW = 5
function numbersOf(least: number, most: number): number[] {
  const step = Math.max(1, Math.ceil((most - least) / (FEW - 1)))
  const all = Array.from({ length: Math.floor((most - least) / step) + 1 }, (_, i) => least + i * step)
  return all.at(-1) === most ? all : [...all, most]
}

const UNHINTED = { [UNSAID]: 'the text gives no hint' }
/** Numbers with a fraction and colors have no question: how full and how tidy it is and its colors are in the look. */
function optionQuestion(name: string, option: Option): PlaceQuestion | undefined {
  const what = option.description ?? 'What is it'
  if (option.type === 'boolean')
    return {
      type: 'choice',
      // Behind a colon is how, and that would make another question of it: "a separate bed for a third child".
      instructions: `${what.split(':')[0]}: is that so in this room?`,
      criteria: { yes: 'yes', no: 'no, that is ruled out', ...UNHINTED },
    }
  if (option.type === 'integer')
    return choice(`How many ${name}. ${what}`, {
      // With a word behind it: an object would sort plain numbers by their size, and `weights` has the best first.
      ...same(numbersOf(option.minimum, option.maximum).map((n) => `${n} ${name}`)),
      ...UNHINTED,
    })
  return 'enum' in option && option.enum ? choice(`${name}. ${what}`, same(option.enum)) : undefined
}

/** What only this kind of room has to set. */
export function optionQuestions(options: Options): Record<string, PlaceQuestion> {
  // The look says these.
  const { colors: _, ...own } = options
  return Object.fromEntries(
    Object.entries(own).flatMap(([name, option]) => {
      const question = optionQuestion(name, option)
      return question ? [[`option_${name}`, question]] : []
    }),
  )
}

/** Only what the sentence really says, and differs from what is usual. */
function settingsOf(answers: Answers, options: Options, questions: Record<string, PlaceQuestion>): OptionValues {
  return Object.fromEntries(
    under(questions, 'option_').flatMap(([name, key]) => {
      const word = answers.sure(key)
      if (word === undefined) return []
      const { type, default: usual } = options[name]!
      const value = type === 'boolean' ? word === 'yes' : type === 'integer' ? Number.parseInt(word, 10) : word
      return value === usual ? [] : [[name, value]]
    }),
  )
}

/**
 * A room that furnishes itself, from a sentence: one of the standard rooms with its options, and a look. It asks some 20
 * questions in one request and in a second one what this kind of room has to set. Of what isn't answered the room has what is
 * usual, and `missing` names it. Without a kind it rejects, as it does with whatever `decide` or `signal` rejects with.
 */
export async function roomFrom(sentence: string, decide: Decide, how: PlaceOptions = {}): Promise<RoomFrom> {
  const answers = new Answers(sentence, decide, how, 'room', "A student's room with a lot of books")
  const questions = roomQuestions()
  await answers.ask(questions)
  const from = answers.needed('kind', 'what kind of room it is')
  const { options } = await STANDARD_ROOM[from]!.load()
  const settings = optionQuestions(options)
  await answers.ask(settings)
  const set = settingsOf(answers, options, settings)
  const room = { from, seed: answers.seed, options: set, look: lookOf(answers, questions) }
  return { room, weights: answers.all(), missing: answers.missing }
}
