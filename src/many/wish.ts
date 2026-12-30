/** What is wrong with what `bestOfMany` is asked for, said before anything is made. */
import type { By, Choose, Many, Seed } from './types.js'

export const nameOf = (by: By): { name: string; least: boolean } =>
  typeof by === 'string'
    ? { name: by, least: false }
    : 'least' in by
      ? { name: by.least, least: true }
      : { name: by.most, least: false }

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1
const quoted = (names: readonly string[]) => names.map((name) => `"${name}"`).join(', ')

export function seedsOf(seeds: Many<unknown>['seeds']): Seed[] {
  if (isCount(seeds)) return Array.from({ length: seeds }, (_, i) => i + 1)
  if (Array.isArray(seeds) && seeds.length) return [...seeds]
  throw new RangeError(`seeds: write how many, a whole number from 1, or a list of them such as [1, 2, 3]`)
}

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

function checkChoose<T, O>(
  field: string,
  how: Choose<T, O>,
  known: readonly string[],
  later: readonly string[],
  measures: readonly string[],
): void {
  if (typeof how !== 'object' || !how || !('best' in how || 'each' in how || 'differ' in how))
    throw new RangeError(`${field}: write ${FORMS}`)
  const count = 'best' in how ? how.best : 'differ' in how ? how.differ : 1
  if (!isCount(count)) throw new RangeError(`${field}: write how many as a whole number from 1`)
  if ('best' in how) return checkBy(field, how.by, known, later)
  if ('differ' in how) {
    if (how.distance || measures.length) return
    throw new RangeError(
      `${field}: differ goes by the measures, and there are none: write measure: { … } or differ with distance: (a, b) => …`,
    )
  }
  if (!how.each.length)
    throw new RangeError(`${field}: each is empty: name what each is best at, as each: ["light", { least: "walk" }]`)
  for (const by of how.each) checkBy(field, by, known, later)
}

function checkJudges<T, O>({ judge = {}, measure = {}, shortlist }: Many<T, O>): void {
  const names = Object.keys(judge)
  for (const name of names) {
    const one = judge[name] as { rate?: unknown; prefer?: unknown }
    if (typeof one.rate !== 'function' && typeof one.prefer !== 'function')
      throw new RangeError(`judge "${name}": write { rate: (one) => number } or { prefer: (a, b) => "a" or "b" }`)
    if (name in measure) throw new RangeError(`"${name}" is a measure and a judge: one of them needs another name`)
  }
  if (names.length && shortlist === undefined)
    throw new RangeError(
      `judge: say how many it is asked about, as shortlist: 10 for the first ten or shortlist: { best: 10, by: "…" }`,
    )
}

/** Throws what is wrong with it and what to write instead. */
export function checkWish<T, O>(wish: Many<T, O>): void {
  seedsOf(wish.seeds)
  if (wish.options && !wish.options.length)
    throw new RangeError(
      `options: the list is empty: leave it out, or write what to vary, as [{ seats: 3 }, { seats: 5 }]`,
    )
  checkJudges(wish)
  const measures = Object.keys(wish.measure ?? {})
  const judges = Object.keys(wish.judge ?? {})
  const { shortlist } = wish
  if (typeof shortlist === 'number') {
    if (!isCount(shortlist)) throw new RangeError(`shortlist: write how many as a whole number from 1`)
  } else if (shortlist) checkChoose('shortlist', shortlist, measures, judges, measures)
  checkChoose('choose', wish.choose, [...measures, ...judges], [], measures)
}
