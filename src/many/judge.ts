/** Judge: what a function of the host says of the few that are left, as a number each. */
import type { Turns } from '../steps.js'
import { setNumber } from './named.js'
import type { Candidate, Disagreed, Judge, Prefer, Rate, Work } from './types.js'
import { isRate } from './wish.js'

/** How much an answer is for the one that was shown first, from 0 to 1. */
function forFirst(name: string, answer: unknown): number {
  if (answer === 'a') return 1
  if (answer === 'b') return 0
  if (typeof answer === 'number' && answer >= 0 && answer <= 1) return answer
  throw new RangeError(
    `judge "${name}": ${JSON.stringify(answer) ?? String(answer)} is no answer: give "a", "b" or how sure it is of a, from 0 to 1`,
  )
}

interface Said<O> {
  disagreed: Disagreed<O>[]
  questions: number
}

async function rated<T, O>(name: string, { rate }: Rate<T, O>, short: Candidate<T, O>[], turns: Turns, work: Work) {
  for (const one of short) {
    await turns.next()
    const value = await rate(one, work)
    if (typeof value !== 'number' || !Number.isFinite(value))
      throw new RangeError(`judge "${name}" gave ${String(value)} for seed ${one.seed}: a number is needed`)
    setNumber(one.judged, name, value)
  }
  return { disagreed: [], questions: short.length }
}

/**
 * Every pair both ways round, as a model may prefer the first. Where both orders name the same winner, it has won by the
 * mean of how sure they were, and an answer of 0.5 names none. Where they name different ones the order decided: half a
 * win each, however sure it was.
 */
async function preferred<T, O>(
  name: string,
  { prefer }: Prefer<T, O>,
  short: Candidate<T, O>[],
  turns: Turns,
  work: Work,
): Promise<Said<O>> {
  const won = short.map(() => 0)
  const disagreed: Disagreed<O>[] = []
  const ask = async (a: Candidate<T, O>, b: Candidate<T, O>) => {
    await turns.next()
    return forFirst(name, await prefer(a, b, work))
  }
  for (const [i, a] of short.entries())
    for (const [j, b] of short.entries()) {
      if (j <= i) continue
      // How much each order is for `a`.
      const [first, second] = [await ask(a, b), 1 - (await ask(b, a))]
      const isSplit = (first - 0.5) * (second - 0.5) < 0
      const share = isSplit ? 0.5 : (first + second) / 2
      won[i]! += share
      won[j]! += 1 - share
      if (isSplit) disagreed.push({ judge: name, a: fromOf(a), b: fromOf(b) })
    }
  // One alone was compared with nothing.
  for (const [i, one] of short.entries())
    setNumber(one.judged, name, short.length > 1 ? won[i]! / (short.length - 1) : 0.5)
  return { disagreed, questions: short.length * (short.length - 1) }
}

const fromOf = <T, O>({ seed, options }: Candidate<T, O>) => ({ seed, options })

/**
 * Asks all judges about these, one question after the other, and writes what they said to each. Stopped in the last
 * answer, it gives none.
 */
export async function judge<T, O>(
  short: Candidate<T, O>[],
  judges: Record<string, Judge<T, O>>,
  turns: Turns,
  work: Work,
): Promise<Said<O>> {
  const all: Said<O> = { disagreed: [], questions: 0 }
  for (const [name, one] of Object.entries(judges)) {
    const said = await (isRate(one) ? rated(name, one, short, turns, work) : preferred(name, one, short, turns, work))
    all.disagreed.push(...said.disagreed)
    all.questions += said.questions
  }
  work.signal?.throwIfAborted()
  return all
}
