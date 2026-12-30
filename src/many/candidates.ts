/** Make, drop, measure: the cheap parts, which all of them get. */
import type { Turns } from '../steps.js'
import { setNumber } from './named.js'
import type { Candidate, Dropped, From, Many, Work } from './types.js'
import { seedsOf } from './wish.js'

/** Where one of them ended, thrown past what it had still to come. */
class End extends Error {
  constructor(
    readonly at: Dropped<unknown>['at'],
    reason: string,
    readonly by?: string,
  ) {
    super(reason)
  }
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

async function ending<V>(at: End['at'], by: string | undefined, run: () => V | Promise<V>): Promise<V> {
  try {
    return await run()
  } catch (error) {
    throw new End(at, messageOf(error), by)
  }
}

function numberOf(measure: string, value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  throw new RangeError(`measure "${measure}" gave ${String(value)}: a number is needed`)
}

async function one<T, O>(wish: Many<T, O>, from: From<O>, work: Work): Promise<Candidate<T, O>> {
  const made = await ending('make', undefined, () => wish.make(from.seed, from.options, work))
  for (const [by, drop] of Object.entries(wish.drop ?? {})) {
    const verdict = await ending('drop', by, () => drop(made, from))
    if (verdict) throw new End('drop', verdict === true ? by : String(verdict), by)
  }
  const measures: Record<string, number> = {}
  for (const [by, measure] of Object.entries(wish.measure ?? {}))
    setNumber(measures, by, await ending('measure', by, async () => numberOf(by, await measure(made, from))))
  return { ...from, made, measures, judged: {} }
}

/**
 * All of them in the order they are made in, seed by seed: those that are left, and those that are not with the reason.
 * Stopped while the last one was made, it gives none.
 */
export async function candidates<T, O>(wish: Many<T, O>, turns: Turns, work: Work) {
  const left: Candidate<T, O>[] = []
  const dropped: Dropped<O>[] = []
  const sets = wish.options ?? [{} as O]
  for (const seed of seedsOf(wish.seeds))
    for (const options of sets) {
      await turns.next()
      const from = { seed, options }
      try {
        left.push(await one(wish, from, work))
      } catch (end) {
        // Stopped while it was made: that is no fault of this one.
        work.signal?.throwIfAborted()
        if (!(end instanceof End)) throw end
        dropped.push({ ...from, at: end.at, ...(end.by !== undefined && { by: end.by }), reason: end.message })
      }
    }
  work.signal?.throwIfAborted()
  return { left, dropped, tried: left.length + dropped.length }
}
