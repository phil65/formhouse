/** Village roads, and distances and crossings on any way. */
import { slug } from '../house/edit.js'
import type { P2 } from '../house/schema.js'
import { bumps, chance, mm, reach, smooth, towards } from './dice.js'
import { nearestOn, STEP } from './ground.js'
import type { Way } from './schema.js'
import { firstPlace, PLACES, type Square, TAKEN } from './square.js'

/** Left and right are those of a walker following the line. */
export function turned<T extends { line: P2[]; levels?: number[]; walk?: unknown }>(way: T): T {
  return {
    ...way,
    line: way.line.toReversed(),
    ...(way.levels && { levels: way.levels.toReversed() }),
    ...(Array.isArray(way.walk) && { walk: way.walk.toReversed() }),
  }
}

export const walkOn = ({ walk }: Pick<Way, 'walk'>, side: number) =>
  (Array.isArray(walk) ? walk[side > 0 ? 0 : 1] : walk) ?? 0

export function roadDetails({ walk, kerb, surface }: Pick<Way, 'walk' | 'kerb' | 'surface'>): string {
  const width = Array.isArray(walk) ? `[${walk.join(', ')}]` : walk
  return (
    (surface ? `, surface ${surface}` : '') +
    (walk !== undefined ? `, walk ${width}` : '') +
    (kerb !== undefined ? `, kerb ${kerb} m` : '')
  )
}

export const MOST_WAYS = TAKEN.length
const WIDE = 5

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', æ: 'ae', ø: 'oe', å: 'aa' }

/** What a way is called in the ids: `Mühlgasse` is `muehlgasse`. */
export const wayId = (name: string): string =>
  slug(
    name
      .normalize('NFC')
      .toLowerCase()
      .replace(/[äöüæøå]/g, (letter) => UMLAUTS[letter]!),
  )

export function waysOf(
  seed: number,
  size: number,
  names: readonly string[],
  { radius }: Pick<Square, 'radius'>,
): Way[] {
  return names.map((name, i) => {
    const turn = 10 * (chance(seed, 'way', i) - 0.5)
    const [c, s] = towards(firstPlace(seed) + TAKEN[i]! * (360 / PLACES) + turn)
    const bend = bumps(48, seed, 'bend', i)
    const line: P2[] = []
    for (let r = radius - 5; ; r += STEP) {
      // Straight out of the square, and then to both sides.
      const aside = 22 * (bend(r, 0) - 0.5) * smooth((r - radius) / 30)
      const p: P2 = [mm(c * r - s * aside), mm(s * r + c * aside)]
      line.push(p)
      if (Math.abs(p[0]) > size / 2 || Math.abs(p[1]) > size / 2) return { id: wayId(name), name, line, wide: WIDE }
    }
  })
}

export const lengthOf = (line: readonly P2[]): number =>
  line.slice(1).reduce((sum, [x, y], i) => sum + reach(x - line[i]![0], y - line[i]![1]), 0)

/** So many metres along a line. */
export function along(line: readonly P2[], metres: number): P2 | undefined {
  let left = metres
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!]
    const step = reach(b[0] - a[0], b[1] - a[1])
    if (left <= step) return [a[0] + ((b[0] - a[0]) * left) / step, a[1] + ((b[1] - a[1]) * left) / step]
    left -= step
  }
  return undefined
}

export const lengthsOf = (line: readonly P2[]): number[] => {
  let sum = 0
  return line.map((p, i) => {
    const before = line[i - 1]
    if (before) sum += reach(p[0] - before[0], p[1] - before[1])
    return sum
  })
}

/** Where two pieces cross, as shares of both; nothing when they don't. */
export function crossOf([ax, ay]: P2, [bx, by]: P2, [cx, cy]: P2, [dx, dy]: P2): [number, number] | undefined {
  const [ux, uy, vx, vy] = [bx - ax, by - ay, dx - cx, dy - cy]
  const det = ux * vy - uy * vx
  if (Math.abs(det) < 1e-9) return undefined
  const [s, t] = [((cx - ax) * vy - (cy - ay) * vx) / det, ((cx - ax) * uy - (cy - ay) * ux) / det]
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? [s, t] : undefined
}

/** How many metres along a line the spot on it is that is nearest to a point, and how far that is. */
export function metresAt(line: readonly P2[], lengths: readonly number[], p: P2): { at: number; far: number } {
  let best = { at: 0, far: Infinity }
  for (let i = 1; i < line.length; i++) {
    const { far, at } = nearestOn([line[i - 1]!, line[i]!], p)
    if (far < best.far) best = { far, at: lengths[i - 1]! + reach(at[0] - line[i - 1]![0], at[1] - line[i - 1]![1]) }
  }
  return best
}

export function namesFrom(names: string[], defaults: string[]) {
  const ids = new Set(names.map(wayId))
  return Array.from({ length: Math.max(defaults.length, names.length) }, (_, n) => {
    if (names[n]) return names[n]
    let name = defaults[n]!
    for (let i = 1; ids.has(wayId(name)); i++) name = `Lane ${n + 1} West ${i}`
    ids.add(wayId(name))
    return name
  })
}
