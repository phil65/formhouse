/** Sizes and places that depend on options: `width / 2 - 0.02` as something to reckon with, and as a program writes it. */
export interface Sum {
  /** Metres that never change. */
  own: number
  /** How much of each name: 0.5 of `width`. */
  of: Readonly<Record<string, number>>
}
/** What stands in a program: a text as it is, numbers, sums, and lists of them. */
export type Code = string | number | Sum | readonly Code[]

const TINY = 1e-9
export const sum = (own: number, of: Record<string, number> = {}): Sum => ({ own, of })
export const isSum = (one: Code): one is Sum => typeof one === 'object' && 'own' in one

/** One and so much of another. */
export function plus(a: Sum, b: Sum, share = 1): Sum {
  const of: Record<string, number> = { ...a.of }
  for (const [name, much] of Object.entries(b.of)) of[name] = (of[name] ?? 0) + much * share
  return {
    own: a.own + b.own * share,
    of: Object.fromEntries(Object.entries(of).filter(([, n]) => Math.abs(n) > TINY)),
  }
}
export const minus = (a: Sum, b: Sum): Sum => plus(a, b, -1)
export const times = (a: Sum, share: number): Sum => plus(sum(0), a, share)
export const isFixed = ({ of }: Sum): boolean => !Object.keys(of).length
export const isNear = (a: Sum, b: Sum, off = 0.0005, share = 1e-4): boolean => {
  const { own, of } = minus(a, b)
  return Math.abs(own) < off && Object.values(of).every((much) => Math.abs(much) < share)
}
/** What it is when the names have these values. */
export const worth = ({ own, of }: Sum, values: Record<string, number>): number =>
  Object.entries(of).reduce((all, [name, much]) => all + much * values[name]!, own)

export const mm = (n: number): string => String(Math.round(n * 1000) / 1000 + 0)

function termOf(name: string, much: number): string {
  const size = Math.abs(much)
  if (Math.abs(size - 1) < 1e-6) return name
  for (const by of [2, 3, 4, 5, 6]) if (Math.abs(size * by - 1) < 1e-4) return `${name} / ${by}`
  return `${Math.round(size * 1000) / 1000} * ${name}`
}

export function textOfSum({ own, of }: Sum): string {
  const terms = Object.entries(of).toSorted(([, a], [, b]) => b - a)
  const first = Math.round(own * 1000) / 1000
  let text = ''
  for (const [name, much] of terms) {
    const term = termOf(name, much)
    if (term.startsWith('0 *')) continue
    text += text
      ? ` ${much < 0 ? '-' : '+'} ${term}`
      : much < 0
        ? first > 0
          ? `${mm(first)} - ${term}`
          : `-${term}`
        : term
  }
  if (!text) return mm(own)
  // The first of a row and so many steps.
  if (first > 0 && terms.every(([name]) => name.startsWith('i *'))) return `${mm(first)} + ${text}`
  return !first || text.startsWith(`${mm(first)} - `) ? text : `${text} ${first < 0 ? '-' : '+'} ${mm(Math.abs(first))}`
}

export const textOf = (code: Code): string =>
  typeof code === 'string'
    ? code
    : typeof code === 'number'
      ? mm(code)
      : isSum(code)
        ? textOfSum(code)
        : `[${code.map(textOf).join(', ')}]`
