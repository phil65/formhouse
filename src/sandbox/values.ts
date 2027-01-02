/** Value checks and fuzzy name matching, knowing nothing of houses. */

export type JsonSchema = Record<string, unknown>

/** Says what a value must be, or nothing when it is fine; `schema` says the same as far as a JSON Schema can. */
export interface Test {
  (value: unknown): string | undefined
  schema: JsonSchema
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const test = (schema: JsonSchema, check: (value: unknown) => string | undefined): Test =>
  Object.assign((value: unknown) => check(value), { schema })

export const number = (min: number, max: number, unit = ' (metres)'): Test =>
  test({ type: 'number', minimum: min, maximum: max }, (v) =>
    typeof v === 'number' && v >= min && v <= max ? undefined : `a number from ${min} to ${max}${unit}`,
  )

export const integer = (min: number, max: number): Test =>
  test({ type: 'integer', minimum: min, maximum: max }, (v) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max
      ? undefined
      : `a whole number from ${min} to ${max}`,
  )

export const boolean = test({ type: 'boolean' }, (v) => (typeof v === 'boolean' ? undefined : 'true or false'))

export interface FlatLimit {
  maxDepth?: number
  maxVisited?: number
}

export class FlatLimitError extends Error {}

/** Flatten nested lists iteratively with depth and item-visit caps, dropping falsy entries. */
export function boundedFlat(value: unknown, { maxDepth = 16, maxVisited = 10_000 }: FlatLimit = {}): unknown[] {
  if (!Array.isArray(value)) return value ? [value] : []
  const out: unknown[] = []
  const stack: { list: unknown[]; index: number }[] = [{ list: value, index: 0 }]
  let visited = 0
  while (stack.length) {
    const frame = stack[stack.length - 1]!
    if (frame.index >= frame.list.length) {
      stack.pop()
      continue
    }
    if (++visited > maxVisited) throw new FlatLimitError(`too many items in nested lists (more than ${maxVisited})`)
    const item = frame.list[frame.index++]
    if (Array.isArray(item)) {
      if (stack.length >= maxDepth) throw new FlatLimitError(`lists nested more than ${maxDepth} levels deep`)
      stack.push({ list: item, index: 0 })
    } else if (item) {
      out.push(item)
    }
  }
  return out
}

/** The most similar of `candidates`: parts of the word first, then few typing errors. */
export function closest(word: string, candidates: Iterable<string>, max = 3): string[] {
  const a = word.toLowerCase()
  if (!a) return []
  return [...new Set(candidates)]
    .filter(Boolean)
    .map((text) => {
      const b = text.toLowerCase()
      const inside = Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a))
      return { text, score: inside ? 0.2 : distance(a, b) / Math.max(a.length, b.length) }
    })
    .filter(({ score }) => score <= 0.45)
    .sort((x, y) => x.score - y.score)
    .slice(0, max)
    .map(({ text }) => text)
}

/** Levenshtein distance. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)))
    }
    row = next
  }
  return row[b.length]!
}
