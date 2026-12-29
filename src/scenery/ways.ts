/** The ways: from the square to the edge of the ground, each in a sector of its own, so that none crosses another. */
import { slug } from '../house/edit.js'
import type { P2 } from '../house/schema.js'
import { bumps, chance, mm, reach, smooth, towards } from './dice.js'
import { STEP } from './ground.js'
import type { Way } from './schema.js'
import { firstPlace, PLACES, type Square, TAKEN } from './square.js'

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
