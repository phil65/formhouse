/**
 * The dice of a place, and sizes that are the same in every engine: `Math.sin` and its like differ in the last digits, so
 * what comes from them is rounded before anything is decided by it.
 */
import { chance } from 'madmanscript/options'
import type { P2 } from '../house/schema.js'

export { chance }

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

/** So far from a point in a direction. */
export const point = (degrees: number, far: number, from: P2 = [0, 0]): P2 => {
  const [c, s] = towards(degrees)
  return [mm(from[0] + c * far), mm(from[1] + s * far)]
}
export const angleOf = ([x, y]: P2): number => cm((Math.atan2(y, x) * 180) / Math.PI)
/** Turned so that its front looks this way, in degrees, east at 0. */
export const facing = (degrees: number): number => cm((((degrees + 90) % 360) + 360) % 360)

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
