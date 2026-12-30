/** Whether a piece is good enough: a decision model compares the pictures, and the numbers have a say. */
import type { Answers, Asker, Question } from './ask'
import type { Compared } from './compare'
import type { Shape } from './mesh'
import { sheet } from './picture'

export type Verdict = 'good' | 'look again' | 'for an agent'
export interface Judged {
  verdict: Verdict
  why: string[]
  /** What the model said to each question, from 0 to 1. */
  said: Record<string, number>
}

const TRUE = {
  same: 'The lower row shows a copy that has the same shape as the furniture in the upper row: nothing important is missing, filled in, bent or added.',
  missing: 'Something that one sees of the furniture in the upper row is missing in the lower row, such as a leg, a bar, a handle, a cushion or the line around a door.',
  boxy: 'Something that is round, curved or soft in the upper row is straight, flat or boxy in the lower row.',
  filled: 'Something that is open in the upper row is closed or filled in in the lower row.',
} as const // prettier-ignore
const LIKE = [
  'another object, or a solid block instead of an open frame',
  'the same kind of thing, but large parts have a wrong shape',
  'a visible detail has a wrong shape, e.g. a round edge is square',
  'hardly any difference',
]
const WHY = {
  missing: 'something is missing',
  boxy: 'something round or soft became straight',
  filled: 'something open is closed',
  like: 'a part has a wrong shape',
  colors: 'the colors or materials are others',
  sound: 'it does not hold together at the ends of its options',
}

/** Pictures the model gets: both shapes in one gray, both in their colors, and the piece at the ends of its options. */
export function picturesOf(model: readonly Shape[], piece: readonly Shape[], ends: readonly (readonly Shape[])[]) {
  const views = ['front', 'right', 'angle', 'behind']
  return {
    shape: sheet([model, piece], { cell: 420, views, isPlain: true }),
    color: sheet([model, piece], { cell: 420, views: ['angle'], isAcross: true }),
    ...(ends.length && { ends: sheet([piece, ...ends], { cell: 280, views: ['angle'], isAcross: true }) }),
  }
}

const noul = (instructions: string): Question => ({ type: 'noul', instructions })

export async function judged(
  asker: Asker,
  pictures: ReturnType<typeof picturesOf>,
  numbers: Compared,
  problems: readonly string[] = [],
): Promise<Judged> {
  const [shape, color, ends] = await Promise.all([
    asker.ask(
      ['Furniture from four sides. Upper row: the original. Lower row: a copy rebuilt from simple shapes. Colors are left out on purpose.', pictures.shape],
      {
        ...Object.fromEntries(Object.entries(TRUE).map(([key, text]) => [key, noul(text)])),
        like: { type: 'score', instructions: 'How well does the copy in the lower row match the original in the upper row?', criteria: LIKE },
      },
    ),
    asker.ask(['Left: a piece of furniture. Right: a copy of it.', pictures.color], {
      colors: noul('Each part of the copy has the color of that part of the original.'),
    }),
    pictures.ends
      ? asker.ask(['A piece of furniture, and the same one narrower, wider, lower, higher, or with more or fewer drawers or boards.', pictures.ends], {
          sound: noul('Each of them is a well-made, usable piece of furniture: no part floats, sticks out or stands in a wrong place.'),
        })
      : ({} as Answers),
  ]) // prettier-ignore
  const value = (all: Answers, key: string) => all[key]!.noul!
  const said: Record<string, number> = {
    ...Object.fromEntries(Object.keys(TRUE).map((key) => [key, value(shape, key)])),
    like: shape.like!.score! / (LIKE.length - 1),
    colors: value(color, 'colors'),
    ...(pictures.ends && { sound: value(ends, 'sound') }),
  }
  return { ...verdictOf(said, numbers, problems), said }
}

/** Below that, or above it, an answer counts: set with the drafts of 20 models, good and bad ones (docs/from-models.md). */
const LEAST = { like: 0.72, colors: 0.4, sound: 0.4 }
const POOR = 0.55

/** `problems`: what the checks each piece has found in it. */
export function verdictOf(
  said: Record<string, number>,
  { mean, within }: Compared,
  problems: readonly string[] = [],
): Omit<Judged, 'said'> {
  const { same = 0, like = 0, missing = 0, boxy = 0, filled = 0, colors = 1, sound = 1 } = said
  // What it is that a low mark is given for.
  const details = [missing > 0.6 && WHY.missing, boxy > 0.8 && WHY.boxy, filled > 0.6 && WHY.filled].filter(
    (one) => one !== false,
  )
  const numbers = [
    mean > 0.004 && `${Math.round(mean * 1000)} mm off on average`,
    within > 0.02 && `5 % of it is more than ${Math.round(within * 1000)} mm off`,
  ].filter((one) => one !== false)
  const isPoor = like < POOR || numbers.length > 0
  const isLow = like < LEAST.like || (same < 0.3 && like < 0.8)
  const why = [
    ...numbers,
    ...(isPoor || isLow ? (details.length ? details : [WHY.like]) : []),
    ...(colors < LEAST.colors ? [WHY.colors] : []),
    ...(sound < LEAST.sound ? [WHY.sound] : []),
    ...problems,
  ]
  return { verdict: isPoor ? 'for an agent' : why.length ? 'look again' : 'good', why }
}
