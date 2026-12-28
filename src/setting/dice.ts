/**
 * Chance without a stream of random numbers, in which one more throw would change all after it: every number comes from
 * who asks for it. And sizes that are the same in every engine: `Math.sin` and its like differ in the last digits, so
 * what comes from them is rounded before anything is decided by it.
 */

/** From 0 to 1 (not included), always the same for the same words. */
export function chance(...who: (string | number)[]): number {
  let s = 2166136261
  for (const letter of who.join('|')) s = Math.imul(s ^ letter.codePointAt(0)!, 16777619)
  s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d)
  s = Math.imul(s ^ (s >>> 12), 0x297a2d39)
  return ((s ^ (s >>> 15)) >>> 0) / 4294967296
}

export const within = ([low, high]: readonly [number, number], ...who: (string | number)[]): number =>
  mm(low + (high - low) * chance(...who))

export const pick = <T>(list: readonly T[], ...who: (string | number)[]): T =>
  list[Math.floor(chance(...who) * list.length)]!

/** Rounded to a millimetre, and never -0. */
export const mm = (n: number): number => Math.round(n * 1000) / 1000 + 0
export const cm = (n: number): number => Math.round(n * 100) / 100 + 0

/** Like `Math.hypot`, which is not the same everywhere. */
export const reach = (x: number, y: number): number => Math.sqrt(x * x + y * y)

/** The direction an angle points to, east at 0. */
export const towards = (degrees: number): [number, number] => {
  const angle = (degrees * Math.PI) / 180
  return [Math.round(Math.cos(angle) * 1e6) / 1e6 + 0, Math.round(Math.sin(angle) * 1e6) / 1e6 + 0]
}

/** From 0 to 1, soft at both ends. */
export const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/** Soft bumps from 0 to 1 all over the plan, `wide` metres from one to the next. */
export function bumps(wide: number, ...who: (string | number)[]): (x: number, y: number) => number {
  const known = new Map<number, number>()
  const corner = (i: number, j: number) => {
    const key = i * 4096 + j
    let value = known.get(key)
    if (value === undefined) known.set(key, (value = chance(...who, i, j)))
    return value
  }
  return (x, y) => {
    const [i, j] = [Math.floor(x / wide), Math.floor(y / wide)]
    const [u, v] = [smooth(x / wide - i), smooth(y / wide - j)]
    const south = corner(i, j) * (1 - u) + corner(i + 1, j) * u
    const north = corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u
    return south * (1 - v) + north * v
  }
}
