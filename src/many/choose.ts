/** Choose: how many of them, and by what. Those that are equal stay in the order they were made in. */
import { numberOf } from './named.js'
import type { By, Candidate, Choose, Distance, Why } from './types.js'
import { nameOf } from './wish.js'

export interface Picked<T, O> {
  one: Candidate<T, O>
  why: Why[]
}

const valueOf = <T, O>(one: Candidate<T, O>, name: string): number =>
  (numberOf(one.measures, name) ?? numberOf(one.judged, name))!

function best<T, O>(pool: Candidate<T, O>[], count: number, by: By): Picked<T, O>[] {
  const { name, least } = nameOf(by)
  const sign = least ? 1 : -1
  return pool
    .toSorted((a, b) => sign * (valueOf(a, name) - valueOf(b, name)))
    .slice(0, count)
    .map((one, i) => ({ one, why: [{ by: name, ...(least && { least }), place: i + 1, of: pool.length }] }))
}

function each<T, O>(pool: Candidate<T, O>[], all: readonly By[]): Picked<T, O>[] {
  const picked = new Map<Candidate<T, O>, Why[]>()
  for (const [first] of all.map((by) => best(pool, 1, by)))
    if (first) picked.set(first.one, [...(picked.get(first.one) ?? []), ...first.why])
  return [...picked].map(([one, why]) => ({ one, why }))
}

/**
 * The mean of what their measures differ by, each counted from 0 at the least of all to 1 at the most. A measure that is
 * the same for all is not among them: it would only make all of them nearer.
 */
function byMeasures<T, O>(pool: Candidate<T, O>[]): Distance<T, O> {
  const spans = Object.keys(pool[0]?.measures ?? {}).flatMap((name) => {
    const values = pool.map((one) => numberOf(one.measures, name)!)
    const span = Math.max(...values) - Math.min(...values)
    return span > 0 ? [{ name, span }] : []
  })
  return (a, b) =>
    spans.reduce(
      (sum, { name, span }) => sum + Math.abs(numberOf(a.measures, name)! - numberOf(b.measures, name)!) / span,
      0,
    ) / (spans.length || 1)
}

/** How far each is from each. */
function table<T, O>(pool: Candidate<T, O>[], distance: Distance<T, O>): number[][] {
  const far = pool.map(() => pool.map(() => 0))
  for (const [i, a] of pool.entries())
    for (const [j, b] of pool.entries()) {
      if (j <= i) continue
      const value = distance(a, b)
      if (typeof value !== 'number' || !(value >= 0))
        throw new RangeError(
          `distance gave ${String(value)} for seeds ${a.seed} and ${b.seed}: a number from 0 is needed`,
        )
      far[i]![j] = far[j]![i] = value
    }
  return far
}

/** The two that are farthest apart, then each time the one that is farthest from the nearest of those taken. */
function apart(far: number[][], count: number): number[] {
  const all = far.map((_, i) => i)
  let pair = all.slice(0, 2)
  for (const i of all) for (const j of all) if (j > i && far[i]![j]! > far[pair[0]!]![pair[1]!]!) pair = [i, j]
  const taken = count < 2 ? all.slice(0, 1) : pair
  const nearest = (i: number) => Math.min(...taken.map((j) => far[i]![j]!))
  while (taken.length < Math.min(count, all.length)) {
    const rest = all.filter((i) => !taken.includes(i))
    taken.push(rest.reduce((most, i) => (nearest(i) > nearest(most) ? i : most)))
  }
  return taken
}

function differ<T, O>(pool: Candidate<T, O>[], count: number, distance = byMeasures(pool)): Picked<T, O>[] {
  const far = table(pool, distance)
  const taken = apart(far, count)
  const fromOthers = (i: number) => Math.min(...taken.filter((j) => j !== i).map((j) => far[i]![j]!))
  return taken.map((i) => ({
    one: pool[i]!,
    why: [{ differs: taken.length > 1 ? fromOthers(i) : 0, of: pool.length }],
  }))
}

/** `pool` in the order it was made in. */
export function choose<T, O>(pool: Candidate<T, O>[], how: Choose<T, O>): Picked<T, O>[] {
  if (!pool.length) return []
  if ('best' in how) return best(pool, how.best, how.by)
  if ('each' in how) return each(pool, how.each)
  return differ(pool, how.differ, how.distance)
}
