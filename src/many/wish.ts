/** What is wrong with what `bestOfMany` is asked for, said before anything is made. */
import type { By, Judge, Many, Rate, Seed } from './types.js'

export const nameOf = (by: By): { name: string; least: boolean } =>
  typeof by === 'string'
    ? { name: by, least: false }
    : 'least' in by
      ? { name: by.least, least: true }
      : { name: by.most, least: false }

/** A judge with `rate`; else it has `prefer`. */
export const isRate = <T, O>(one: Judge<T, O>): one is Rate<T, O> => typeof (one as Rate<T, O>).rate === 'function'

type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1
const isSeed = (value: unknown): value is Seed =>
  typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
const isBy = (by: unknown): by is By =>
  typeof by === 'string' || (isFields(by) && typeof ('least' in by ? by.least : by.most) === 'string')
const quoted = (names: readonly string[]) => names.map((name) => `"${name}"`).join(', ')

export function seedsOf(seeds: Many<unknown>['seeds']): Seed[] {
  if (isCount(seeds)) return Array.from({ length: seeds }, (_, i) => i + 1)
  if (!Array.isArray(seeds) || !seeds.length)
    throw new RangeError(`seeds: write how many, a whole number from 1, or a list of them such as [1, 2, 3]`)
  // `every` would pass over a place that has nothing, as in [1, , 3].
  const all: unknown[] = Array.from(seeds)
  if (!all.every(isSeed))
    throw new RangeError(`seeds: each of the list is a number or a text, as [1, 2, 3] or ["a", "b"]`)
  return all
}

function checkOptions(options: unknown): void {
  if (options === undefined) return
  if (!Array.isArray(options))
    throw new RangeError(`options: write a list of what to vary, as [{ seats: 3 }, { seats: 5 }], or leave it out`)
  if (!options.length)
    throw new RangeError(
      `options: the list is empty: leave it out, or write what to vary, as [{ seats: 3 }, { seats: 5 }]`,
    )
  const gap = Array.from(options, (_, i) => i in options).indexOf(false)
  if (gap >= 0)
    throw new RangeError(
      `options: the list has nothing at its place ${gap + 1}: write what to vary there, as [{ seats: 3 }, { seats: 5 }]`,
    )
}

/** `drop` and `measure`: functions by name. `all`: what they are, `each`: what one of them is, with an example. */
function checkNamed(field: string, named: unknown, all: string, each: string): void {
  if (named === undefined) return
  if (!isFields(named)) throw new RangeError(`${field}: write ${all}`)
  for (const [name, one] of Object.entries(named))
    if (typeof one !== 'function') throw new RangeError(`${field} "${name}": write a function that ${each}`)
}

const DROPS = 'checks by name, as drop: { "no bed": (made) => !made.bed }'
const MEASURES = 'numbers by name, as measure: { free: (made) => made.free }'
const BY = 'a measure or a judge, as by: "size", or by: { least: "size" } for the least of it'

/** Whether `by` names something there is a number for. `known`: the names, `later`: judges that are asked afterwards. */
function checkBy(field: string, by: By, known: readonly string[], later: readonly string[]): void {
  const { name } = nameOf(by)
  if (known.includes(name)) return
  if (later.includes(name))
    throw new RangeError(
      `${field}: "${name}" is a judge, and judges are only asked about the short list: name a measure${known.length ? `, one of ${quoted(known)}` : ''}`,
    )
  throw new RangeError(
    known.length
      ? `${field}: there is no measure or judge "${name}": write one of ${quoted(known)}`
      : `${field}: "${name}" needs a measure or a judge of that name, and there is none: write measure: { "${name}": (made) => … }`,
  )
}

const FORMS = '{ best: 3, by: "…" }, { each: ["…", "…"] } or { differ: 3 }'
const EACH = 'each: ["light", { least: "walk" }]'

interface Names {
  /** What `by` may name. */
  known: readonly string[]
  /** Judges that are only asked afterwards. */
  later: readonly string[]
  measures: readonly string[]
}

function checkEach(field: string, each: unknown, { known, later }: Names): void {
  if (!Array.isArray(each)) throw new RangeError(`${field}: each is no list: name what each is best at, as ${EACH}`)
  if (!each.length) throw new RangeError(`${field}: each is empty: name what each is best at, as ${EACH}`)
  for (const by of each) {
    if (!isBy(by))
      throw new RangeError(`${field}: each has what is no name: write the names of measures or judges, as ${EACH}`)
    checkBy(field, by, known, later)
  }
}

function checkDiffer(field: string, distance: unknown, { measures }: Names): void {
  if (distance !== undefined && typeof distance !== 'function')
    throw new RangeError(
      `${field}: distance is no function: write distance: (a, b) => … with a number from 0, or leave it out to go by the measures`,
    )
  if (distance || measures.length) return
  throw new RangeError(
    `${field}: differ goes by the measures, and there are none: write measure: { … } or differ with distance: (a, b) => …`,
  )
}

/** `forms`: what to write there. Two ways to choose in one are none. */
function checkChoose(field: string, how: unknown, names: Names, forms = `write ${FORMS}`): void {
  const ways = isFields(how) ? (['best', 'each', 'differ'] as const).filter((way) => way in how) : []
  if (!isFields(how) || ways.length !== 1) throw new RangeError(`${field}: ${forms}`)
  if (ways[0] === 'each') return checkEach(field, how.each, names)
  if (!isCount(how[ways[0]!])) throw new RangeError(`${field}: write how many as a whole number from 1`)
  if (ways[0] === 'differ') return checkDiffer(field, how.distance, names)
  if (!isBy(how.by)) throw new RangeError(`${field}: by is no name: write the name of ${BY}`)
  checkBy(field, how.by, names.known, names.later)
}

function checkJudges({ judge, measure = {}, shortlist }: Many<unknown, unknown>): void {
  if (judge === undefined) return
  if (!isFields(judge)) throw new RangeError(`judge: write judges by name, as judge: { calm: { rate: (one) => 0.8 } }`)
  const measures = Object.keys(measure)
  for (const [name, one] of Object.entries(judge as Fields)) {
    if (!isFields(one) || (typeof one.rate !== 'function' && typeof one.prefer !== 'function'))
      throw new RangeError(`judge "${name}": write { rate: (one) => number } or { prefer: (a, b) => "a" or "b" }`)
    if (measures.includes(name))
      throw new RangeError(`"${name}" is a measure and a judge: one of them needs another name`)
  }
  if (Object.keys(judge).length && shortlist === undefined)
    throw new RangeError(
      `judge: say how many it is asked about, as shortlist: 10 for the first ten or shortlist: { best: 10, by: "…" }`,
    )
}

function checkShortlist(shortlist: unknown, names: Names): void {
  if (shortlist === undefined) return
  if (typeof shortlist !== 'number')
    return checkChoose('shortlist', shortlist, names, `write how many, as shortlist: 10 for the first ten, or ${FORMS}`)
  if (!isCount(shortlist)) throw new RangeError(`shortlist: write how many as a whole number from 1`)
}

const WISH = '{ make: (seed, options) => …, seeds: 30, measure: { … }, choose: { best: 3, by: "…" } }'
const isSignal = (signal: unknown): boolean => typeof (signal as Fields | null)?.throwIfAborted === 'function'

/** Throws what is wrong with it and what to write instead. */
export function checkWish<T, O>(asked: Many<T, O>): void {
  if (!isFields(asked)) throw new RangeError(`bestOfMany: write what to make and how to choose, as ${WISH}`)
  const wish = asked as Many<unknown, unknown>
  if (typeof wish.make !== 'function')
    throw new RangeError(`make: write how one of them is made, as make: (seed, options) => …`)
  seedsOf(wish.seeds)
  checkOptions(wish.options)
  checkNamed('drop', wish.drop, DROPS, 'says yes or the reason, as (made) => !made.bed')
  checkNamed('measure', wish.measure, MEASURES, 'gives a number, as (made) => made.free')
  checkJudges(wish)
  const measures = Object.keys(wish.measure ?? {})
  const judges = Object.keys(wish.judge ?? {})
  checkShortlist(wish.shortlist, { known: measures, later: judges, measures })
  checkChoose('choose', wish.choose, { known: [...measures, ...judges], later: [], measures })
  if (wish.signal !== undefined && !isSignal(wish.signal))
    throw new RangeError(`signal: write the signal of an AbortController, as signal: stop.signal`)
}
