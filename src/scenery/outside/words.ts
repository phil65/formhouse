/** What a scenery says about all that stands around its houses, and what suits each ground where it says nothing. */
import { boolean, integer, isRecord, test, type Test } from '../../house/shapes.js'
import { got, joined } from '../../sandbox/words.js'
import { pick } from '../dice.js'
import type { GroundKind } from '../kinds.js'

export const MIDDLES = ['fountain', 'well', 'none'] as const
export const AVENUES = ['round', 'fir', 'pine', 'palm', 'bare', 'snowfir', 'none'] as const
export const GARDENS = ['mixed', 'hedge', 'fence', 'wall', 'open', 'none'] as const

/** All of them, as they are decided for a place. */
export interface OutsideWords {
  /** What stands on the square, with benches; none: neither. */
  square: (typeof MIDDLES)[number]
  /** Market stalls on the square. */
  stalls: number
  /** Around the square and along the ways, as far as there are houses. */
  lamps: boolean
  /** Where the ways leave the square, with their names. */
  signposts: boolean
  /** Trees on both sides of the ways, where there is room. */
  avenue: (typeof AVENUES)[number]
  /** What is around the houses; open: only a path to the door. */
  gardens: (typeof GARDENS)[number]
  /** In strips, beyond the houses. */
  fields: boolean
  /** Rowing boats, where there is water. */
  boats: boolean
  /** Traffic lights where the ways of a city cross. */
  signals: boolean
  /** At the kerbs of a city and on its ways. */
  cars: number
  /** What stands along the pavements of a city: hydrants, mailboxes, bus stops, newsstands. */
  pavements: boolean
}
type Word = keyof OutsideWords

const oneOf = (names: readonly string[]): Test =>
  test({ type: 'string', enum: [...names] }, (v) =>
    names.includes(v as string) ? undefined : joined(names.map((name) => `"${name}"`)),
  )
export const MOST_STALLS = 5
export const MOST_CARS = 200

export const WORDS: Record<Word, { must: Test; text: string }> = {
  square: { must: oneOf(MIDDLES), text: 'What stands on the square, with some benches; none: neither.' },
  stalls: { must: integer(0, MOST_STALLS), text: 'How many market stalls stand on the square.' },
  lamps: { must: boolean, text: 'Street lamps around the square and along the ways, as far as there are houses.' },
  signposts: { must: boolean, text: 'A signpost with its name where each way leaves the square.' },
  avenue: {
    must: oneOf(AVENUES),
    text: 'Trees of this kind on both sides of all ways, where there is room; left out, along one way.',
  },
  gardens: {
    must: oneOf(GARDENS),
    text: 'What is around the houses; mixed: some of each, open: only a path to the door, none: not even that.',
  },
  fields: { must: boolean, text: 'Fields in strips beyond the houses.' },
  boats: { must: boolean, text: 'Rowing boats at a jetty, on the beach of a sea and at a lake, where there is one.' },
  signals: { must: boolean, text: 'In a city: traffic lights where its ways cross.' },
  cars: {
    must: integer(0, MOST_CARS),
    text: 'In a city: about how many cars there are, most of them parked at the kerbs, others on their way or beyond the last ways.',
  },
  pavements: {
    must: boolean,
    text: 'In a city: hydrants, mailboxes, bus stops and newsstands along the pavements.',
  },
}

/** What a garden of one house may be. */
export const GARDEN = WORDS.gardens

/** Those that are only for the streets of a city: it says itself what is usual there. */
type StreetWord = 'signals' | 'cars' | 'pavements'

/** One of each list, by the seed. */
const USUAL: Record<GroundKind, { [W in Exclude<Word, StreetWord>]: readonly OutsideWords[W][] }> = {
  meadow: {
    square: ['fountain', 'fountain', 'well'],
    stalls: [0, 1, 2, 2],
    lamps: [true],
    signposts: [true],
    avenue: ['round'],
    gardens: ['mixed'],
    fields: [true],
    boats: [true],
  },
  beach: {
    square: ['fountain', 'well'],
    stalls: [1, 2],
    lamps: [true],
    signposts: [true],
    avenue: ['palm'],
    gardens: ['fence'],
    fields: [false],
    boats: [true],
  },
  heath: {
    square: ['well'],
    stalls: [0, 1],
    lamps: [true],
    signposts: [true],
    avenue: ['round'],
    gardens: ['wall'],
    fields: [false],
    boats: [true],
  },
  desert: {
    square: ['well'],
    stalls: [2, 3],
    lamps: [true],
    signposts: [true],
    avenue: ['palm'],
    gardens: ['open'],
    fields: [false],
    boats: [true],
  },
  snow: {
    square: ['well'],
    stalls: [0, 1, 2],
    lamps: [true],
    signposts: [true],
    avenue: ['bare'],
    gardens: ['fence'],
    fields: [false],
    boats: [true],
  },
}
const NONE: OutsideWords = {
  square: 'none',
  stalls: 0,
  lamps: false,
  signposts: false,
  avenue: 'none',
  gardens: 'none',
  fields: false,
  boats: false,
  signals: false,
  cars: 0,
  pavements: false,
}

/** As written: fields of its own, or none. */
export const outsideFault = (v: unknown): string | undefined =>
  v === 'none' || isRecord(v) ? undefined : 'none, or what is there such as { square: well, lamps: false }'

export type OutsideSaid = Partial<OutsideWords> | 'none'

/** Of what a style proposes, with its fields. */
export function outsideProposalFault(v: unknown): string | undefined {
  if (v === undefined || v === 'none') return undefined
  if (!isRecord(v)) return `outside must be ${outsideFault(v)}, got ${got(v)}`
  const words = Object.keys(WORDS) as Word[]
  const other = Object.keys(v).find((key) => !words.includes(key as Word))
  if (other !== undefined) return `outside: no field is called "${other}"; there are ${words.join(', ')}`
  const wrong = words.find((word) => v[word] !== undefined && WORDS[word].must(v[word]))
  return wrong && `outside: ${wrong} must be ${WORDS[wrong].must(v[wrong])}, got ${got(v[wrong])}`
}

export interface Decided extends OutsideWords {
  /** The avenue is along all ways, since somebody asked for it. */
  isAsked: boolean
}

/** What is there: what the file says, else what a look says under the same names, else what the style proposes, else what suits the kind of place (`usual`), else the ground. */
export function wordsOf(
  seed: number,
  kind: GroundKind,
  said: OutsideSaid = {},
  values: Readonly<Record<string, unknown>> = {},
  proposed: OutsideSaid = {},
  usual: Partial<OutsideWords> = {},
): Decided {
  if (said === 'none') return { ...NONE, isAsked: false }
  const heard = (word: Word): unknown => {
    if (said[word] !== undefined) return said[word]
    return Object.hasOwn(values, word) && !WORDS[word].must(values[word]) ? values[word] : undefined
  }
  const own = proposed === 'none' ? NONE : proposed
  const byGround: { [W in Word]?: readonly unknown[] } = USUAL[kind]
  const all = (Object.keys(WORDS) as Word[]).map((word) => [
    word,
    heard(word) ?? own[word] ?? usual[word] ?? pick(byGround[word] ?? [NONE[word]], seed, 'outside', word),
  ])
  return { ...(Object.fromEntries(all) as OutsideWords), isAsked: heard('avenue') !== undefined }
}
