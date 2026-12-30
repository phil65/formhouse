/**
 * Make many, show the best: the same for a piece, a room, a house, a layout and a place, which all are a seed and options.
 * It knows nothing of houses: the caller says how one is made, what drops it, what is measured and who judges.
 *
 *   const { chosen, dropped } = await bestOfMany({
 *     make: (seed, options) => furnished(seed, options),
 *     seeds: 30,
 *     drop: { problems: (room) => room.problems[0]?.message },
 *     measure: { free: (room) => freeFloor(room.house, 'living') },
 *     choose: { best: 3, by: 'free' },
 *   })
 *
 * It can't do better than the best of what is made, and it asks nobody: a judge is a function of the host. The same
 * candidates, measures and answers give the same choice.
 *
 * A trial, which only `formhouse/program` hands out: whether numbers or answers pick what a person picks is not known
 * (`docs/ideas.md`).
 */
import { Turns } from '../steps.js'
import { candidates } from './candidates.js'
import { choose, type Picked } from './choose.js'
import { judge } from './judge.js'
import type { Best, Candidate, Choice, Many } from './types.js'
import { checkWish } from './wish.js'

export type { Best, By, Candidate, Choice, Choose, Disagreed, Dropped, Judge, Many, Why } from './types.js'

/** Those the judges are asked about, in the order they were made in: ties still go to the earlier seed afterwards. */
function shortOf<T, O>(left: Candidate<T, O>[], shortlist: Many<T, O>['shortlist']): Candidate<T, O>[] {
  if (shortlist === undefined) return left
  if (typeof shortlist === 'number') return left.slice(0, shortlist)
  const picked = new Set(choose(left, shortlist).map(({ one }) => one))
  return left.filter((one) => picked.has(one))
}

const choiceOf = <T, O>({ one, why }: Picked<T, O>, isJudged: boolean): Choice<O> => ({
  seed: one.seed,
  options: one.options,
  measures: { ...one.measures },
  ...(isJudged && { judged: { ...one.judged } }),
  why,
})

/** Rejects with a `RangeError` for what is wrong with the wish, before anything is made. */
export async function bestOfMany<T, O = Record<string, unknown>>(wish: Many<T, O>): Promise<Best<T, O>> {
  checkWish(wish)
  const turns = new Turns(wish.signal)
  const work = { ...(wish.signal && { signal: wish.signal }) }
  const { left, dropped, tried } = await candidates(wish, turns, work)
  const short = shortOf(left, wish.shortlist)
  const said = wish.judge ? await judge(short, wish.judge, turns, work) : { disagreed: [], questions: 0 }
  const chosen = choose(short, wish.choose).map((picked) => ({
    choice: choiceOf(picked, wish.judge !== undefined),
    made: picked.one.made,
  }))
  return { chosen, dropped, ...said, tried, asked: wish.judge ? short.length : 0 }
}
