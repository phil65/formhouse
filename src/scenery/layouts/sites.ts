/** A green at the head of a lane, on high ground or overlooking the water. */
import type { P2 } from '../../house/schema.js'
import { corners } from '../box.js'
import { angleOf, point, reach } from '../dice.js'
import { gradeOf } from '../grades.js'
import { plotFrom } from '../plots.js'
import { banksOf } from '../water/canals.js'
import { along, lengthOf } from '../ways.js'
import { clearOf } from './plots.js'
import type { Streets } from './types.js'

const GREENS = ['axis', 'hilltop', 'quay', 'green'] as const
type Spot = (typeof GREENS)[number]
export const isGreen = (is: string) => GREENS.some((kind) => kind === is)

/** Face a way near the desired point. Even the smaller lawn has room for a mill's sails and a station platform. */
export function reserve(
  streets: Streets,
  size: number,
  is: Spot,
  aim: P2,
  inside: (p: P2) => boolean = () => true,
): Streets {
  const { ways, canals } = streets
  const clear = clearOf(
    streets,
    canals?.map((canal) => banksOf({ ...canal, wide: canal.wide + 3 })),
  )
  const sites = (streets.sites ??= [])
  let id: string = is
  for (let n = 2; ways.some((way) => way.id === id); n++) id = `${is}-${n}`
  const fronts = []
  for (const way of ways) {
    const { line, wide, is: kind } = way
    if (kind === 'stairs') continue
    const height = way.levels && gradeOf(way)
    const length = lengthOf(line)
    for (let m = 5; m <= length - 5; m += size < 120 ? 1 : 4) {
      const centre = along(line, m)!
      const a = along(line, m - 5)!,
        b = along(line, m + 5) ?? line.at(-1)!
      const angle = angleOf([b[0] - a[0], b[1] - a[1]])
      const level = height ? height(centre) : 0
      for (const side of [-1, 1]) {
        const into = angle + side * 90
        const at = point(into, wide / 2 + (size < 120 ? 0.6 : 1.4), centre)
        const far = reach(at[0] - aim[0], at[1] - aim[1]) - 8 * level
        fronts.push({ at, into, far })
      }
    }
  }
  fronts.sort((a, b) => a.far - b.far)
  for (const { at, into } of fronts) {
    for (const [wide, deep] of [
      [20, 20],
      [18, 12],
    ] as const) {
      const site = plotFrom(at, into, [wide, deep])
      if (corners(site).some((p) => Math.max(...p.map(Math.abs)) >= size / 2 - 0.5 || !inside(p))) continue
      if (!clear(site)) continue
      sites.push({ id, is, ...site })
      return streets
    }
  }
  return streets
}
