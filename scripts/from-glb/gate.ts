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

/** Decides: what somebody would say who furnishes a room, not how much it is like the model. */
const OFFER = {
  broken: 'Something about the copy looks broken or unfinished: a hole or a gap one can look into, a part that floats, or a spike, a flap, a thin sheet or a lump that sticks out where nothing should be.',
  ugly: 'A part of the copy is so crude or lumpy that it looks ugly.',
  nice: 'Somebody who sees only the copy, from normal distance in a room, takes it for a nice, well-made piece of furniture of that kind.',
} as const // prettier-ignore
const OFFERED = 'The piece is for a home planner: somebody furnishes a room with it and never sees the original. Should the copy be offered in the catalogue? Lost buttons, tufts, seams, nails and small ornaments are fine.' // prettier-ignore
const ANSWERS = [
  'no: it looks broken, crude, or like another thing',
  'one would notice a flaw, but could still offer it',
  'yes, as it is',
]
/** For who goes on with it: what is not as it was. */
const LOST = {
  missing: 'Something that one sees of the furniture in the upper row is missing in the lower row, such as a leg, a bar, a handle, a cushion or the line around a door.',
  boxy: 'Something that is round, curved or soft in the upper row is straight, flat or boxy in the lower row.',
  filled: 'Something that is open in the upper row is closed or filled in in the lower row.',
} as const // prettier-ignore
const WHY = {
  broken: 'something looks broken: a gap, or a part that sticks out',
  ugly: 'a part looks crude',
  missing: 'something is missing',
  boxy: 'something round or soft became straight',
  filled: 'something open is closed',
  offer: 'one would not offer it as it is',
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
const asked = (all: Record<string, string>): Record<string, Question> =>
  Object.fromEntries(Object.entries(all).map(([key, text]) => [key, noul(text)]))

export async function judged(
  asker: Asker,
  pictures: ReturnType<typeof picturesOf>,
  numbers: Compared,
  problems: readonly string[] = [],
): Promise<Judged> {
  const [offer, lost, color, ends] = await Promise.all([
    asker.ask(
      ['Left: a piece of furniture. Right: a simplified copy of it.', pictures.color, 'The same in gray from four sides. Upper row: the original. Lower row: the copy.', pictures.shape],
      { ...asked(OFFER), offer: { type: 'score', instructions: OFFERED, criteria: ANSWERS } },
    ),
    asker.ask(
      ['Furniture from four sides. Upper row: the original. Lower row: a copy rebuilt from simple shapes. Colors are left out on purpose.', pictures.shape],
      asked(LOST),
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
  const said = Object.fromEntries(
    Object.entries({ ...offer, ...lost, ...color, ...ends }).map(([key, { noul: share, score }]) => [
      key,
      share ?? score! / (ANSWERS.length - 1),
    ]),
  )
  return { ...verdictOf(said, numbers, problems), said }
}

/**
 * Below that, or above it, an answer counts. `offer` was set with what a model that sees and reasons said of 60 pieces, in the
 * place of a person, and tried with 20 others (docs/from-models.md).
 */
const LEAST = { offer: 0.65, colors: 0.4, sound: 0.4 }
const POOR = 0.25

/** `problems`: what the checks each piece has found in it. */
export function verdictOf(
  said: Record<string, number>,
  { mean, within }: Compared,
  problems: readonly string[] = [],
): Omit<Judged, 'said'> {
  const { offer = 0, broken = 0, ugly = 0, missing = 0, boxy = 0, filled = 0, colors = 1, sound = 1 } = said
  const stops = [
    ...(colors < LEAST.colors ? [WHY.colors] : []),
    ...(sound < LEAST.sound ? [WHY.sound] : []),
    ...problems,
  ]
  if (offer >= LEAST.offer) return { verdict: stops.length ? 'look again' : 'good', why: stops }
  // What it is that nobody would want.
  const details = [
    broken > 0.6 && WHY.broken,
    ugly > 0.6 && WHY.ugly,
    missing > 0.6 && WHY.missing,
    boxy > 0.8 && WHY.boxy,
    filled > 0.6 && WHY.filled,
    mean > 0.004 && `${Math.round(mean * 1000)} mm off on average`,
    within > 0.02 && `5 % of it is more than ${Math.round(within * 1000)} mm off`,
  ].filter((one) => one !== false)
  return {
    verdict: offer < POOR ? 'for an agent' : 'look again',
    why: [...(details.length ? details : [WHY.offer]), ...stops],
  }
}
